// 확인(poller)의 안정성(PollerReliabilityTests.swift와 같은 경우):
// 실패한 저장소를 다음에 그때부터 다시 읽기, since 묶기, 한도에 걸리면 push 읽기 멈추기.
'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const Poller = require('../../src/core/poller');
const WatchState = require('../../src/core/watch-state');
const { GitHubError } = require('../../src/core/github-api');

/** 요청한 경로를 적어 두는 가짜 GitHub. 경로 앞부분으로 응답(값) 또는 오류(Error)를 고른다. */
function recordingGitHub(routes) {
  const table = [...routes];
  const paths = [];
  return {
    paths,
    replace(prefix, reply) {
      const index = table.findIndex(([key]) => key === prefix);
      if (index >= 0) table.splice(index, 1);
      table.unshift([prefix, reply]);
    },
    async get(path) {
      paths.push(path);
      const route = table.find(([prefix]) => path.startsWith(prefix));
      if (!route) throw new GitHubError('http', path, 404);
      if (route[1] instanceof Error) throw route[1];
      return JSON.parse(JSON.stringify(route[1]));
    },
  };
}

const repoRoutes = (repo) => [[`repos/${repo}/pulls/comments`, []], [`repos/${repo}/pulls`, []],
  [`repos/${repo}/issues/comments`, []], [`repos/${repo}/activity`, []]];

const github = (pushedAt) => recordingGitHub([
  ['user/repos', [{ full_name: 'o/a', pushed_at: pushedAt, archived: false }, { full_name: 'o/b', pushed_at: pushedAt, archived: false }]],
  ['notifications', []],
  ...repoRoutes('o/a'), ...repoRoutes('o/b'),
]);

function state(lastChecked, extra = {}) {
  return { ...WatchState.createState(), me: 'me', lastChecked, ...extra };
}

test('확인: 읽지 못한 저장소는 다음에 그때부터 다시 읽는다', async () => {
  const api = github('2026-11-09T11:00:00Z');
  api.replace('repos/o/b/pulls', new GitHubError('network', 'offline'));
  const first = await Poller.refresh(api, state('2026-11-09T11:58:00Z'), { now: '2026-11-09T12:00:00Z', includeOwn: false });
  assert.deepEqual(first.failedRepos, ['o/b']);
  // 11:58 - 10분 = 11:48 → 10분 단위로 11:40
  assert.deepEqual(first.state.retrySince, { 'o/b': '2026-11-09T11:40:00Z' });

  api.replace('repos/o/b/pulls', []);
  // 최근 댓글 한 쪽(30개)이 모두 새 댓글이면 빠뜨리지 않게 저장소마다 다시 읽기 시작할 시각(since)으로 다시 읽는다.
  const busy = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, created_at: '2026-11-09T12:29:00Z', html_url: 'h', issue_url: 'u', body: '', user: { login: 'amy' } }));
  api.replace('repos/o/a/issues/comments', busy);
  api.replace('repos/o/b/issues/comments', busy);
  const second = await Poller.refresh(api, first.state, { now: '2026-11-09T12:30:00Z', includeOwn: false });
  assert.ok(api.paths.some((p) => p.startsWith('repos/o/b/issues/comments?since=2026-11-09T11:40:00Z')));
  assert.ok(api.paths.some((p) => p.startsWith('repos/o/a/issues/comments?since=2026-11-09T11:50:00Z')));
  assert.deepEqual(second.state.retrySince, {}, '읽고 나면 기억을 지운다');
});

test('확인: 지워졌거나 권한이 없어진 저장소(404)는 다시 읽으려 기억하지 않는다', async () => {
  const api = github('2026-11-09T11:00:00Z');
  api.replace('repos/o/b/pulls', new GitHubError('http', 'Not Found', 404));
  const result = await Poller.refresh(api, state('2026-11-09T11:58:00Z'), { now: '2026-11-09T12:00:00Z', includeOwn: false });
  assert.deepEqual(result.failedRepos, ['o/b']);
  assert.deepEqual(result.state.retrySince, {});
});

test('확인: 목록에서 빠져도 지난번에 실패한 저장소는 다시 읽는다', async () => {
  const api = github('2026-10-01T00:00:00Z');
  const result = await Poller.refresh(api, state('2026-11-09T11:58:00Z', { retrySince: { 'o/b': '2026-11-09T11:00:00Z' } }),
    { now: '2026-11-09T12:00:00Z', includeOwn: false });
  assert.deepEqual(result.state.checkedRepos, ['o/b']);
});

test('확인: since는 하루보다 앞으로 가지 않고 10분 단위로 맞춘다', () => {
  const config = WatchState.DEFAULT_CONFIG;
  const now = '2026-11-20T12:07:00Z';
  const iso = (ms) => new Date(ms).toISOString().replace('.000', '');
  assert.equal(iso(Poller.sinceTime('2026-11-20T12:05:30Z', now, config)), '2026-11-20T11:50:00Z');
  assert.equal(iso(Poller.sinceTime('2026-11-10T00:00:00Z', now, config)), '2026-11-19T12:00:00Z', '오래 꺼 두었어도 하루까지만');
  assert.equal(iso(Poller.sinceTime(null, now, config)), '2026-11-19T12:00:00Z', '처음 실행은 하루 전부터');
});

