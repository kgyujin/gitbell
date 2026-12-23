// 한 번의 확인(새로고침): 움직인 저장소 고르기 → 저장소별로 읽기 → 항목 만들기 → 상태 갱신.
'use strict';

const { isPush } = require('./models');
const { firstLine } = require('./text-preview');
const EventBuilder = require('./event-builder');
const WatchState = require('./watch-state');
const Attention = require('./attention');
const MyReviews = require('./my-reviews');

/** GitHub이 받는 꼴의 ISO 시각(밀리초 없음). */
function iso(ms) {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** sinceGranularity 단위로 내려 맞춘다(같은 since 주소를 다시 써서 304를 받으려고). */
function rounded(ms, config) {
  const step = config.sinceGranularity;
  return step > 0 ? Math.floor(ms / step) * step : ms;
}

/**
 * 이번 확인에서 읽기 시작할 시각(ms). 지난 확인 시각보다 overlap만큼 앞이고, 하루(firstRunLookback)보다
 * 오래되지 않게 묶는다. 며칠 꺼 두었다 켜도 며칠치 댓글·리뷰를 한꺼번에 읽고 알리지 않게 하려는 것이다.
 */
function sinceTime(lastChecked, now, config) {
  const oldest = Date.parse(now) - config.firstRunLookback;
  const wanted = lastChecked ? Date.parse(lastChecked) - config.overlap : oldest;
  return rounded(Math.max(wanted, oldest), config);
}

/**
 * 목록을 많아야 size개씩 동시에 처리한다. 하나가 끝나면 바로 다음 것을 시작한다(묶음의 가장 느린 것을 기다리지 않는다).
 * stop이 true를 돌려주면 아직 시작하지 않은 것은 하지 않는다. 결과는 끝낸 것만, 목록 순서대로 돌려준다.
 */
async function inChunks(list, size, work, stop = () => false) {
  const results = new Array(list.length);
  let next = 0;
  let stopped = false;
  const worker = async () => {
    while (!stopped && next < list.length) {
      const index = next++;
      results[index] = { value: await work(list[index]) };
      if (stop(results[index].value)) stopped = true;
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, list.length) }, worker));
  return results.filter(Boolean).map((result) => result.value);
}

/**
 * @param {{get: (path: string) => Promise<any>}} api
 * @param {object} current  지금 상태(바꾸지 않는다)
 * @param {{now: string, includeOwn: boolean, config?: object}} options
 * @returns {Promise<{state: object, newEvents: object[], failedRepos: string[]}>}
 */
