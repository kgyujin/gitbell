// API 한도 절약: 바뀐 PR의 리뷰를 GraphQL 한 번으로 읽고, 안 되면 REST로 읽는다.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Poller = require('../../src/core/poller');
const { GitHubError, createGitHubAPI, createResponseCache } = require('../../src/core/github-api');
const { DEFAULT_CONFIG } = require('../../src/core/watch-state');

const node = (id, state, login, typename = 'User') => ({
  databaseId: id, state, body: '', submittedAt: '2026-11-09T05:50:00Z', url: `https://github.com/o/r/pull/1#pullrequestreview-${id}`,
  commit: { oid: 'c1' }, author: { __typename: typename, login, avatarUrl: `https://avatars/${login}` },
});

test('리뷰: 바뀐 PR 여러 개를 GraphQL 한 번으로 읽고 REST 모양으로 바꾼다', async () => {
  const queries = [];
  const api = {
    get: async (path) => { throw new Error(`REST를 부르면 안 된다: ${path}`); },
    graphql: async (query, variables) => {
      queries.push({ query, variables });
      return { repository: { p1: { reviews: { nodes: [node(11, 'APPROVED', 'amy'), node(12, 'COMMENTED', 'helper', 'Bot')] } }, p2: null } };
    },
  };
  const reviews = await Poller.reviewsFor(api, 'o/r', [1, 2], DEFAULT_CONFIG);
  assert.equal(queries.length, 1, 'PR이 여러 개여도 한 번만 묻는다');
  assert.deepEqual(queries[0].variables, { owner: 'o', name: 'r' });
  assert.match(queries[0].query, /p1: pullRequest\(number: 1\)/);
  assert.match(queries[0].query, /p2: pullRequest\(number: 2\)/);
  assert.deepEqual(reviews[1][0], {
    id: 11, state: 'APPROVED', body: '', submitted_at: '2026-11-09T05:50:00Z',
    html_url: 'https://github.com/o/r/pull/1#pullrequestreview-11', commit_id: 'c1', user: { login: 'amy', avatar_url: 'https://avatars/amy' },
  });
  assert.equal(reviews[1][1].user.login, 'helper[bot]', 'GraphQL의 봇 로그인에 REST처럼 [bot]을 붙인다');
  assert.equal(Object.hasOwn(reviews, 2), false, '읽지 못한 PR은 결과에서 뺀다(리뷰 없음으로 기억하지 않게)');
  assert.deepEqual(await Poller.reviewsFor(api, 'o/r', [], DEFAULT_CONFIG), {}, '바뀐 PR이 없으면 묻지 않는다');
});

test('리뷰: GraphQL이 실패하면 PR마다 REST로 읽고, 토큰 오류(401)는 그대로 올린다', async () => {
  const rest = [];
  const api = {
    get: async (path) => { rest.push(path); return [{ id: 1 }]; },
    graphql: async () => { throw new GitHubError('rateLimited', '', 200); },
  };
  const reviews = await Poller.reviewsFor(api, 'o/r', [3, 4], DEFAULT_CONFIG);
  assert.deepEqual(rest.sort(), ['repos/o/r/pulls/3/reviews?per_page=100', 'repos/o/r/pulls/4/reviews?per_page=100']);
  assert.deepEqual(reviews, { 3: [{ id: 1 }], 4: [{ id: 1 }] });

  const expired = { get: api.get, graphql: async () => { throw new GitHubError('unauthorized', '', 401); } };
  await assert.rejects(Poller.reviewsFor(expired, 'o/r', [3], DEFAULT_CONFIG), { kind: 'unauthorized' });
});

test('GraphQL 클라이언트: POST로 보내고, 한도 초과·오류·일부 오류를 가린다', async () => {
  const sent = [];
  const reply = (status, body) => async (url, options) => {
    sent.push({ url: String(url), options });
    return { status, headers: new Map(), text: async () => JSON.stringify(body) };
  };
  const ok = createGitHubAPI({ token: 'tok', fetch: reply(200, { data: { viewer: { login: 'me' } } }) });
  assert.deepEqual(await ok.graphql('query { viewer { login } }'), { viewer: { login: 'me' } });
  assert.equal(sent[0].url, 'https://api.github.com/graphql');
  assert.equal(sent[0].options.method, 'POST');
  assert.equal(sent[0].options.headers.Authorization, 'Bearer tok');
  assert.deepEqual(JSON.parse(sent[0].options.body), { query: 'query { viewer { login } }', variables: {} });

  const partial = createGitHubAPI({ token: 't', fetch: reply(200, { data: { repository: { p1: null } }, errors: [{ type: 'NOT_FOUND', message: 'x' }] }) });
  assert.deepEqual(await partial.graphql('q'), { repository: { p1: null } }, '일부만 못 읽었으면 읽은 것을 쓴다');
  await assert.rejects(createGitHubAPI({ token: 't', fetch: reply(200, { errors: [{ type: 'RATE_LIMITED', message: 'limit' }] }) }).graphql('q'),
    { kind: 'rateLimited' });
  await assert.rejects(createGitHubAPI({ token: 't', fetch: reply(200, { errors: [{ message: 'bad query' }] }) }).graphql('q'),
    { kind: 'http', message: 'bad query' });
  await assert.rejects(createGitHubAPI({ token: 't', fetch: reply(401, {}) }).graphql('q'), { kind: 'unauthorized' });
});

