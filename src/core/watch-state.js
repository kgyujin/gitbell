// 앱 상태(본 항목, 최근 기록, 마지막 확인 시각)와 상태를 바꾸는 순수 함수.
// 상태는 JSON으로 저장하는 평범한 객체다. version이 다르면 기록을 비우고 첫 실행처럼 알림 없이 다시 채운다.
'use strict';

const { time } = require('./models');
const Stats = require('./activity-stats');

const CURRENT_VERSION = 2;

/** 확인 주기와 범위. 저장소가 100개를 넘어도 API 한도(시간당 5,000회) 안에서 돌게 정했다. */
const DEFAULT_CONFIG = Object.freeze({
  /** 이 기간 안에 push가 있었던 저장소는 매번 자세히 읽는다. */
  activeWindow: 3 * 24 * 3600 * 1000,
  /** push 순으로 받을 저장소 수. */
  discoveryPageSize: 30,
  /** 이전 확인 시각보다 조금 앞부터 다시 읽어 경계에서 빠지는 항목을 막는다. */
  overlap: 10 * 60 * 1000,
  /** 처음 실행할 때 거슬러 읽는 기간. 이때는 알림을 보내지 않는다. */
  firstRunLookback: 24 * 3600 * 1000,
  /** 본 항목 id를 기억하는 기간. */
  seenRetention: 3 * 24 * 3600 * 1000,
  historyLimit: 150,
  /** 저장소(그리고 한 저장소 안의 PR 리뷰·push 커밋 제목)를 동시에 읽는 수. 너무 높으면 GitHub 2차 한도에 걸린다. */
  maxConcurrentRepos: 4,
  /**
   * since를 이 단위(10분)로 내려 맞춘다. 1~2분마다 확인해도 'since=' 주소가 한동안 같아져서
   * 조건부 요청(ETag)으로 304를 받을 수 있다(304는 API 한도에 세지 않는다). 더 읽는 앞부분은 본 항목으로 걸러진다.
   */
  sinceGranularity: 10 * 60 * 1000,
  /**
   * 바뀐 신호(새 push, 알림함 소식)가 없는 저장소를 다시 읽는 간격. 신호가 있으면 바로 읽는다.
   * 알림함에 오지 않는 활동(구독하지 않은 저장소의 댓글 등)은 이 간격 안에 잡힌다.
   */
  quietRecheck: 15 * 60 * 1000,
  /** API 한도가 이만큼 남지 않으면 미뤄도 되는 일(조용한 저장소 다시 읽기, push 커밋 제목)을 하지 않는다. */
  lowBudget: 300,
});

/**
 * retrySince: 지난 확인 때 읽지 못한 저장소와, 다음에 거기서부터 다시 읽을 시각(ISO).
 * 일부 저장소가 실패해도 lastChecked는 앞으로 가므로, 이 값이 없으면 그 저장소의 그 사이 활동이 빠진다.
 */
/**
 * lastRead: 저장소마다 마지막으로 다 읽은 시각(ISO). 다음에 거기서부터 읽고, 바뀐 신호가 없으면 quietRecheck가 지날 때까지 읽지 않는다.
 */
/**
 * threads: 기록에 있는 PR·이슈의 GitHub 알림 스레드(읽음 동기화용). 키는 'owner/repo#번호'.
 *   {id, unread, lastReadAt, updatedAt, appliedReadAt, syncedAt} — appliedReadAt: GitBell에 이미 반영한 lastReadAt.
 *   syncedAt: GitBell이 GitHub에서 읽음으로 바꾼 시각(그 읽음을 다시 GitBell에 반영하지 않으려고 둔다).
 */
/**
 * daily: 날짜별 활동 합계(활동 통계용, activity-stats.js). 목록 기록과 달리 150개로 줄지 않고 6개월치를 남긴다.
 * dailyStartedAt: GitBell이 날짜별 합계를 직접 세기 시작한 때. 그 전 날짜는 GitHub에서 불러와 채운다(backfill.js).
 * backfill: 지난 날짜를 불러온 기록 {doneAt}. 없으면 아직 불러오지 않았다.
 */
/**
 * reviewRequests: 저장소별로 지금 내 리뷰를 기다리는 PR(Attention.mergeReviewRequests).
 * snoozed: '나중에' 미룬 항목 { id: {until} }. until: 다시 보일 시각(ISO, null이면 같은 PR·이슈에 새 활동이 생길 때까지).
 * lastSeenAt: 패널을 마지막으로 닫은 시각('마지막으로 본 뒤' 요약). digestAt: 하루 요약 알림을 마지막으로 보낸 시각.
 * missedWhileQuiet: 알림을 쉬는 동안 알리지 않은 항목 id(다시 시작할 때 요약 알림 하나로 알린다).
 */