async function refresh(api, current, { now, includeOwn, readAll = false, config = WatchState.DEFAULT_CONFIG }) {
  const state = WatchState.clone(WatchState.migrated(current));
  if (state.me === '') {
    state.me = (await api.get('user')).login;
  }
  const sinceMs = sinceTime(state.lastChecked, now, config);
  const since = iso(sinceMs);
  const retry = state.retrySince || {};
  // 지난번에 읽지 못한 저장소는 그때부터 다시 읽는다(하루보다 오래된 것은 읽지 않는다).
  const oldest = rounded(Date.parse(now) - config.firstRunLookback, config);
  // 저장소마다 마지막으로 읽은 때부터 읽는다(조용한 저장소는 매번 읽지 않으므로 전체 since보다 앞일 수 있다).
  const lastRead = state.lastRead || {};
  const sinceFor = (repo) => {
    if (retry[repo]) return iso(Math.max(oldest, Math.min(sinceMs, Date.parse(retry[repo]))));
    if (lastRead[repo]) return iso(Math.max(oldest, Math.min(sinceMs, rounded(Date.parse(lastRead[repo]) - config.overlap, config))));
    return since;
  };
  const budgetLow = () => api.remaining && api.remaining() != null && api.remaining() < config.lowBudget;

  // 알림함은 저장소를 고르는 보조 자료다. 세분화 토큰(fine-grained)처럼 알림함을 읽을 수 없는 토큰이면
  // 실패해도 멈추지 않고 최근 push가 있는 저장소만으로 계속한다. 토큰 자체가 틀린 401만 그대로 올린다.
  const optional = (error) => {
    // 토큰이 틀렸거나(401) 한도에 걸린 것은 토큰 종류 문제가 아니라 그대로 알린다.
    if (error && (error.kind === 'unauthorized' || error.kind === 'rateLimited')) throw error;
    // 잠깐의 네트워크·서버 오류도 '알림함을 못 읽는 토큰'이 아니다. 이번 확인을 통째로 실패로 두어
    // lastChecked를 그대로 둔다(알림함으로만 잡히는 조용한 저장소의 그 사이 댓글을 잃지 않게).
    if (isTemporary(error)) throw error;
    return null;
  };
  // 읽음 동기화를 위해 안 읽은 PR·이슈 활동 중 가장 오래된 것까지 알림함을 읽는다(그 스레드의 읽음 상태를 알아야 한다).
  const unreadThreadTimes = state.history.filter((e) => e.isUnread && WatchState.threadKey(e)).map((e) => Date.parse(e.time));
  const notificationsSince = Math.min(sinceMs, ...unreadThreadTimes);
  const [repos, notifications] = await Promise.all([
    api.get(`user/repos?sort=pushed&direction=desc&per_page=${config.discoveryPageSize}`
      + '&affiliation=owner,collaborator,organization_member', { slim: slimRepos }),
    // 알림함은 1시간 단위로 맞춘 since로 읽는다. 같은 주소가 1시간 동안 반복돼 304(한도 미사용)를 받는다.
    // 넓게 읽은 앞부분은 저장소별 마지막 읽은 시각과 견줘 거른다(planRepos).
    api.get(`notifications?all=true&since=${iso(Math.floor(notificationsSince / 3600000) * 3600000)}&per_page=50`,
      { slim: slimNotifications }).catch(optional),
  ]);
  const selected = WatchState.planRepos(repos, notifications, {
    lastRead, signals: state.signals, retry: Object.keys(retry), since, now, lowBudget: budgetLow(), readAll, config });
  const signals = WatchState.repoSignals(repos, notifications);

  const threadKeys = Attention.requestedThreadKeys(notifications, WatchState.notificationKey);
  const { events, failed, retryable, rateLimit, read } = await collect(api, selected, sinceFor, config, { me: state.me, threadKeys, signals });
  // 저장소를 읽다가 한도에 걸렸으면 이번 결과를 버린다. 마지막 확인 시각을 그대로 두어야
  // 한도가 풀린 뒤 이 구간을 다시 읽는다(앞으로 밀면 그 사이 활동이 빠진다).
  if (rateLimit) throw rateLimit;
  state.checkedRepos = selected;
  // 잠시 뒤 될 실패(네트워크·서버 오류)만 기억한다. 지워졌거나 권한이 없어진 저장소(404 등)는
  // 다시 읽어도 실패하므로 기억하지 않는다(기억하면 매번 읽고 '읽지 못함'을 계속 보인다).
  // 처음 실행에서 실패한 저장소는 기억하지 않는다. 기억하면 다음 확인에서 그 저장소의 하루치를
  // '처음 실행이 아닌' 새 항목으로 읽어, 설치하자마자 오래된 알림이 한꺼번에 왔다.
  const isFirstRun = state.lastChecked == null;
  state.retrySince = isFirstRun ? {} : Object.fromEntries(retryable.map((repo) => [repo, sinceFor(repo)]));
  const nextRead = Object.fromEntries(Object.entries(lastRead).filter(([, value]) => Date.parse(now) - Date.parse(value) < config.activeWindow));
  const readRepos = selected.filter((repo) => !failed.includes(repo));
  for (const repo of readRepos) nextRead[repo] = now;
  state.lastRead = nextRead;
  WatchState.rememberSignals(state, signals, readRepos);
  // 리뷰 요청: 새로 생긴 요청은 활동으로 넣고, 더는 기다리지 않는 요청(리뷰함·요청 취소·PR 닫힘)의 활동은 읽음으로 바꾼다.
  const requests = Attention.mergeReviewRequests(state.reviewRequests, read, now);
  state.reviewRequests = requests.requests;
  const resolved = new Set(requests.resolved);
  for (const event of state.history) {
    if (event.kind === 'reviewRequested' && event.isUnread && resolved.has(`${event.repo}#${event.number}`)) event.isUnread = false;
  }
  if (!budgetLow()) await seedReviews(api, state, read, config, now);
  MyReviews.update(state, read, state.me, now);
  const newEvents = WatchState.apply(state, [...events, ...requests.events], { now, includeOwn, config });
  if (notifications) WatchState.rememberThreads(state, notifications);

  // push의 커밋 제목은 기록에 새로 들어온 push에만 한 번 읽어 API 호출을 줄인다.
  // 몇 개씩 동시에 읽고, 한도에 걸리면 남은 것은 다음 확인으로 미룬다(더 보내도 실패하고 2차 한도 위험만 커진다).
  // API 한도가 넉넉하지 않으면 커밋 제목은 다음으로 미룬다(목록에는 제목 없이 먼저 보인다).
  const pending = budgetLow() ? [] : state.history.filter((e) => isPush(e.kind) && !e.detailResolved);
  const details = await inChunks(pending, config.maxConcurrentRepos, (event) => resolvePush(api, event),
    (detail) => detail.hitRateLimit);
  for (const { event: resolved } of details) {
    WatchState.update(state, resolved);
    const index = newEvents.findIndex((e) => e.id === resolved.id);
    if (index >= 0) newEvents[index] = resolved;
  }
  return { state, newEvents, failedRepos: failed, notificationsUnavailable: notifications == null };
}