/** 실제 GitHub 클라이언트(응답 보관소 포함) + 저장소 하나를 흉내 내는 fetch. */
function cachedAPI(world) {
  const cache = createResponseCache();
  const fetch = async (url, options = {}) => {
    const u = new URL(url);
    const headers = new Map();
    if (options.method === 'POST') {
      world.graphql += 1;
      const pull = world.reviews ? { reviews: { nodes: world.reviews } } : null;
      const errors = world.reviews ? undefined : [{ message: 'Something went wrong while executing your query.' }];
      return { status: 200, headers, text: async () => JSON.stringify({ data: { repository: { p1: pull } }, errors }) };
    }
    world.sizes[u.pathname] = 0;
    const body = u.pathname.endsWith('/pulls') ? world.pulls : [];
    const text = JSON.stringify(body);
    headers.set('etag', `"${text.length}-${world.pulls[0].updated_at}"`);
    world.sizes[u.pathname] = text.length;
    return { status: 200, headers, text: async () => text };
  };
  return { cache, api: () => createGitHubAPI({ token: 't', fetch, cache }) };
}

test('리뷰: PR이 그대로면(updated_at이 같으면) 다음 확인에서 리뷰를 다시 묻지 않는다', async () => {
  const big = 'x'.repeat(20000);
  const world = {
    graphql: 0, sizes: {}, reviews: [node(11, 'APPROVED', 'amy')],
    pulls: [{ number: 1, title: 'PR', html_url: 'https://github.com/o/r/pull/1', body: big, base: { repo: { description: big } },
      created_at: '2026-11-09T05:00:00Z', updated_at: '2026-11-09T05:50:00Z', merged_at: null, closed_at: null, merge_commit_sha: null,
      user: { login: 'amy', avatar_url: 'a', bio: big }, head: { ref: 'b', sha: 'c1', repo: { full_name: 'o/r', description: big } } }],
  };
  const { cache, api } = cachedAPI(world);
  const since = '2026-11-09T05:40:00Z';
  const first = await Poller.snapshot(api(), 'o/r', since);
  const second = await Poller.snapshot(api(), 'o/r', since);
  assert.equal(world.graphql, 1, '같은 PR의 리뷰는 한 번만 읽는다');
  assert.deepEqual(second.reviewsByPR, first.reviewsByPR);
  assert.equal(second.reviewsByPR[1][0].user.login, 'amy');

  // 새 리뷰가 달리면 PR의 updated_at이 바뀌어 다시 읽는다.
  world.reviews = [...world.reviews, node(12, 'APPROVED', 'bob')];
  world.pulls[0] = { ...world.pulls[0], updated_at: '2026-11-09T05:55:00Z' };
  const third = await Poller.snapshot(api(), 'o/r', since);
  assert.equal(world.graphql, 2);
  assert.equal(third.reviewsByPR[1].length, 2);

  // PR 목록은 쓰는 값만 보관한다(본문·저장소 정보는 버린다).
  assert.ok(world.sizes['/repos/o/r/pulls'] > 60000);
  assert.ok(cache.size > 0);
  assert.deepEqual(Object.keys(third.pulls[0]).sort(),
    ['closed_at', 'created_at', 'draft', 'head', 'html_url', 'merge_commit_sha', 'merged_at', 'number', 'requested_reviewers',
      'requested_teams', 'state', 'title', 'updated_at', 'user']);
  assert.deepEqual(third.pulls[0].head, { ref: 'b', sha: 'c1', repo: { full_name: 'o/r' } });
});

test('리뷰: GraphQL이 PR 하나를 오류로 비워 보내면 기억하지 않고 다음 확인에서 다시 읽는다', async () => {
  const world = {
    graphql: 0, sizes: {}, reviews: [node(11, 'APPROVED', 'amy')],
    pulls: [{ number: 1, title: 'PR', html_url: 'https://github.com/o/r/pull/1', created_at: '2026-11-09T05:00:00Z',
      updated_at: '2026-11-09T05:50:00Z', merged_at: null, closed_at: null, merge_commit_sha: null, user: { login: 'amy' }, head: null }],
  };
  const { api } = cachedAPI(world);
  const since = '2026-11-09T05:40:00Z';
  const real = world.reviews;
  // 이번에는 이 PR 자리가 null(일부 오류)
  world.reviews = null;
  const first = await Poller.snapshot(api(), 'o/r', since);
  assert.deepEqual(first.reviewsByPR[1], []);
  world.reviews = real;
  const second = await Poller.snapshot(api(), 'o/r', since);
  assert.equal(world.graphql, 2, '비어 온 PR은 다시 묻는다');
  assert.equal(second.reviewsByPR[1][0].user.login, 'amy', '리뷰를 놓치지 않는다');
});