function createState() {
  return { version: CURRENT_VERSION, me: '', lastChecked: null, seen: {}, history: [], checkedRepos: [], retrySince: {}, lastRead: {}, threads: {}, daily: {},
    dailyStartedAt: null, backfill: null, reviewRequests: {}, snoozed: {}, lastSeenAt: null, digestAt: null, missedWhileQuiet: [] };
}

/**
 * 형식이 다르거나 망가진 상태면 로그인 이름만 남기고 비운다. 시각이 망가진 값은 버린다(확인마다 오류로 멈추지 않게).
 * @param {string} [now]  ISO 시각(언제부터 셌는지 모르는 예전 상태에 쓴다)
 */
function migrated(state, now = new Date().toISOString()) {
  if (state && state.version === CURRENT_VERSION && Array.isArray(state.history)) {
    const valid = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value));
    const merged = { ...createState(), ...state };
    if (merged.lastChecked != null && !valid(merged.lastChecked)) merged.lastChecked = null;
    merged.history = merged.history.filter((event) => event && valid(event.time));
    merged.retrySince = Object.fromEntries(Object.entries(merged.retrySince || {}).filter(([, value]) => valid(value)));
    merged.lastRead = Object.fromEntries(Object.entries(merged.lastRead || {}).filter(([, value]) => valid(value)));
    merged.threads = merged.threads && typeof merged.threads === 'object' ? merged.threads : {};
    // 날짜별 합계가 없던 예전 상태는 남아 있는 기록으로 채운다.
    merged.daily = Stats.sanitizeDaily(state.daily) || Stats.dailyFromHistory(merged.history);
    // 이미 쓰던 상태인데 언제부터 셌는지 모르면 지금부터 센 것으로 본다(그 전 날짜는 GitHub에서 불러온다).
    if (!valid(merged.dailyStartedAt)) merged.dailyStartedAt = merged.lastChecked ? now : null;
    if (!merged.backfill || !valid(merged.backfill.doneAt)) merged.backfill = null;
    const object = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
    merged.reviewRequests = Object.fromEntries(Object.entries(object(merged.reviewRequests))
      .map(([repo, list]) => [repo, Array.isArray(list) ? list.filter((r) => r && Number.isInteger(r.number) && valid(r.updatedAt)) : []])
      .filter(([, list]) => list.length));
    merged.snoozed = Object.fromEntries(Object.entries(object(merged.snoozed))
      .filter(([, snooze]) => snooze && typeof snooze === 'object' && (snooze.until == null || valid(snooze.until))));
    if (!valid(merged.lastSeenAt)) merged.lastSeenAt = null;
    if (!valid(merged.digestAt)) merged.digestAt = null;
    merged.missedWhileQuiet = Array.isArray(merged.missedWhileQuiet) ? merged.missedWhileQuiet.filter((id) => typeof id === 'string') : [];
    return merged;
  }
  const fresh = createState();
  if (state && typeof state.me === 'string') fresh.me = state.me;
  return fresh;
}

function clone(state) {
  return JSON.parse(JSON.stringify(state));
}

const sortNewestFirst = (a, b) => time(b.time) - time(a.time);

/** GitHub 스레드와 GitBell 기록의 시각을 견줄 때 두는 여유(시계·기록 시각 차이). */
const THREAD_SLACK = 2 * 60 * 1000;

/**
 * 새 항목을 기록에 넣고, 알림을 보낼 항목을 돌려준다. state를 직접 바꾼다.
 * - 처음 실행(lastChecked 없음)이면 읽음으로만 넣고 알리지 않는다.
 * - 내 활동은 includeOwn이 아니면 기록에도 넣지 않고 본 항목으로만 남긴다.
 */