/**
 * '내 리뷰'를 처음부터 맞게: 아직 리뷰 기록을 채우지 않은 저장소는 목록에 있는 남의 PR 리뷰를 GraphQL 질의 한 번으로 읽는다.
 * 저장소마다 한 번뿐이고(state.reviewsKnown), 그 뒤로는 바뀐 PR의 리뷰만 읽는다. 실패하면 다음 확인에서 다시 한다.
 * PR마다 REST로 읽어야 하는 경우(GraphQL을 쓸 수 없음)는 요청이 많아 하지 않는다.
 */
async function seedReviews(api, state, read, config, now) {
  if (typeof api.graphql !== 'function' || !state.me) return;
  const known = state.reviewsKnown || (state.reviewsKnown = {});
  const pending = Object.keys(read).filter((repo) => !known[repo]);
  await inChunks(pending, config.maxConcurrentRepos, async (repo) => {
    const { pulls, reviewsByPR = {} } = read[repo];
    const numbers = (pulls || []).filter((pull) => pull && !Object.hasOwn(reviewsByPR, pull.number)
      && !(pull.user && typeof pull.user.login === 'string' && pull.user.login.toLowerCase() === state.me.toLowerCase()))
      .map((pull) => pull.number);
    try {
      const fetched = numbers.length ? await reviewsByGraphQL(api, repo, numbers) : {};
      read[repo] = { ...read[repo], reviewsByPR: { ...fetched, ...reviewsByPR } };
      known[repo] = now;
    } catch (error) {
      if (error && error.kind === 'unauthorized') throw error;
    }
  });
}

/**
 * 저장소들을 읽는다.
 * @param {(repo: string) => string} sinceFor  저장소마다 읽기 시작할 시각(지난번에 실패한 저장소는 더 앞부터 읽는다)
 * @param {{me: string, threadKeys: Set<string>, signals: object}} context  signals: WatchState.repoSignals
 */
async function collect(api, repos, sinceFor, config, { me, threadKeys, signals }) {
  const events = [];
  /** 읽은 저장소의 PR 목록, 거기서 찾은 내게 온 리뷰 요청, 바뀐 PR의 리뷰('내 리뷰'에 쓴다). */
  const read = {};
  const failed = [];
  /** 실패한 저장소 중 잠시 뒤 다시 읽을 만한 것(네트워크·서버 오류). */
  const retryable = [];
  let rateLimit = null;
  // 한꺼번에 너무 많이 보내지 않도록 maxConcurrentRepos개씩 나눠 읽고, 한도에 걸리면 남은 저장소는 읽지 않는다.
  const results = await inChunks(repos, config.maxConcurrentRepos, async (repo) => {
    const since = sinceFor(repo);
    try {
      const raw = await snapshot(api, repo, since, { config, pushedAt: signals[repo] && signals[repo].pushedAt });
      read[repo] = { pulls: raw.pulls, requests: Attention.reviewRequestsFrom(raw.pulls, repo, me, threadKeys), reviewsByPR: raw.reviewsByPR };
      return { repo, built: EventBuilder.build(raw, repo, since, me) };
    } catch (error) {
      return { repo, built: null, error };
    }
  }, (result) => result.error && result.error.kind === 'rateLimited');
  for (const { repo, built, error } of results) {
    if (built) events.push(...built);
    else failed.push(repo);
    if (error && error.kind === 'rateLimited') rateLimit = error;
    else if (isTemporary(error)) retryable.push(repo);
  }
  events.sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
  return { events, failed: failed.sort(), retryable: retryable.sort(), rateLimit, read };
}

/** GitHub이 준 두 시각을 견줄 때 두는 여유. */
const SINCE_SLACK = 60 * 1000;

