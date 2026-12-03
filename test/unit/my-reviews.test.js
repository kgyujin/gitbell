// '내 리뷰': 리뷰할 수 있는 PR과 내가 리뷰한 PR을 이미 읽는 PR 목록·리뷰만으로 만든다(API를 더 부르지 않는다).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const MyReviews = require('../../src/core/my-reviews');
const WatchState = require('../../src/core/watch-state');
const { clockAt, fakeGitHub, makeModel } = require('./fake-github');

const NOW = '2026-11-26T09:00:00Z';
const display = { hiddenRepositories: [], hidesBots: false };
const pull = (number, fields = {}) => ({
  number, title: `PR ${number}`, html_url: `https://github.com/o/r/pull/${number}`, state: 'open', draft: false,
  user: { login: 'amy', avatar_url: null }, updated_at: '2026-11-25T00:00:00Z', merged_at: null, closed_at: null,
  head: { ref: `b${number}`, sha: 'h1' }, requested_reviewers: [], requested_teams: [], ...fields,
});
const review = (login, state, at, commit = 'h1') => ({ id: Date.parse(at), state, user: { login }, submitted_at: at, commit_id: commit });
const keys = (list) => list.map((item) => `${item.repo}#${item.number}`);

test('내 리뷰: 리뷰하지 않은 남의 열린 PR만 리뷰할 수 있는 PR이다(내 PR·초안·닫힌 PR 제외)', () => {
  const state = WatchState.createState();
  MyReviews.update(state, { 'o/r': {
    pulls: [pull(1), pull(2, { user: { login: 'Me' } }), pull(3, { draft: true }), pull(4, { state: 'closed', closed_at: NOW }), pull(5)],
    reviewsByPR: { 5: [review('amy', 'COMMENTED', '2026-11-25T01:00:00Z'), review('me', 'APPROVED', '2026-11-25T02:00:00Z')] },
  } }, 'me', NOW);
  const { reviewable, reviewed } = MyReviews.lists(state, display);
  assert.deepEqual(keys(reviewable), ['o/r#1']);
  assert.deepEqual(keys(reviewed), ['o/r#5']);
  assert.equal(reviewed[0].state, 'APPROVED');
});

test('내 리뷰: 내게 리뷰를 요청한 PR이 먼저이고, 리뷰한 뒤 다시 요청하면 다시 리뷰할 수 있는 PR이 된다', () => {
  const state = WatchState.createState();
  MyReviews.update(state, { 'o/r': {
    pulls: [pull(1, { updated_at: '2026-11-25T05:00:00Z' }), pull(2), pull(3)],
    reviewsByPR: { 3: [review('me', 'CHANGES_REQUESTED', '2026-11-25T02:00:00Z')] },
  } }, 'me', NOW);
  state.reviewRequests = { 'o/r': [{ number: 2, updatedAt: NOW }, { number: 3, updatedAt: NOW }] };
  const reviewable = MyReviews.lists(state, display).reviewable;
  assert.deepEqual(keys(reviewable), ['o/r#2', 'o/r#3', 'o/r#1']);
  assert.deepEqual(reviewable.map((item) => item.requested), [true, true, false]);
});

test('내 리뷰: 상태는 마지막 승인·수정 요청을 따르고, 리뷰한 뒤 새 커밋이 들어오면 알린다', () => {
  const state = WatchState.createState();
  const reviews = [review('me', 'CHANGES_REQUESTED', '2026-11-25T01:00:00Z', 'h0'), review('me', 'COMMENTED', '2026-11-25T03:00:00Z', 'h1'),
    review('me', 'PENDING', '2026-11-25T04:00:00Z')];
  MyReviews.update(state, { 'o/r': { pulls: [pull(1)], reviewsByPR: { 1: reviews } } }, 'me', NOW);
  let [item] = MyReviews.lists(state, display).reviewed;
  assert.equal(item.state, 'CHANGES_REQUESTED', '뒤에 단 댓글 리뷰로 바뀌지 않는다');
  assert.equal(item.at, '2026-11-25T03:00:00Z', '작성 중(PENDING)인 리뷰는 세지 않는다');
  assert.equal(item.newCommits, false);

  // 새 커밋이 들어왔다. 리뷰는 다시 읽지 않아도(이번 확인에 리뷰가 없어도) 기억한 것을 쓴다.
  MyReviews.update(state, { 'o/r': { pulls: [pull(1, { head: { ref: 'b1', sha: 'h2' } })], reviewsByPR: {} } }, 'me', NOW);
  [item] = MyReviews.lists(state, display).reviewed;
  assert.equal(item.state, 'CHANGES_REQUESTED');
  assert.equal(item.newCommits, true);
  assert.deepEqual(keys(MyReviews.lists(state, display).reviewable), [], '리뷰한 PR은 다시 요청받기 전까지 리뷰할 수 있는 PR에 없다');

  // 머지되면 새 커밋 표시 대신 머지됨.
  MyReviews.update(state, { 'o/r': { pulls: [pull(1, { state: 'closed', merged_at: NOW, closed_at: NOW, head: { ref: 'b1', sha: 'h2' } })] } }, 'me', NOW);
  [item] = MyReviews.lists(state, display).reviewed;
  assert.equal(item.closedAs, 'merged');
  assert.equal(item.newCommits, false);
});

