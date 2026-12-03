// --demo로 띄울 때 쓰는 가상 저장소(acme/…)와 가상 사람. 실제 저장소 이름이 화면·스크린숏에 남지 않게 한다.
'use strict';

const { makeEvent } = require('./core/models');
const { createState } = require('./core/watch-state');

function demoState(now = Date.now()) {
  const ago = (minutes) => new Date(now - minutes * 60 * 1000).toISOString();
  const url = (path) => `https://github.com/${path}`;
  const state = createState();
  state.me = 'you';
  state.lastChecked = ago(1);
  state.checkedRepos = ['acme/web', 'acme/api', 'acme/design-system', 'you/dotfiles'];
  state.history = [
    makeEvent({ id: '10', repo: 'acme/api', kind: 'reviewRequested', time: ago(8), actor: 'jun', number: 345,
      title: 'Cache user sessions in Redis', url: url('acme/api/pull/345'), isUnread: true, prAuthor: 'jun' }),
    makeEvent({ id: '1', repo: 'acme/web', kind: 'reviewApproved', time: ago(3), actor: 'mina', number: 128,
      title: 'Looks great, ship it 🚀', url: url('acme/web/pull/128'), isUnread: true, prAuthor: 'you' }),
    makeEvent({ id: '2', repo: 'acme/api', kind: 'prOpened', time: ago(12), actor: 'jun', number: 342,
      title: 'Add rate limiting to public endpoints', url: url('acme/api/pull/342'), isUnread: true }),
    makeEvent({ id: '3', repo: 'acme/web', kind: 'push', time: ago(25), actor: 'sora', branch: 'feat/search',
      title: 'feat: debounce search input', url: url('acme/web'), commitCount: 3, isUnread: true }),
    makeEvent({ id: '11', repo: 'acme/design-system', kind: 'comment', time: ago(40), actor: 'lee', number: 58,
      title: 'cc @you — can you check the new spacing scale?', url: url('acme/design-system/pull/58'), isUnread: true,
      prAuthor: 'lee', mentionsMe: true }),
    makeEvent({ id: '4', repo: 'acme/design-system', kind: 'reviewChangesRequested', time: ago(48), actor: 'lee',
      number: 57, title: 'Button contrast fails WCAG AA in dark mode', url: url('acme/design-system/pull/57') }),
    makeEvent({ id: '9', repo: 'acme/design-system', kind: 'comment', time: ago(70), actor: 'review-helper[bot]',
      number: 57, title: 'Contrast check: 2 issues found', url: url('acme/design-system/pull/57') }),
    makeEvent({ id: '5', repo: 'acme/api', kind: 'prMerged', time: ago(95), actor: 'mina', number: 339,
      title: 'Migrate auth tokens to rotating keys', url: url('acme/api/pull/339') }),
    makeEvent({ id: '6', repo: 'acme/web', kind: 'comment', time: ago(130), actor: 'jun', number: 127,
      title: 'Can we keep the old route as a redirect for a week?', url: url('acme/web/pull/127'), prAuthor: 'you' }),
    makeEvent({ id: '7', repo: 'acme/api', kind: 'branchCreated', time: ago(60 * 20), actor: 'sora',
      branch: 'fix/timeout', title: 'fix: raise upstream timeout to 30s', url: url('acme/api') }),
    makeEvent({ id: '8', repo: 'acme/design-system', kind: 'prOpened', time: ago(60 * 22), actor: 'lee', number: 56,
      title: 'New color tokens for charts', url: url('acme/design-system/pull/56') }),
  ];
  // 내게 온 리뷰 요청(맨 위 '나를 기다리는 일'), 나중에 볼 항목 하나, 마지막으로 패널을 닫은 때(요약 줄).
  state.reviewRequests = { 'acme/api': [{ number: 345, title: 'Cache user sessions in Redis', url: url('acme/api/pull/345'),
    author: 'jun', avatar: null, updatedAt: ago(8) }] };
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  state.snoozed = { 8: { until: tomorrow.toISOString() } };
  state.lastSeenAt = ago(30);
  // '내 리뷰': 리뷰할 수 있는 열린 PR과 내가 리뷰한 PR(하나는 리뷰 뒤 새 커밋이 들어왔다).
  const pull = (repo, number, title, author, minutes, headSha = 'head') => ({ number, title, url: url(`${repo}/pull/${number}`),
    author, avatar: null, updatedAt: ago(minutes), headSha });
  state.openPulls = {
    'acme/api': [pull('acme/api', 345, 'Cache user sessions in Redis', 'jun', 8), pull('acme/api', 342, 'Add rate limiting to public endpoints', 'jun', 12),
      pull('acme/api', 340, 'Return 429 with Retry-After', 'mina', 60 * 3)],
    'acme/design-system': [pull('acme/design-system', 58, 'Spacing scale v2', 'lee', 40, 'new'),
      pull('acme/design-system', 56, 'New color tokens for charts', 'lee', 60 * 22)],
  };
  const review = (repo, number, title, author, state, minutes, extra = {}) => [`${repo}#${number}`, { repo, number, title,
    url: url(`${repo}/pull/${number}`), author, state, at: ago(minutes), commit: 'head', headSha: 'head', closedAs: null, ...extra }];
  state.myReviews = Object.fromEntries([
    review('acme/design-system', 58, 'Spacing scale v2', 'lee', 'COMMENTED', 60 * 5, { headSha: 'new' }),
    review('acme/api', 340, 'Return 429 with Retry-After', 'mina', 'CHANGES_REQUESTED', 60 * 26),
    review('acme/web', 126, 'Prefetch search results on hover', 'sora', 'APPROVED', 60 * 50, { closedAs: 'merged' }),
  ]);
  return state;
}

module.exports = { demoState };