/**
 * 저장소 하나의 원자료(EventBuilder.build의 입력). since 뒤로 생긴 것이 있을 수 없는 요청은 보내지 않는다.
 * - 활동(push·브랜치): 마지막 push(pushedAt)가 since보다 앞이면 새 활동이 없다. pushedAt을 모르면 읽는다.
 * - 리뷰 댓글: 댓글이 달리면 그 PR의 updated_at이 바뀐다. 바뀐 PR이 없으면 새 리뷰 댓글도 없다.
 */
async function snapshot(api, repo, since, { config = WatchState.DEFAULT_CONFIG, pushedAt = null } = {}) {
  const isBefore = (value) => Date.parse(value) < Date.parse(since) - SINCE_SLACK;
  const [pulls, issueComments, activity] = await Promise.all([
    api.get(`repos/${repo}/pulls?state=all&sort=updated&direction=desc&per_page=30`, { slim: slimPulls }),
    recentComments(api, repo, 'issues', since),
    isBefore(pushedAt) ? [] : api.get(`repos/${repo}/activity?per_page=50`, { slim: slimActivity }),
  ]);
  const [reviewComments, reviewsByPR] = await Promise.all([
    pulls.every((pull) => isBefore(pull.updated_at)) ? [] : recentComments(api, repo, 'pulls', since),
    updatedReviews(api, repo, pulls.filter((pull) => Date.parse(pull.updated_at) >= Date.parse(since)), config),
  ]);
  return { pulls, reviewsByPR, reviewComments, issueComments, activity };
}

/**
 * since 뒤로 바뀐 PR(updated)의 리뷰. 리뷰를 남기면 PR의 updated_at이 바뀌므로, 지난 확인 뒤로 바뀌지 않은 PR은
 * 그때 읽은 리뷰를 그대로 쓴다(겹쳐 읽는 시간 동안 확인마다 다시 읽혀, GraphQL 요청이 활동보다 몇 배 많았다).
 */
async function updatedReviews(api, repo, updated, config) {
  const reviewsByPR = {};
  const changed = [];
  for (const pull of updated) {
    const known = api.recall ? api.recall(reviewKey(repo, pull)) : undefined;
    if (known) reviewsByPR[pull.number] = known;
    else changed.push(pull);
  }
  const fetched = await reviewsFor(api, repo, changed.map((pull) => pull.number), config);
  for (const pull of changed) {
    reviewsByPR[pull.number] = fetched[pull.number] || [];
    // 이 PR을 읽지 못했으면(GraphQL이 일부만 돌려줌) 기억하지 않는다. 다음 확인에서 다시 읽는다.
    if (api.remember && Object.hasOwn(fetched, pull.number)) api.remember(reviewKey(repo, pull), reviewsByPR[pull.number]);
  }
  return reviewsByPR;
}

/** 최근 댓글을 읽는 한 쪽 수. 이보다 많이 달렸으면 since로 다시 읽는다. */
const COMMENT_PAGE = 30;

/**
 * since 뒤에 달린 댓글('pulls' 리뷰 댓글 또는 'issues' 댓글). 먼저 since 없는 늘 같은 주소로 최근 댓글을 읽는다.
 * 주소가 바뀌지 않아 새 댓글이 없으면 304(한도에 세지 않음)를 받는다. since를 넣으면 확인마다 주소가 바뀌어
 * 조용한 저장소를 다시 볼 때마다 한도를 썼다. 한 쪽이 모두 since 뒤의 댓글이면(바쁜 저장소) since로 다시 읽어 빠뜨리지 않는다.
 * since 앞의 댓글은 EventBuilder가 거른다.
 */
async function recentComments(api, repo, kind, since) {
  const latest = await api.get(`repos/${repo}/${kind}/comments?sort=created&direction=desc&per_page=${COMMENT_PAGE}`, { slim: slimComments });
  const oldest = Array.isArray(latest) && latest.length >= COMMENT_PAGE ? latest[latest.length - 1] : null;
  if (!oldest || Date.parse(oldest.created_at) < Date.parse(since)) return latest;
  return api.get(`repos/${repo}/${kind}/comments?since=${since}&sort=created&direction=desc&per_page=100`, { slim: slimComments });
}

/** 사람(또는 봇)에서 쓰는 값만 남긴다. */
const slimUser = (user) => (user ? { login: user.login, avatar_url: user.avatar_url } : null);