test('내 리뷰: 읽지 않은 저장소는 그대로 두고, 30일이 지난 리뷰는 잊고, 숨긴 저장소·봇 PR은 빼고 보인다', () => {
  const state = WatchState.createState();
  MyReviews.update(state, {
    'o/r': { pulls: [pull(1), pull(2, { user: { login: 'renovate[bot]' } })], reviewsByPR: { 1: [review('me', 'APPROVED', '2026-11-25T00:00:00Z')] } },
    'o/s': { pulls: [pull(7)] },
  }, 'me', NOW);
  MyReviews.update(state, { 'o/r': { pulls: [pull(1), pull(2, { user: { login: 'renovate[bot]' } })] } }, 'me', NOW);
  assert.deepEqual(keys(MyReviews.lists(state, display).reviewable), ['o/r#2', 'o/s#7'], '이번에 읽지 않은 o/s는 지난번 것을 쓴다');
  assert.deepEqual(keys(MyReviews.lists(state, { hiddenRepositories: ['o/s'], hidesBots: true }).reviewable), []);

  MyReviews.update(state, { 'o/r': { pulls: [] } }, 'me', '2026-12-30T00:00:00Z');
  assert.deepEqual(MyReviews.lists(state, display).reviewed, []);
  assert.deepEqual(Object.keys(state.openPulls), ['o/s'], '열린 PR이 없어진 저장소는 지운다');
});

test('내 리뷰: 두 목록에 있는 PR만 연다', () => {
  const state = WatchState.createState();
  MyReviews.update(state, { 'o/r': { pulls: [pull(1)] } }, 'me', NOW);
  assert.equal(MyReviews.urlFor(state, 'o/r', 1), 'https://github.com/o/r/pull/1');
  assert.equal(MyReviews.urlFor(state, 'o/r', 99), null);
});

test('상태: 0.7.0의 활동 차트 합계는 지우고, 망가진 내 리뷰 기록은 버린다', () => {
  const old = { ...WatchState.createState(), daily: { '2026-11-25': {} }, dailyStartedAt: NOW, backfill: { doneAt: NOW },
    openPulls: { 'o/r': [{ number: 1, updatedAt: NOW }, { number: 'x' }] }, myReviews: { a: { repo: 'o/r', number: 1, at: NOW }, b: { repo: 'o/r' } } };
  const state = WatchState.migrated(old);
  assert.equal('daily' in state || 'dailyStartedAt' in state || 'backfill' in state, false);
  assert.deepEqual(state.openPulls, { 'o/r': [{ number: 1, updatedAt: NOW }] });
  assert.deepEqual(Object.keys(state.myReviews), ['a']);
});

test('앱: 확인하면 리뷰할 수 있는 PR과 내가 리뷰한 PR이 생기고, 리뷰 화면에서 PR을 연다', async () => {
  const clock = clockAt(NOW);
  const gh = fakeGitHub(clock);
  for (const item of gh.pulls) item.state = 'open';
  const opened = [];
  const model = makeModel(gh, clock);
  model.deps.system = { ...model.deps.system, openURL: (url) => opened.push(url) };
  gh.pulls.push({ ...gh.pulls[1], number: 7, title: 'PR 7', html_url: 'https://github.com/o/r/pull/7' });
  await model.refresh();
  model.setShowingReviews(true);
  assert.deepEqual(keys(model.viewModel().reviews.reviewable), ['o/r#6', 'o/r#7'], '내 PR(#5)은 빠진다');

  clock.advance(5);
  gh.reviews[6] = [review('me', 'APPROVED', clock.now())];
  gh.pulls.find((item) => item.number === 6).updated_at = clock.now();
  await model.refresh();
  const { reviewable, reviewed } = model.viewModel().reviews;
  assert.deepEqual(keys(reviewable), ['o/r#7']);
  assert.deepEqual(keys(reviewed), ['o/r#6']);
  model.openPullRequest('o/r', 6);
  model.openPullRequest('o/r', 5);
  assert.deepEqual(opened, ['https://github.com/o/r/pull/6']);
  model.setShowingReviews(false);
  assert.equal(model.viewModel().reviews, null, '안 볼 때는 만들지 않는다');
});