function apply(state, events, { now, includeOwn, config = DEFAULT_CONFIG }) {
  const isFirstRun = state.lastChecked == null;
  const toNotify = [];
  // 이미 기록에 있거나, 이름이 바뀐 저장소에서 같은 GitHub 항목(댓글·리뷰·활동 id)을 본 적 있으면 다시 넣지 않는다.
  const inHistory = new Set(state.history.map((e) => e.id));
  const seenGlobal = new Set(Object.keys(state.seen).map(globalKey).filter(Boolean));
  for (const original of events) {
    const key = globalKey(original.id);
    if (state.seen[original.id] != null || inHistory.has(original.id) || (key && seenGlobal.has(key))) {
      // 이미 본 항목이라도 예전 기록에 없던 PR 작성자 정보는 채운다.
      if (original.prAuthor) {
        const existing = state.history.find((e) => e.id === original.id && e.prAuthor == null);
        if (existing) existing.prAuthor = original.prAuthor;
      }
      continue;
    }
    state.seen[original.id] = original.time;
    const own = isOwn(original, state.me);
    if (!includeOwn && own) continue;
    // includeOwn이어도 내 활동은 읽음으로 넣고 알리지 않는다(내가 한 일을 나에게 알릴 까닭이 없다).
    const event = { ...original, isUnread: !isFirstRun && !own };
    state.history.push(event);
    // 리뷰 요청은 누가 한 활동이 아니라 기다리는 상태라 활동 통계에 세지 않는다.
    if (event.kind !== 'reviewRequested') Stats.addToDaily(state.daily || (state.daily = {}), event);
    if (event.isUnread) toNotify.push(event);
  }
  Stats.pruneDaily(state.daily || (state.daily = {}), now);
  if (!state.dailyStartedAt) state.dailyStartedAt = now;
  // 시계가 잠깐 앞으로 뛰어도(며칠 뒤) 본 항목을 지우지 않게, 지난 확인 시각과 지금 중 이른 쪽을 기준으로 지운다.
  const reference = state.lastChecked ? Math.min(time(state.lastChecked), time(now)) : time(now);
  const cutoff = reference - config.seenRetention;
  for (const [id, seenAt] of Object.entries(state.seen)) {
    if (!(time(seenAt) >= cutoff)) delete state.seen[id];
  }
  state.history.sort(sortNewestFirst);
  trim(state, config.historyLimit);
  state.lastChecked = now;
  // 기록 상한으로 바로 빠진 항목은 알리지 않는다(눌러도 목록에서 찾을 수 없는 알림이 되지 않게).
  const kept = new Set(state.history.map((e) => e.id));
  return toNotify.filter((e) => kept.has(e.id));
}

/** 저장소 이름이 바뀌어도 같은 항목으로 알아볼 수 있는 GitHub 전역 id(댓글·리뷰·활동). PR 번호는 저장소마다 달라 넣지 않는다. */
function globalKey(id) {
  const hash = id.indexOf('#');
  if (hash < 0) return null;
  const suffix = id.slice(hash + 1);
  return /^(ic|rc|review|act):/.test(suffix) ? suffix : null;
}

/**
 * 내가 한 활동인지(WatchState.isOwn과 같은 규칙). PR 닫힘은 목록 API가 닫은 사람을 알려 주지 않는데,
 * 내 PR이 닫힌 것은 대개 내가 닫은 것이라 내 활동으로 본다(머지는 다른 사람이 하는 일이 많아 그렇게 보지 않는다).
 */
function isOwn(event, me) {
  if (!me) return false;
  if (event.actor === me) return true;
  return !event.actor && event.kind === 'prClosed' && event.prAuthor === me;
}

/** 기록을 limit개로 줄인다. 가장 오래된 읽은 항목부터 버리고, 그래도 넘치면 오래된 안 읽은 항목을 버린다. */
function trim(state, limit) {
  let excess = state.history.length - limit;
  if (excess <= 0) return;
  const keep = state.history.map(() => true);
  // 아직 기다리는 리뷰 요청은 읽었어도 남긴다('나를 기다리는 일'에서 빠지지 않게).
  // 미뤄 둔 항목도 남긴다(다시 알릴 항목이 사라지지 않게).
  const pending = (event) => (event.kind === 'reviewRequested'
    && (state.reviewRequests && state.reviewRequests[event.repo] || []).some((request) => request.number === event.number))
    || Boolean(state.snoozed && state.snoozed[event.id]);
  for (let index = state.history.length - 1; index >= 0 && excess > 0; index -= 1) {
    if (!state.history[index].isUnread && !pending(state.history[index])) { keep[index] = false; excess -= 1; }
  }
  for (let index = state.history.length - 1; index >= 0 && excess > 0; index -= 1) {
    if (keep[index]) { keep[index] = false; excess -= 1; }
  }
  state.history = state.history.filter((_, index) => keep[index]);
}