/** 저장소 목록에서 쓰는 값만 남긴다. 저장소 하나가 6KB쯤이라 30개를 그대로 두면 확인마다 170KB를 다시 풀었다. */
function slimRepos(repos) {
  return repos.map((repo) => ({ full_name: repo.full_name, pushed_at: repo.pushed_at, archived: repo.archived }));
}

/** 알림함 스레드에서 쓰는 값만 남긴다. 스레드마다 저장소 정보가 통째로 들어 있다. */
function slimNotifications(threads) {
  return threads.map((thread) => ({
    id: thread.id, reason: thread.reason, unread: thread.unread, updated_at: thread.updated_at, last_read_at: thread.last_read_at,
    subject: thread.subject ? { type: thread.subject.type, url: thread.subject.url } : null,
    repository: { full_name: thread.repository.full_name },
  }));
}

/** 저장소 활동에서 쓰는 값만 남긴다. */
function slimActivity(activity) {
  return activity.map((item) => ({
    id: item.id, activity_type: item.activity_type, ref: item.ref, before: item.before, after: item.after,
    timestamp: item.timestamp, actor: slimUser(item.actor),
  }));
}

/** 댓글에서 GitBell이 쓰는 값만 남긴다(응답 보관소를 작게). 본문은 나를 불렀는지 보려고 그대로 둔다. */
function slimComments(comments) {
  if (!Array.isArray(comments)) return comments;
  return comments.map((comment) => ({
    id: comment.id, created_at: comment.created_at, html_url: comment.html_url, body: comment.body,
    issue_url: comment.issue_url, pull_request_url: comment.pull_request_url, pull_request_review_id: comment.pull_request_review_id,
    user: slimUser(comment.user),
  }));
}

const reviewKey = (repo, pull) => `reviews:${repo}#${pull.number}@${pull.updated_at}`;

/**
 * PR 목록에서 GitBell이 쓰는 값만 남긴다. PR 하나가 16KB쯤이라(본문·저장소 정보) 30개를 그대로 보관하면
 * 저장소마다 0.5MB였다. 응답 보관소에는 이 작은 모양으로 넣는다.
 */
function slimPulls(pulls) {
  if (!Array.isArray(pulls)) return pulls;
  return pulls.map((pull) => ({
    number: pull.number, title: pull.title, html_url: pull.html_url,
    created_at: pull.created_at, updated_at: pull.updated_at, merged_at: pull.merged_at, closed_at: pull.closed_at,
    merge_commit_sha: pull.merge_commit_sha, state: pull.state, draft: pull.draft === true,
    // 내게 온 리뷰 요청을 가리는 데 쓴다(Attention.reviewRequestsFrom).
    requested_reviewers: Array.isArray(pull.requested_reviewers) ? pull.requested_reviewers.map((user) => user && user.login).filter(Boolean) : [],
    requested_teams: Array.isArray(pull.requested_teams) ? pull.requested_teams.map((team) => team && team.slug).filter(Boolean) : [],
    user: slimUser(pull.user),
    // sha: 내가 리뷰한 뒤 새 커밋이 들어왔는지 본다('내 리뷰').
    head: pull.head ? { ref: pull.head.ref, sha: pull.head.sha, repo: pull.head.repo ? { full_name: pull.head.repo.full_name } : null } : null,
  }));
}

/**
 * 바뀐 PR들의 리뷰. GraphQL 질의 한 번으로 모두 읽고(PR마다 REST 한 번씩 부르지 않아 REST 한도를 아낀다),
 * GraphQL을 쓸 수 없거나 실패하면 예전처럼 PR마다 REST로 몇 개씩 동시에 읽는다.
 * 토큰이 틀린 것(401)은 REST로 다시 해도 같으므로 그대로 올린다.
 */
async function reviewsFor(api, repo, numbers, config) {
  if (numbers.length === 0) return {};
  if (typeof api.graphql === 'function') {
    try {
      return await reviewsByGraphQL(api, repo, numbers);
    } catch (error) {
      if (error && error.kind === 'unauthorized') throw error;
    }
  }
  const reviews = await inChunks(numbers, config.maxConcurrentRepos,
    async (number) => [number, await api.get(`repos/${repo}/pulls/${number}/reviews?per_page=100`)]);
  return Object.fromEntries(reviews);
}

const REVIEW_FIELDS = 'databaseId state body submittedAt url commit { oid } author { __typename login avatarUrl }';

