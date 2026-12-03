// '내 리뷰': 리뷰할 수 있는 열린 PR과 내가 리뷰한 PR.
// AI나 추가 API 호출 없이, 확인할 때 이미 읽는 PR 목록(최근 바뀐 30개)과 바뀐 PR의 리뷰만 쓴다.
'use strict';

const { time } = require('./models');
const { isBot } = require('./event-builder');

/** 내가 리뷰한 PR을 기억하는 기간과 수. */
const KEEP_MS = 30 * 24 * 3600 * 1000;
const MAX_REVIEWED = 50;

const sameLogin = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
const authorOf = (pull) => (pull.user && pull.user.login) || '';
const pullURL = (repo, pull) => pull.html_url || `https://github.com/${repo}/pull/${pull.number}`;
const closedAs = (pull) => (pull.merged_at ? 'merged' : pull.state === 'closed' || pull.closed_at ? 'closed' : null);

/**
 * 한 PR의 리뷰 중 내 것을 하나로 줄인다. 상태는 마지막 승인·수정 요청·기각을 따르고(그 뒤 단 댓글 리뷰로 바뀌지 않는다),
 * 시각과 커밋은 마지막 리뷰를 따른다(그 뒤에 들어온 커밋이 있는지 보려고).
 */
function summarize(reviews, me) {
  const mine = (reviews || []).filter((review) => review && review.user && sameLogin(review.user.login, me)
    && review.state && review.state !== 'PENDING' && review.submitted_at)
    .sort((a, b) => time(a.submitted_at) - time(b.submitted_at));
  if (mine.length === 0) return null;
  const last = mine[mine.length - 1];
  const decisive = mine.filter((review) => review.state !== 'COMMENTED').pop();
  return { state: (decisive || last).state, at: last.submitted_at, commit: last.commit_id || null };
}

/**
 * 이번에 읽은 저장소로 열린 PR 목록과 내 리뷰 기록을 바꾼다. state를 직접 바꾼다.
 * 읽지 않은 저장소(조용한 저장소)는 지난번 것을 그대로 둔다.
 * @param {Object<string, {pulls: object[], reviewsByPR?: Object<number, object[]>}>} read
 */
function update(state, read, me, now) {
  if (!me) return;
  const openPulls = { ...(state.openPulls || {}) };
  const reviewed = { ...(state.myReviews || {}) };
  for (const [repo, { pulls, reviewsByPR = {} }] of Object.entries(read)) {
    const open = [];
    for (const pull of pulls || []) {
      if (!pull || sameLogin(authorOf(pull), me)) continue;
      const key = `${repo}#${pull.number}`;
      const headSha = (pull.head && pull.head.sha) || null;
      if (pull.state === 'open' && !closedAs(pull) && pull.draft !== true) {
        open.push({ number: pull.number, title: pull.title || '', url: pullURL(repo, pull), author: authorOf(pull),
          avatar: (pull.user && pull.user.avatar_url) || null, updatedAt: pull.updated_at, headSha });
      }
      const review = Object.hasOwn(reviewsByPR, pull.number) ? summarize(reviewsByPR[pull.number], me) : null;
      if (!review && !reviewed[key]) continue;
      reviewed[key] = { ...reviewed[key], ...(review || {}), repo, number: pull.number, title: pull.title || '',
        url: pullURL(repo, pull), author: authorOf(pull), headSha, closedAs: closedAs(pull) };
    }
    if (open.length) openPulls[repo] = open;
    else delete openPulls[repo];
  }
  const kept = Object.entries(reviewed)
    .filter(([, review]) => time(now) - time(review.at) < KEEP_MS)
    .sort(([, a], [, b]) => time(b.at) - time(a.at))
    .slice(0, MAX_REVIEWED);
  state.openPulls = openPulls;
  state.myReviews = Object.fromEntries(kept);
}

/**
 * 화면에 그릴 두 목록. 숨긴 저장소는 빼고, 봇을 숨기면 봇이 연 PR도 뺀다.
 * reviewable: 열린 PR 중 내가 리뷰하지 않았거나 내게 리뷰를 (다시) 요청한 것. 요청받은 것이 먼저, 그다음 최근 바뀐 순.
 * reviewed: 내가 리뷰한 PR, 최근 리뷰한 순. 리뷰한 뒤 새 커밋이 들어왔으면 newCommits.
 */
function lists(state, display) {
  const shown = (repo, author) => !display.hiddenRepositories.includes(repo) && !(display.hidesBots && isBot(author));
  const myReviews = state.myReviews || {};
  const requested = (repo, number) => (state.reviewRequests && state.reviewRequests[repo] || []).some((r) => r.number === number);
  const reviewable = Object.entries(state.openPulls || {}).flatMap(([repo, pulls]) => pulls
    .filter((pull) => shown(repo, pull.author))
    .map((pull) => ({ ...pull, repo, requested: requested(repo, pull.number) }))
    .filter((pull) => pull.requested || !myReviews[`${repo}#${pull.number}`]))
    .sort((a, b) => Number(b.requested) - Number(a.requested) || time(b.updatedAt) - time(a.updatedAt));
  const reviewed = Object.values(myReviews)
    .filter((review) => shown(review.repo, review.author))
    .map((review) => ({ ...review,
      newCommits: !review.closedAs && Boolean(review.commit && review.headSha && review.commit !== review.headSha) }))
    .sort((a, b) => time(b.at) - time(a.at));
  return { reviewable, reviewed };
}

/** 두 목록에 있는 PR의 주소(화면이 임의 주소를 열지 못하게 이것만 연다). */
function urlFor(state, repo, number) {
  const review = (state.myReviews || {})[`${repo}#${number}`];
  if (review) return review.url;
  const pull = ((state.openPulls || {})[repo] || []).find((item) => item.number === number);
  return pull ? pull.url : null;
}

module.exports = { update, lists, urlFor, summarize, KEEP_MS, MAX_REVIEWED };
