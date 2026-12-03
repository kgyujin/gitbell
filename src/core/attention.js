// '나를 기다리는 일': 내게 온 리뷰 요청, 내 PR에 달린 리뷰·댓글, 나를 부른 멘션.
// AI나 추가 API 호출 없이, 이미 읽는 자료(PR 목록의 requested_reviewers, 알림함의 reason, 댓글 본문)로 가린다.
'use strict';

const { EventKind, makeEvent, time } = require('./models');
const { isOnMyPullRequest } = require('./activity-query');

/** 목록에서 사라진 PR의 요청을 이만큼은 기억한다(PR 목록은 최근 바뀐 30개만 읽어 오래된 요청이 빠질 수 있다). */
const REQUEST_KEEP_MS = 30 * 24 * 3600 * 1000;

const FEEDBACK_KINDS = new Set([EventKind.reviewApproved, EventKind.reviewChangesRequested, EventKind.reviewCommented, EventKind.comment]);

/** PR 목록의 요청 대상: 줄인 모양(로그인 문자열)과 GitHub 원래 모양({login}) 모두 받는다. */
const loginOf = (value) => (typeof value === 'string' ? value : value && value.login);

const sameLogin = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();

/**
 * 알림함에서 리뷰 요청 때문에 온 스레드('owner/repo#번호'). 팀에 온 리뷰 요청은 PR 목록만으로는 내가 그 팀인지 몰라 이것으로 안다.
 * @param {(thread: object) => string|null} keyOf  WatchState.notificationKey
 */
function requestedThreadKeys(notifications, keyOf) {
  const keys = new Set();
  for (const thread of notifications || []) {
    if (thread && thread.reason === 'review_requested') {
      const key = keyOf(thread);
      if (key) keys.add(key);
    }
  }
  return keys;
}

/**
 * PR 목록에서 지금 내 리뷰를 기다리는 열린 PR. 내가 올린 PR과 초안은 뺀다.
 * @returns {{number: number, title: string, url: string, author: string, avatar: string|null, updatedAt: string}[]}
 */
function reviewRequestsFrom(pulls, repo, me, threadKeys = new Set()) {
  if (!me) return [];
  return (pulls || []).filter((pull) => {
    if (!pull || pull.state !== 'open' || pull.draft === true || pull.merged_at || pull.closed_at) return false;
    const author = pull.user && pull.user.login;
    if (sameLogin(author, me)) return false;
    const direct = (pull.requested_reviewers || []).some((reviewer) => sameLogin(loginOf(reviewer), me));
    const team = (pull.requested_teams || []).length > 0 && threadKeys.has(`${repo}#${pull.number}`);
    return direct || team;
  }).map((pull) => ({
    number: pull.number, title: pull.title || '', url: pull.html_url || `https://github.com/${repo}/pull/${pull.number}`,
    author: (pull.user && pull.user.login) || '', avatar: (pull.user && pull.user.avatar_url) || null, updatedAt: pull.updated_at,
  }));
}

/**
 * 이번에 읽은 저장소의 요청으로 기억을 바꾸고, 새로 생긴 요청은 활동(reviewRequested)으로 돌려준다.
 * 목록에 없는 PR(30개 밖으로 밀림)의 요청은 아직 기다리는 것으로 보고 30일까지 남긴다.
 * @param {Object<string, object[]>} previous  state.reviewRequests
 * @param {Object<string, {pulls: object[], requests: object[]}>} read  이번에 읽은 저장소
 * @returns {{requests: Object<string, object[]>, events: object[], resolved: string[]}}
 *   resolved: 더는 기다리지 않는 요청('owner/repo#번호'). 그 요청 활동은 읽음으로 바꾼다.
 */
function mergeReviewRequests(previous, read, now) {
  const requests = { ...(previous || {}) };
  const events = [];
  const resolved = [];
  for (const [repo, { pulls, requests: current }] of Object.entries(read)) {
    const listed = new Set((pulls || []).map((pull) => pull.number));
    const before = requests[repo] || [];
    const keep = before.filter((request) => !listed.has(request.number) && time(now) - time(request.updatedAt) < REQUEST_KEEP_MS);
    const next = [...current, ...keep];
    const known = new Set(before.map((request) => request.number));
    for (const request of current) {
      if (known.has(request.number)) continue;
      events.push(makeEvent({
        id: `${repo}#review-request:${request.number}@${request.updatedAt}`, repo, kind: EventKind.reviewRequested,
        time: request.updatedAt || now, actor: request.author, actorAvatarURL: request.avatar, number: request.number,
        title: request.title, url: request.url, prAuthor: request.author,
      }));
    }
    const still = new Set(next.map((request) => request.number));
    for (const request of before) if (!still.has(request.number)) resolved.push(`${repo}#${request.number}`);
    if (next.length) requests[repo] = next;
    else delete requests[repo];
  }
  return { requests, events, resolved };
}

/** 이 PR이 아직 내 리뷰를 기다리는지. */
function isStillRequested(state, event) {
  return (state.reviewRequests && state.reviewRequests[event.repo] || []).some((request) => request.number === event.number);
}

/** 나와 관련된 활동인지: 리뷰 요청, 나를 부른 멘션, 내 PR에 다른 사람이 단 리뷰·댓글. 내가 한 일은 아니다. */
function isAboutMe(event, me) {
  if (!me || sameLogin(event.actor, me)) return false;
  if (event.kind === EventKind.reviewRequested || event.mentionsMe) return true;
  return FEEDBACK_KINDS.has(event.kind) && isOnMyPullRequest(event, me);
}

/** '나와 관련된 것만' 알림에 넣을지: 위에 더해 내 PR의 머지·push 같은 모든 활동. */
function isRelated(event, me) {
  return isAboutMe(event, me) || isOnMyPullRequest(event, me);
}

/**
 * 맨 위 '나를 기다리는 일'에 둘 항목. 리뷰 요청은 읽어도 리뷰할 때까지 남고, 나머지는 읽으면 빠진다.
 * @param {object[]} events  보이는(숨기지 않은) 기록
 */
function waitingOnMe(events, state) {
  const me = state.me || '';
  return events.filter((event) => isAboutMe(event, me)
    && (event.kind === EventKind.reviewRequested ? isStillRequested(state, event) : event.isUnread))
    .sort((a, b) => time(b.time) - time(a.time));
}

module.exports = {
  requestedThreadKeys, reviewRequestsFrom, mergeReviewRequests, isStillRequested, isAboutMe, isRelated, waitingOnMe, REQUEST_KEEP_MS,
};