/** id가 없으면 모두 읽음으로 바꾼다. */
function markRead(state, id) {
  for (const event of state.history) {
    if (id == null || event.id === id) event.isUnread = false;
  }
}

function markRepoRead(state, repo) {
  for (const event of state.history) {
    if (event.repo === repo) event.isUnread = false;
  }
}

function markUnread(state, id) {
  for (const event of state.history) {
    if (event.id === id) event.isUnread = true;
  }
}

/** 여러 항목을 한 번에 읽음으로 바꾼다(묶음의 '읽음 표시', '모두 읽음'). */
function markReadIds(state, ids) {
  const set = new Set(ids);
  for (const event of state.history) {
    if (set.has(event.id)) event.isUnread = false;
  }
}

/** '되돌리기': 방금 읽음으로 바꾼 항목을 다시 안 읽음으로. */
function markUnreadIds(state, ids) {
  const set = new Set(ids);
  for (const event of state.history) {
    if (set.has(event.id)) event.isUnread = true;
  }
}

/**
 * 항목을 열었을 때: 같은 PR·이슈(저장소 + 번호)의 안 읽은 항목도 함께 읽음으로 바꾼다.
 * 페이지를 열면 그 PR의 리뷰·댓글도 함께 보게 되기 때문이다. 번호가 없는 항목(push 등)은 그 항목만 바꾼다.
 * GitHub에서 PR과 이슈는 저장소 안에서 번호를 나눠 쓰므로 저장소 + 번호로 같은 대화를 가린다.
 */
function markThreadRead(state, id) {
  const opened = state.history.find((event) => event.id === id);
  if (!opened) return;
  if (opened.number == null) return markRead(state, id);
  for (const event of state.history) {
    if (event.repo === opened.repo && event.number === opened.number) event.isUnread = false;
  }
}

/**
 * 새로고침 결과(refreshed)에 지금 상태(current)의 읽음 표시를 옮겨 온 새 상태를 돌려준다.
 * 새로고침이 도는 몇 초 동안 사용자가 바꾼 읽음 표시를 결과가 덮어쓰지 않게 한다.
 */
function adoptingReadMarks(refreshed, current) {
  const marks = new Map();
  for (const event of current.history) {
    if (!marks.has(event.id)) marks.set(event.id, event.isUnread);
  }
  const merged = clone(refreshed);
  for (const event of merged.history) {
    if (marks.has(event.id)) event.isUnread = marks.get(event.id);
  }
  // 새로고침이 도는 동안 GitHub에서도 읽음으로 바꿨다면(syncReadsToGitHub), 그 기록을 새로고침 결과가 덮지 않게 한다.
  // 덮이면 다음 확인에서 그 읽음을 GitHub에서 읽은 것으로 보고, 그 사이 '되돌리기'한 항목을 다시 읽음으로 바꿨다.
  for (const [key, thread] of Object.entries(merged.threads || {})) {
    const local = current.threads && current.threads[key];
    if (!local || local.id !== thread.id) continue;
    if (local.syncedAt && (!thread.syncedAt || time(local.syncedAt) > time(thread.syncedAt))) {
      thread.syncedAt = local.syncedAt;
      if (!thread.lastReadAt || time(thread.lastReadAt) < time(local.syncedAt)) {
        thread.unread = false;
        thread.lastReadAt = local.lastReadAt;
      }
    }
    if (local.appliedReadAt && (!thread.appliedReadAt || time(local.appliedReadAt) > time(thread.appliedReadAt))) {
      thread.appliedReadAt = local.appliedReadAt;
    }
  }
  return merged;
}

function update(state, event) {
  const index = state.history.findIndex((e) => e.id === event.id);
  if (index >= 0) state.history[index] = event;
}

function unreadCount(state) {
  return state.history.filter((e) => e.isUnread).length;
}

/**
 * 자세히 읽을 저장소를 고른다. 최근 push가 있었거나 알림함에 since 이후 소식이 온 저장소.
 * 알림함은 push 없이 댓글·리뷰만 달린 저장소를 잡는다.
 */
function selectRepos(repos, notifications, { since, now, config = DEFAULT_CONFIG }) {
  const activeSince = time(now) - config.activeWindow;
  const selected = new Set(
    repos
      .filter((repo) => repo.archived !== true && repo.pushed_at != null && time(repo.pushed_at) >= activeSince)
      .map((repo) => repo.full_name),
  );
  for (const thread of notifications) {
    if (time(thread.updated_at) >= time(since)) selected.add(thread.repository.full_name);
  }
  return [...selected].sort();
}