async function reviewsByGraphQL(api, repo, numbers) {
  const [owner, name] = repo.split('/');
  const fields = numbers.map((number) => `p${Number(number)}: pullRequest(number: ${Number(number)}) { reviews(last: 100) { nodes { ${REVIEW_FIELDS} } } }`);
  const data = await api.graphql(`query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${fields.join(' ')} } }`,
    { owner, name });
  const repository = (data && data.repository) || {};
  const result = {};
  for (const number of numbers) {
    const pull = repository[`p${Number(number)}`];
    // 오류로 비어 온 PR은 결과에 넣지 않는다(리뷰 없음으로 기억하지 않게).
    if (pull && pull.reviews) result[number] = pull.reviews.nodes.filter(Boolean).map(restReview);
  }
  return result;
}

/** GraphQL 리뷰를 REST 리뷰 모양으로 바꾼다. GraphQL은 봇 로그인에 '[bot]'을 붙이지 않아 REST처럼 붙인다. */
function restReview(node) {
  const author = node.author;
  const login = author ? (author.__typename === 'Bot' ? `${author.login}[bot]` : author.login) : null;
  return {
    id: node.databaseId,
    state: node.state,
    body: node.body || '',
    submitted_at: node.submittedAt,
    html_url: node.url,
    commit_id: (node.commit && node.commit.oid) || null,
    user: login ? { login, avatar_url: author.avatarUrl || null } : null,
  };
}

/**
 * push에 커밋 수와 마지막 커밋 제목을 채운다. 실패해도 항목은 그대로 보인다.
 * @returns {Promise<{event: object, hitRateLimit: boolean}>} hitRateLimit: 한도에 걸렸는지. 걸렸으면 남은 push는 이번에 읽지 않는다.
 */
async function resolvePush(api, event) {
  const resolved = { ...event, detailResolved: true };
  if (!event.after) return { event: resolved, hitRateLimit: false };
  // 한도·네트워크처럼 잠시 뒤 될 수 있는 실패는 '다 읽음'으로 두지 않아 다음 확인 때 다시 읽는다.
  // 몇 번 미뤄도 안 되면 그만 읽는다(제목 없이 보인다). 한도 초과는 횟수에 세지 않는다(풀리면 다시 읽는다).
  const postponed = (error) => {
    const isRateLimit = error.kind === 'rateLimited';
    const attempts = (event.detailAttempts || 0) + (isRateLimit ? 0 : 1);
    return { event: { ...resolved, detailAttempts: attempts, detailResolved: attempts >= MAX_DETAIL_ATTEMPTS }, hitRateLimit: isRateLimit };
  };
  if (event.before && event.before !== EventBuilder.ZERO_SHA) {
    try {
      const compare = await api.get(`repos/${event.repo}/compare/${event.before}...${event.after}`);
      const last = compare.commits[compare.commits.length - 1];
      if (last) {
        resolved.commitCount = compare.total_commits != null ? compare.total_commits : compare.commits.length;
        resolved.title = firstLine(last.commit.message);
        return { event: resolved, hitRateLimit: false };
      }
    } catch (error) {
      // 잠시 뒤 될 실패면 마지막 커밋도 지금은 읽지 않는다(같은 이유로 실패하고 한도만 쓴다).
      if (isTemporary(error)) return postponed(error);
      // 강제 push 뒤에는 before 커밋이 사라져 compare가 실패할 수 있다. 아래에서 마지막 커밋만 읽는다.
    }
  }
  try {
    // git/commits는 바뀐 파일 내용 없이 커밋 정보만 준다(commits/…는 파일마다 바뀐 줄까지 준다).
    const commit = await api.get(`repos/${event.repo}/git/commits/${event.after}`);
    resolved.title = firstLine(commit.message);
  } catch (error) {
    if (isTemporary(error)) return postponed(error);
    // 커밋이 사라진 경우(404 등)는 다시 읽어도 안 되므로 그대로 둔다.
  }
  return { event: resolved, hitRateLimit: false };
}

/** push 커밋 제목을 잠시 뒤 될 실패로 미루는 최대 횟수. */
const MAX_DETAIL_ATTEMPTS = 3;

/** 잠시 뒤 다시 하면 될 수 있는 실패인지(한도·네트워크·서버 오류). */
function isTemporary(error) {
  if (!error) return false;
  if (error.kind === 'rateLimited' || error.kind === 'network') return true;
  return error.kind === 'http' && error.status >= 500;
}

module.exports = { refresh, snapshot, slimPulls, reviewsFor, restReview, resolvePush, sinceTime };