test('확인: 커밋 제목을 읽다 한도에 걸리면 남은 push는 다음으로 미룬다', async () => {
  const pushes = Array.from({ length: 8 }, (_, index) => ({ id: index + 1, activity_type: 'push', ref: 'refs/heads/main',
    before: `b${index}`, after: `a${index}`, actor: { login: 'amy' }, timestamp: '2026-11-09T11:59:00Z' }));
  const limited = new GitHubError('rateLimited', 'rate limit', 403, null);
  const api = recordingGitHub([
    ['user/repos', [{ full_name: 'o/a', pushed_at: '2026-11-09T11:59:00Z', archived: false }]],
    ['notifications', []],
    ['repos/o/a/activity', pushes],
    ['repos/o/a/compare', limited],
    ['repos/o/a/commits', limited],
    ...repoRoutes('o/a'),
  ]);
  const result = await Poller.refresh(api, state('2026-11-09T11:58:00Z'), { now: '2026-11-09T12:00:00Z', includeOwn: false });
  const pushCalls = api.paths.filter((p) => p.includes('/compare/') || p.includes('/commits/'));
  assert.equal(pushCalls.length, WatchState.DEFAULT_CONFIG.maxConcurrentRepos, '한도에 걸린 묶음까지만, 마지막 커밋으로 다시 읽지 않는다');
  assert.ok(result.state.history.every((event) => !event.detailResolved), '다음 확인 때 다시 읽는다');
});

// 조용한 저장소는 덜 자주, 바뀐 저장소는 바로(PollerReliabilityTests.swift와 같은 경우).
test('요청 줄이기: 새 push가 없는 저장소는 15분마다만 다시 읽는다', () => {
  const repos = [{ full_name: 'o/quiet', pushed_at: '2026-11-09T09:00:00Z' }, { full_name: 'o/busy', pushed_at: '2026-11-09T11:59:00Z' }];
  const lastRead = { 'o/quiet': '2026-11-09T11:55:00Z', 'o/busy': '2026-11-09T11:55:00Z' };
  assert.deepEqual(WatchState.planRepos(repos, [], { lastRead, since: '2026-11-09T11:50:00Z', now: '2026-11-09T12:00:00Z' }), ['o/busy']);
  assert.deepEqual(WatchState.planRepos(repos, [], { lastRead, since: '2026-11-09T12:00:00Z', now: '2026-11-09T12:10:00Z' }),
    ['o/busy', 'o/quiet'], '15분이 지나면 조용한 저장소도 읽는다');
  assert.deepEqual(WatchState.planRepos(repos, [], { lastRead, since: '2026-11-09T11:50:00Z', now: '2026-11-09T12:00:00Z', readAll: true }),
    ['o/busy', 'o/quiet'], '직접 새로고침하면 조용한 저장소도 지금 읽는다');
});

test('요청 줄이기: 새 push나 알림은 이어서 세 번까지만 읽고, 다음 신호가 올 때까지 쉰다', async () => {
  const api = github('2026-11-09T09:00:00Z');
  let current = state('2026-11-09T11:59:00Z', { lastRead: { 'o/a': '2026-11-09T11:59:00Z', 'o/b': '2026-11-09T11:59:00Z' } });
  const readAt = async (minute) => {
    const result = await Poller.refresh(api, current, { now: `2026-11-09T12:0${minute}:00Z`, includeOwn: false });
    current = result.state;
    return current.checkedRepos;
  };
  const pushed = (at) => [{ full_name: 'o/a', pushed_at: at, archived: false }, { full_name: 'o/b', pushed_at: '2026-11-09T09:00:00Z', archived: false }];
  api.replace('user/repos', pushed('2026-11-09T11:59:30Z'));
  assert.deepEqual([await readAt(0), await readAt(1), await readAt(2), await readAt(3)], [['o/a'], ['o/a'], ['o/a'], []]);
  // 이 PC 시계가 GitHub보다 몇 분 빨라 새 신호가 마지막으로 읽은 때보다 앞이어도, 지난 신호보다 새로우면 읽는다.
  api.replace('user/repos', pushed('2026-11-09T11:59:40Z'));
  assert.deepEqual(await readAt(4), ['o/a']);
  api.replace('notifications', [{ id: 1, updated_at: '2026-11-09T12:04:30Z', repository: { full_name: 'o/b' }, subject: null }]);
  assert.deepEqual(await readAt(5), ['o/a', 'o/b']);
});