test('앱: 처음 확인하는 저장소는 목록에 있는 남의 PR 리뷰를 GraphQL 한 번으로 읽어 오래전 리뷰도 안다(한 번뿐, 실패하면 다음에)', async () => {
  const clock = clockAt(NOW);
  const gh = fakeGitHub(clock);
  for (const item of gh.pulls) item.state = 'open';
  gh.pulls.push({ ...gh.pulls[1], number: 7, title: 'PR 7', html_url: 'https://github.com/o/r/pull/7' });
  // #6은 일주일 전에 리뷰했고 그 뒤로 바뀌지 않았다(평소 확인은 바뀐 PR의 리뷰만 읽어 모른다).
  gh.reviews[6] = [review('me', 'APPROVED', '2026-11-19T00:00:00Z')];
  const queries = [];
  let failNext = true;
  const model = makeModel(gh, clock);
  const createAPI = model.deps.createAPI;
  model.deps.createAPI = (token) => ({
    ...createAPI(token),
    graphql: async (query) => {
      queries.push(query);
      if (failNext) { failNext = false; throw new Error('잠깐 실패'); }
      const node = (r) => ({ databaseId: r.id, state: r.state, body: '', submittedAt: r.submitted_at, url: 'u', commit: { oid: r.commit_id },
        author: { __typename: 'User', login: r.user.login } });
      const numbers = [...query.matchAll(/p(\d+): pullRequest/g)].map((m) => Number(m[1]));
      return { repository: Object.fromEntries(numbers.map((n) => [`p${n}`, { reviews: { nodes: (gh.reviews[n] || []).map(node) } }])) };
    },
  });
  model.setShowingReviews(true);

  await model.refresh();
  assert.equal(queries.length, 1);
  assert.deepEqual(keys(model.viewModel().reviews.reviewable), ['o/r#6', 'o/r#7'], '실패하면 아직 모른다');
  assert.deepEqual(model.state.reviewsKnown, {});

  clock.advance(5);
  await model.refresh();
  assert.equal(queries.length, 2, '다음 확인에서 다시 한다');
  assert.match(queries[1], /p6: pullRequest/);
  assert.match(queries[1], /p7: pullRequest/);
  assert.doesNotMatch(queries[1], /p5: pullRequest/, '내 PR은 묻지 않는다');
  const { reviewable, reviewed } = model.viewModel().reviews;
  assert.deepEqual(keys(reviewable), ['o/r#7']);
  assert.deepEqual(keys(reviewed), ['o/r#6']);
  assert.deepEqual(Object.keys(model.state.reviewsKnown), ['o/r']);

  clock.advance(5);
  await model.refresh();
  assert.equal(queries.length, 2, '한 번 채운 저장소는 다시 묻지 않는다');
});

test('앱: 예전에 켜 둔 내 PR 필터는 켤 때 끄고(칩이 내 리뷰로 바뀌었다), 내 리뷰를 보다가 알림 필터를 고르면 알림 목록으로 돌아온다', () => {
  const clock = clockAt('2026-05-10T00:00:00Z');
  const model = makeModel(fakeGitHub(), clock, { query: { mineOnly: true, unreadOnly: true } });
  assert.equal(model.viewModel().query.mineOnly, false);
  assert.equal(model.viewModel().query.unreadOnly, true, '다른 필터는 그대로');
  model.setShowingReviews(true);
  model.setQuery({ search: 'x' });
  assert.equal(model.viewModel().showingReviews, true, '검색어만 바꾸면 그대로');
  model.setQuery({ category: 'pullRequests' });
  assert.equal(model.viewModel().showingReviews, false);
  model.setShowingReviews(true);
  model.setShowingSearch(true);
  assert.equal(model.viewModel().showingReviews, false, '검색을 열면 알림 목록으로');
});