/**
 * 이번 확인에서 읽을 저장소를 고른다(RepoSelector.plan과 같은 규칙).
 * - 바로 읽음: 마지막으로 읽은 뒤 push가 있었거나 알림함 소식이 온 저장소, 지난번에 실패한 저장소, 처음 보는 활동 저장소.
 * - 조금 뒤 읽음: 최근 push가 있었지만(activeWindow) 신호가 없는 저장소는 quietRecheck마다 한 번.
 * - 알림함을 읽을 수 없으면(notifications가 null) 조용한 저장소도 매번 읽고, API 한도가 넉넉하지 않으면 미룬다.
 */
function planRepos(repos, notifications, { lastRead = {}, retry = [], since, now, lowBudget = false, readAll = false, config = DEFAULT_CONFIG }) {
  const activeSince = time(now) - config.activeWindow;
  const selected = new Set(retry);
  for (const repo of repos) {
    if (repo.archived === true || repo.pushed_at == null || time(repo.pushed_at) < activeSince) continue;
    const read = lastRead[repo.full_name];
    if (!read) { selected.add(repo.full_name); continue; }
    const changed = time(repo.pushed_at) > time(read) - config.overlap;
    const due = notifications == null || time(now) - time(read) >= config.quietRecheck;
    // readAll: 사용자가 직접 새로고침했으면 조용한 저장소도 모두 지금 읽는다.
    if (changed || readAll || (due && !lowBudget)) selected.add(repo.full_name);
  }
  for (const thread of notifications || []) {
    const read = lastRead[thread.repository.full_name];
    const from = read ? time(read) - config.overlap : time(since);
    if (time(thread.updated_at) >= from) selected.add(thread.repository.full_name);
  }
  return [...selected].sort();
}

// MARK: GitHub 읽음 동기화

/** GitHub 알림 스레드와 맞대는 키(저장소 + PR·이슈 번호). 번호가 없는 활동(push 등)은 스레드가 없다. */
function threadKey(event) {
  return event.number != null ? `${event.repo}#${event.number}` : null;
}

/** 알림 스레드의 키. PR·이슈만 다룬다(릴리스·Discussion·CI 알림은 GitBell 활동과 맞지 않는다). */
function notificationKey(thread) {
  const subject = thread && thread.subject;
  if (!subject || !['PullRequest', 'Issue'].includes(subject.type) || typeof subject.url !== 'string') return null;
  const number = subject.url.match(/\/(?:pulls|issues)\/(\d+)$/);
  return number && thread.repository ? `${thread.repository.full_name}#${number[1]}` : null;
}

/**
 * 알림함에서 읽은 스레드 중 기록에 있는 PR·이슈의 것을 기억한다. 기록에서 빠진 PR·이슈의 스레드는 잊는다.
 * 이번에 받지 못한 스레드(오래돼 since 밖)는 기록에 남아 있는 동안 그대로 둔다.
 */
function rememberThreads(state, notifications) {
  const keys = new Set(state.history.map(threadKey).filter(Boolean));
  const threads = Object.fromEntries(Object.entries(state.threads || {}).filter(([key]) => keys.has(key)));
  for (const thread of notifications || []) {
    const key = notificationKey(thread);
    if (!key || !keys.has(key)) continue;
    const old = threads[key];
    threads[key] = {
      id: String(thread.id),
      unread: thread.unread === true,
      lastReadAt: thread.last_read_at || null,
      updatedAt: thread.updated_at || null,
      appliedReadAt: old && old.id === String(thread.id) ? old.appliedReadAt : null,
      syncedAt: old && old.id === String(thread.id) ? old.syncedAt || null : null,
    };
  }
  state.threads = threads;
}

/**
 * GitHub에서 읽은 것을 GitBell에도 반영한다. 스레드의 lastReadAt이 지난번에 반영한 것보다 새로우면,
 * 그 PR·이슈에서 그 시각까지 생긴 활동을 읽음으로 바꾼다. 같은 lastReadAt은 한 번만 반영해서,
 * GitBell에서 다시 '안 읽음'으로 바꾼 항목을 덮어쓰지 않는다.
 * newIds: 이번 확인에서 새로 들어온 항목. 사용자가 아직 손대지 않았으니, 이미 반영한 lastReadAt이라도
 * 그 시각 전의 것이면 읽음으로 바꾼다(조용한 저장소를 다시 읽거나 실패를 다시 읽어 뒤늦게 들어온 활동).
 * 읽음으로 바뀐 항목 id를 돌려준다.
 */
