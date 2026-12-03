// '나를 기다리는 일': 리뷰 요청·멘션·내 PR 소식을 이미 읽는 자료만으로 가린다(API를 더 부르지 않는다).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Attention = require('../../src/core/attention');
const EventBuilder = require('../../src/core/event-builder');
const WatchState = require('../../src/core/watch-state');
const { clockAt, fakeGitHub, makeModel } = require('./fake-github');

const pull = (number, fields = {}) => ({
  number, title: `PR ${number}`, html_url: `https://github.com/o/r/pull/${number}`, state: 'open', draft: false,
  user: { login: 'amy' }, updated_at: '2026-11-20T00:00:00Z', merged_at: null, closed_at: null,
  requested_reviewers: [], requested_teams: [], ...fields,
});

test('멘션: @로그인만 알아보고, 이메일·더 긴 이름·경로는 아니다', () => {
  assert.equal(EventBuilder.mentions('please check @Me', 'me'), true, '대소문자를 가리지 않는다');
  assert.equal(EventBuilder.mentions('(@me)', 'me'), true);
  for (const body of ['@meow', 'a@me.com', 'org/@me', '@me-team', '']) assert.equal(EventBuilder.mentions(body, 'me'), false, body);
  const events = EventBuilder.build({ issueComments: [
    { id: 1, issue_url: 'https://api.github.com/repos/o/r/issues/3', html_url: 'https://github.com/o/r/pull/3#c1', user: { login: 'amy' },
      body: 'first line\n\ncc @me', created_at: '2026-11-20T00:00:00Z' },
  ] }, 'o/r', '2026-11-19T00:00:00Z', 'me');
  assert.equal(events[0].mentionsMe, true, '첫 줄이 아니어도 본문 어디서든 찾는다');
});

test('리뷰 요청: 내게 직접 온 것과 알림함이 리뷰 요청이라 한 팀 요청만, 열린 PR에서', () => {
  const threadKeys = Attention.requestedThreadKeys([
    { reason: 'review_requested', repository: { full_name: 'o/r' }, subject: { type: 'PullRequest', url: 'https://api.github.com/repos/o/r/pulls/2' } },
    { reason: 'mention', repository: { full_name: 'o/r' }, subject: { type: 'PullRequest', url: 'https://api.github.com/repos/o/r/pulls/3' } },
  ], WatchState.notificationKey);
  const requests = Attention.reviewRequestsFrom([
    pull(1, { requested_reviewers: ['Me'] }),
    pull(2, { requested_teams: ['core'] }),
    pull(3, { requested_teams: ['core'] }),
    pull(4, { requested_reviewers: [{ login: 'me' }], draft: true }),
    pull(5, { requested_reviewers: ['me'], state: 'closed', closed_at: '2026-11-20T00:00:00Z' }),
    pull(6, { requested_reviewers: ['me'], user: { login: 'me' } }),
    pull(7, { requested_reviewers: [{ login: 'me' }] }),
  ], 'o/r', 'me', threadKeys);
  assert.deepEqual(requests.map((r) => r.number), [1, 2, 7]);
  assert.deepEqual(requests[0], { number: 1, title: 'PR 1', url: 'https://github.com/o/r/pull/1', author: 'amy', avatar: null, updatedAt: '2026-11-20T00:00:00Z' });
});

test('리뷰 요청 기억: 새 요청은 활동으로, 사라진 요청은 끝난 것으로, 목록 밖 요청은 30일 남긴다', () => {
  const now = '2026-11-21T00:00:00Z';
  const request = (number, updatedAt = '2026-11-20T00:00:00Z') => ({ number, title: `PR ${number}`, url: 'u', author: 'amy', avatar: null, updatedAt });
  const previous = { 'o/r': [request(1), request(2), request(3, '2026-10-01T00:00:00Z'), request(4)] };
  const result = Attention.mergeReviewRequests(previous, {
    'o/r': { pulls: [pull(1), pull(2), pull(9)], requests: [request(1), request(9)] },
  }, now);
  assert.deepEqual(result.requests['o/r'].map((r) => r.number), [1, 9, 4], '#4는 목록에 없어 남기고, #3은 30일이 지나 잊는다');
  assert.deepEqual(result.events.map((e) => [e.kind, e.number, e.prAuthor]), [['reviewRequested', 9, 'amy']]);
  assert.deepEqual(result.resolved.sort(), ['o/r#2', 'o/r#3']);
  assert.equal(Attention.mergeReviewRequests({}, { 'o/r': { pulls: [], requests: [] } }, now).requests['o/r'], undefined);
});

test('나와 관련된 활동: 리뷰 요청·멘션·내 PR의 리뷰와 댓글. 내가 한 것과 남의 PR 소식은 아니다', () => {
  const event = (fields) => ({ repo: 'o/r', actor: 'amy', kind: 'comment', number: 1, prAuthor: 'amy', mentionsMe: false, ...fields });
  assert.equal(Attention.isAboutMe(event({ kind: 'reviewRequested' }), 'me'), true);
  assert.equal(Attention.isAboutMe(event({ mentionsMe: true }), 'me'), true);
  assert.equal(Attention.isAboutMe(event({ prAuthor: 'me' }), 'me'), true);
  assert.equal(Attention.isAboutMe(event({ prAuthor: 'me', kind: 'push' }), 'me'), false, 'push는 할 일이 아니다');
  assert.equal(Attention.isRelated(event({ prAuthor: 'me', kind: 'push' }), 'me'), true, '관련된 알림에는 넣는다');
  assert.equal(Attention.isAboutMe(event({ actor: 'me', mentionsMe: true }), 'me'), false);
  assert.equal(Attention.isAboutMe(event({}), 'me'), false);
});

test('앱: 리뷰 요청이 오면 알리고, 읽어도 맨 위에 남다가, 리뷰하면 빠진다', async () => {
  const clock = clockAt('2026-11-26T09:00:00Z');
  const gh = fakeGitHub(clock);
  for (const item of gh.pulls) item.state = 'open';
  const posted = [];
  const model = makeModel(gh, clock, null, { notifier: { post: (events) => posted.push(...events) } });
  await model.refresh();
  clock.advance(5);
  const six = gh.pulls.find((item) => item.number === 6);
  Object.assign(six, { requested_reviewers: [{ login: 'me' }], updated_at: clock.now() });
  await model.refresh();
  const waiting = () => Attention.waitingOnMe(model.state.history, model.state).map((e) => `${e.kind}#${e.number}`);
  assert.deepEqual(posted.map((e) => e.kind), ['reviewRequested']);
  assert.deepEqual(waiting(), ['reviewRequested#6']);
  model.markRead(posted[0].id);
  assert.deepEqual(waiting(), ['reviewRequested#6'], '읽어도 리뷰할 때까지 남는다');

  clock.advance(5);
  gh.comment(5, 'amy', 'LGTM, one nit @me');
  six.requested_reviewers = [];
  six.updated_at = clock.now();
  await model.refresh();
  assert.deepEqual(waiting(), ['comment#5'], '리뷰 요청이 끝나면 빠지고, 내 PR 댓글이 들어온다');
  assert.equal(model.state.history.find((e) => e.kind === 'comment').mentionsMe, true);
  assert.equal(model.state.daily && Object.values(model.state.daily).flatMap(Object.values).reduce((sum, c) => sum + c[1], 0), 1,
    '리뷰 요청은 활동 통계에 세지 않는다');
});