test('요청 줄이기: 새 push나 바뀐 PR이 없으면 활동과 리뷰 댓글은 요청하지 않는다', async () => {
  const pull = (updatedAt) => ({ number: 1, title: 'PR', state: 'open', html_url: 'h', user: { login: 'amy' }, created_at: '2026-11-01T00:00:00Z', updated_at: updatedAt });
  const requested = async (pushedAt, pulls) => {
    const api = recordingGitHub(repoRoutes('o/a'));
    api.replace('repos/o/a/pulls?', pulls);
    await Poller.snapshot(api, 'o/a', '2026-11-09T11:50:00Z', { pushedAt });
    return api.paths.map((path) => path.replace(/^repos\/o\/a\//, '').split('?')[0]).sort();
  };
  const before = '2026-11-09T11:00:00Z';
  const after = '2026-11-09T11:51:00Z';
  assert.deepEqual(await requested(before, [pull(before)]), ['issues/comments', 'pulls']);
  assert.deepEqual(await requested(after, [pull(before)]), ['activity', 'issues/comments', 'pulls']);
  assert.deepEqual(await requested(before, [pull(after), pull(before)]),
    ['issues/comments', 'pulls', 'pulls/1/reviews', 'pulls/comments']);
  assert.deepEqual(await requested(null, []), ['activity', 'issues/comments', 'pulls'], '마지막 push를 모르면 활동을 읽는다');
});

test('요청 줄이기: 알림함 소식은 바로 읽고, 한도가 넉넉하지 않으면 조용한 저장소는 미룬다', () => {
  const repos = [{ full_name: 'o/quiet', pushed_at: '2026-11-09T09:00:00Z' }];
  const lastRead = { 'o/quiet': '2026-11-09T11:00:00Z' };
  const notifications = [{ updated_at: '2026-11-09T11:58:00Z', repository: { full_name: 'o/talk' } }];
  assert.deepEqual(WatchState.planRepos(repos, notifications,
    { lastRead, since: '2026-11-09T11:50:00Z', now: '2026-11-09T12:00:00Z', lowBudget: true }), ['o/talk']);
  assert.deepEqual(WatchState.planRepos(repos, null, { lastRead, since: '2026-11-09T11:50:00Z', now: '2026-11-09T12:00:00Z' }),
    ['o/quiet'], '알림함을 읽을 수 없으면 신호가 없어 매번 읽는다');
});

test('요청 줄이기: 한도가 넉넉하지 않으면 push 커밋 제목을 읽지 않는다', async () => {
  const pushes = [{ id: 1, activity_type: 'push', ref: 'refs/heads/main', before: 'a', after: 'b', actor: { login: 'amy' }, timestamp: '2026-11-09T11:59:00Z' }];
  const api = recordingGitHub([
    ['user/repos', [{ full_name: 'o/a', pushed_at: '2026-11-09T11:59:00Z', archived: false }]],
    ['notifications', []], ['repos/o/a/activity', pushes], ...repoRoutes('o/a'),
  ]);
  api.remaining = () => 120;
  await Poller.refresh(api, state('2026-11-09T11:58:00Z'), { now: '2026-11-09T12:00:00Z', includeOwn: false });
  assert.equal(api.paths.filter((p) => p.includes('/compare/') || p.includes('/commits/')).length, 0);
});

test('확인: 댓글은 늘 같은 주소로 읽고(304를 받게), 한 쪽이 모두 새 댓글일 때만 since로 다시 읽어 빠뜨리지 않는다', async () => {
  const comment = (id, at) => ({ id, created_at: at, html_url: `https://github.com/o/a/issues/1#c${id}`,
    issue_url: 'https://api.github.com/repos/o/a/issues/1', body: `c${id}`, user: { login: 'amy' } });
  const api = github('2026-11-09T12:00:00Z');
  // 조용한 저장소: 최근 30개 중 since(11:50) 앞의 것이 있으면 그것으로 충분하다.
  const quiet = [comment(31, '2026-11-09T11:59:00Z'), ...Array.from({ length: 29 }, (_, i) => comment(i + 1, '2026-11-09T09:00:00Z'))];
  api.replace('repos/o/a/issues/comments', quiet);
  const first = await Poller.refresh(api, state('2026-11-09T12:00:00Z'), { now: '2026-11-09T12:00:00Z', includeOwn: false });
  assert.deepEqual(first.newEvents.filter((e) => e.repo === 'o/a').map((e) => e.title), ['c31']);
  assert.ok(!api.paths.some((p) => p.includes('comments?since=')), api.paths.join('\n'));

  // 바쁜 저장소: 최근 30개가 모두 since 뒤라 더 있을 수 있다 → since로 다시 읽어 31번째 댓글도 잡는다.
  const busy = Array.from({ length: 31 }, (_, i) => comment(100 + i, '2026-11-09T12:01:00Z'));
  // 가짜는 앞부분이 맞는 첫 경로로 답하고 replace는 맨 앞에 넣으므로, 더 긴 since 경로를 나중에 넣는다.
  api.replace('repos/o/a/issues/comments', busy.slice(0, 30));
  api.replace('repos/o/a/issues/comments?since=', busy);
  const second = await Poller.refresh(api, first.state, { now: '2026-11-09T12:02:00Z', includeOwn: false });
  assert.ok(api.paths.some((p) => p.startsWith('repos/o/a/issues/comments?since=')));
  assert.equal(second.newEvents.filter((e) => e.repo === 'o/a').length, 31);
});