function applyGitHubReads(state, newIds = []) {
  const changed = [];
  const fresh = new Set(newIds);
  for (const [key, thread] of Object.entries(state.threads || {})) {
    if (!thread.lastReadAt) continue;
    // GitBell이 GitHub에서 읽음으로 바꾼 것이 돌아온 경우: GitHub 서버 시계가 이 PC와 조금 달라 읽은 시각이
    // 우리가 적어 둔 시각보다 몇 초 늦을 수 있다. 그 읽음은 이미 GitBell의 것이라 다시 반영하지 않는다.
    const ownSync = thread.syncedAt && time(thread.lastReadAt) <= time(thread.syncedAt) + THREAD_SLACK;
    const alreadyApplied = ownSync || (thread.appliedReadAt && time(thread.lastReadAt) <= time(thread.appliedReadAt));
    for (const event of state.history) {
      if (alreadyApplied && !fresh.has(event.id)) continue;
      if (event.isUnread && threadKey(event) === key && time(event.time) <= time(thread.lastReadAt)) {
        event.isUnread = false;
        changed.push(event.id);
      }
    }
    thread.appliedReadAt = thread.lastReadAt;
  }
  return changed;
}


/**
 * GitBell에서 읽은 뒤 GitHub에서도 읽음으로 바꿀 스레드. 이 PR·이슈의 GitBell 활동을 모두 읽었고,
 * GitHub에서는 아직 안 읽음이며, GitHub 쪽에 GitBell이 보이지 않은 더 새 소식이 없을 때만 고른다.
 * isShown: 화면에 보이는 항목인지(숨긴 저장소·'봇 활동 숨기기'). 숨긴 항목은 사용자가 읽을 수 없으니
 * '모두 읽었는지'에 세지 않는다(숨긴 봇 댓글 하나 때문에 그 PR의 GitHub 알림이 계속 안 읽음으로 남았다).
 */
function threadsToMarkRead(state, keys, isShown = () => true) {
  const result = [];
  for (const key of new Set(keys)) {
    const thread = state.threads && state.threads[key];
    if (!thread || !thread.unread) continue;
    const events = state.history.filter((event) => threadKey(event) === key);
    const shown = events.filter(isShown);
    if (shown.length === 0 || shown.some((event) => event.isUnread)) continue;
    // GitHub 스레드의 갱신 시각은 숨긴 활동(봇 댓글)에도 바뀌므로 비교는 모든 활동으로 한다.
    const newest = Math.max(...events.map((event) => time(event.time)));
    if (thread.updatedAt && time(thread.updatedAt) > newest + THREAD_SLACK) continue;
    result.push({ key, id: thread.id });
  }
  return result;
}

/**
 * GitHub에서 읽음으로 바꾼 뒤. 그 시각을 반영한 것으로 두어 다음 확인에서 다시 반영하지 않는다.
 * GitHub에서 읽은 스레드는 그 시각까지 모두 읽은 것이므로, 숨긴 항목(봇 댓글)도 읽음으로 맞춘다
 * (나중에 숨김을 풀었을 때 GitHub에서는 읽은 것이 GitBell에서만 안 읽음으로 보이지 않게).
 * 보이는 항목은 건드리지 않는다(요청이 도는 동안 사용자가 '되돌리기'한 것을 다시 읽음으로 바꾸지 않게).
 */
function markThreadReadOnGitHub(state, key, now, isShown = () => true) {
  const thread = state.threads && state.threads[key];
  if (!thread) return;
  thread.unread = false;
  thread.lastReadAt = now;
  thread.appliedReadAt = now;
  thread.syncedAt = now;
  for (const event of state.history) {
    if (threadKey(event) === key && !isShown(event) && time(event.time) <= time(now)) event.isUnread = false;
  }
}

module.exports = {
  CURRENT_VERSION,
  threadKey,
  notificationKey,
  rememberThreads,
  applyGitHubReads,
  threadsToMarkRead,
  markThreadReadOnGitHub,
  planRepos,
  DEFAULT_CONFIG,
  createState,
  migrated,
  clone,
  apply,
  isOwn,
  markRead,
  markRepoRead,
  markUnread,
  markReadIds,
  markUnreadIds,
  markThreadRead,
  adoptingReadMarks,
  update,
  unreadCount,
  selectRepos,
};
