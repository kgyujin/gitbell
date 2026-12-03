// 점검에서 찾은 문제들의 회귀 테스트: 저장 실패, 계정 바뀜, 잘못된 토큰.
// 실제 AppModel과 가짜 GitHub(fake-github.js)으로 확인한다.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { clockAt, fakeGitHub, makeModel } = require('./fake-github');

const unread = (model) => model.state.history.filter((event) => event.isUnread).map((event) => `${event.actor}#${event.number}`);

/** 저장 파일을 쓰지 못하는 상황(Windows에서 백신·OneDrive가 파일을 잡고 있음). */
function lockedStore() {
  const store = { locked: false, saved: null };
  store.saveState = (state) => {
    if (store.locked) throw Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' });
    store.saved = JSON.parse(JSON.stringify(state));
  };
  store.loadState = () => store.saved;
  return store;
}

test('저장이 실패해도 새 활동을 알리고, 오류로 보이지 않는다', async () => {
  const clock = clockAt('2026-11-26T09:00:00Z');
  const gh = fakeGitHub(clock);
  const store = lockedStore();
  const posted = [];
  const model = makeModel(gh, clock, null, { store, notifier: { post: (events) => posted.push(...events) } });
  await model.refresh();
  clock.advance(5);
  gh.comment(6, 'amy');
  store.locked = true;
  await model.refresh();
  assert.deepEqual(unread(model), ['amy#6']);
  assert.equal(posted.length, 1, '알림이 빠지지 않는다');
  assert.equal(model.problem, null, "'GitHub에 연결할 수 없음'이 아니다");
});

test('저장이 실패해도 확인 반복은 다음 확인을 잡는다', async (t) => {
  const clock = clockAt('2026-11-26T09:00:00Z');
  const gh = fakeGitHub(clock);
  const store = lockedStore();
  const model = makeModel(gh, clock, null, { store });
  t.after(() => model.stop());
  await model.refresh();
  // 지난 활동 불러오기 결과를 넣는 순간 저장이 실패하던 경우(예전에는 반복이 소리 없이 멈췄다).
  store.locked = true;
  model.pendingBackfill = { daily: {}, start: '2026-06-01T00:00:00Z', cutoff: '2026-11-26T09:00:00Z' };
  model.restartLoop();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.notEqual(model.timer, null, '다음 확인이 잡혀 있다');
});

test('앱이 꺼진 동안 다른 계정으로 바꾸면(gh auth switch) 다시 켤 때 알아채고 처음부터 채운다', async () => {
  const clock = clockAt('2026-11-26T09:00:00Z');
  const gh = fakeGitHub(clock);
  const store = lockedStore();
  const first = makeModel(gh, clock, null, { store });
  await first.refresh();
  clock.advance(5);
  gh.comment(6, 'bob');
  await first.refresh();
  assert.deepEqual(unread(first), ['bob#6']);

  // 꺼진 동안 bob 계정으로 바꾸고, bob이 댓글을 더 단다.
  gh.accounts = { t: 'me', bobs: 'bob' };
  gh.token = 'bobs';
  clock.advance(5);
  gh.comment(6, 'bob');
  const posted = [];
  const second = makeModel(gh, clock, null, { store, notifier: { post: (events) => posted.push(...events) } });
  await second.refresh();
  assert.equal(second.state.me, 'bob');
  assert.deepEqual(posted, [], '내(bob) 댓글을 남의 활동으로 알리지 않는다');
  assert.deepEqual(unread(second), [], '앞 계정의 안 읽은 기록이 섞이지 않는다');
});

test('같은 계정이면 다시 켜도 기록을 그대로 쓴다', async () => {
  const clock = clockAt('2026-11-26T09:00:00Z');
  const gh = fakeGitHub(clock);
  const store = lockedStore();
  const first = makeModel(gh, clock, null, { store });
  await first.refresh();
  clock.advance(5);
  gh.comment(6, 'amy');
  await first.refresh();
  const second = makeModel(gh, clock, null, { store });
  clock.advance(2);
  await second.refresh();
  assert.deepEqual(unread(second), ['amy#6']);
});

test('잘못된 토큰을 넣어도 기록과 안 읽은 표시를 지우지 않는다', async () => {
  const clock = clockAt('2026-11-26T09:00:00Z');
  const gh = fakeGitHub(clock);
  const model = makeModel(gh, clock);
  await model.refresh();
  clock.advance(5);
  gh.comment(6, 'amy');
  await model.refresh();

  await model.saveToken('typo');
  assert.equal(model.problem.type, 'unauthorized', '토큰이 틀렸다고 알린다');
  assert.deepEqual(unread(model), ['amy#6'], '기록은 그대로');

  // 맞는 토큰으로 돌아오면 이어서 쓴다.
  await model.saveToken('t');
  assert.equal(model.problem, null);
  assert.deepEqual(unread(model), ['amy#6']);
});

test('계정 확인(GET /user)이 실패하면 확인을 멈추고, 다음 확인에서 다시 계정을 확인한다', async () => {
  const clock = clockAt('2026-11-26T09:00:00Z');
  const gh = fakeGitHub(clock);
  const model = makeModel(gh, clock);
  await model.refresh();
  gh.accounts = { t: 'me', other: 'zed' };
  const get = gh.get;
  let failUser = true;
  gh.get = async (path, token) => {
    if (path === 'user' && failUser) throw new Error('fetch failed');
    return get(path, token);
  };
  await model.saveToken('other');
  assert.equal(model.problem.type, 'network');
  assert.equal(model.state.me, 'me', '아직 계정을 모르니 바꾸지 않는다');
  failUser = false;
  await model.refresh();
  assert.equal(model.state.me, 'zed', '다음 확인에서 계정을 확인해 바꾼다');
});

test('바뀐 것이 없는 확인은 상태 파일을 다시 쓰지 않는다(30분에 한 번만)', async () => {
  const clock = clockAt('2026-11-26T09:00:00Z');
  const gh = fakeGitHub(clock);
  const store = lockedStore();
  let writes = 0;
  const save = store.saveState;
  store.saveState = (state) => { writes += 1; save(state); };
  const model = makeModel(gh, clock, null, { store });
  await model.refresh();
  assert.equal(writes, 1, '첫 확인은 저장한다');
  for (let i = 0; i < 5; i += 1) { clock.advance(2); await model.refresh(); }
  assert.equal(writes, 1, '확인 시각만 바뀌면 쓰지 않는다');
  clock.advance(2);
  gh.comment(6, 'amy');
  await model.refresh();
  assert.equal(writes, 2, '새 활동이 들어오면 바로 쓴다');
  clock.advance(31);
  await model.refresh();
  assert.equal(writes, 3, '30분이 지나면 확인 시각도 저장한다');
  assert.equal(store.saved.lastChecked, clock.now());
});

test('확인 뒤 저장이 실패하면 저장한 것으로 치지 않고 다음 확인에서 다시 쓴다', async () => {
  const clock = clockAt('2026-11-26T09:00:00Z');
  const gh = fakeGitHub(clock);
  const store = lockedStore();
  const model = makeModel(gh, clock, null, { store });
  await model.refresh();
  clock.advance(2);
  gh.comment(6, 'amy');
  store.locked = true;
  await model.refresh();
  store.locked = false;
  clock.advance(2);
  await model.refresh();
  assert.deepEqual(store.saved.history.filter((event) => event.isUnread).map((event) => event.actor), ['amy'], '잠금이 풀린 뒤 바로 저장된다');
});

test('시계가 뒤로 돌아가도 확인 시각을 저장한다', async () => {
  const clock = clockAt('2026-11-26T09:00:00Z');
  const gh = fakeGitHub(clock);
  const store = lockedStore();
  const model = makeModel(gh, clock, null, { store });
  await model.refresh();
  clock.advance(-24 * 60);
  await model.refresh();
  assert.equal(store.saved.lastChecked, clock.now());
});

test('OS 네트워크(net::ERR_…) 오류도 알아듣기 쉬운 문구로 보인다', () => {
  const clock = clockAt('2026-11-26T09:00:00Z');
  const model = makeModel(fakeGitHub(clock), clock);
  for (const code of ['net::ERR_INTERNET_DISCONNECTED', 'net::ERR_NAME_NOT_RESOLVED', 'net::ERR_NETWORK_CHANGED',
    'net::ERR_CONNECTION_RESET', 'net::ERR_PROXY_CONNECTION_FAILED']) {
    assert.equal(model.networkDetail(new Error(code)), 'You appear to be offline.', code);
  }
  assert.equal(model.networkDetail(new Error('net::ERR_TIMED_OUT')), 'The request timed out.');
});

test('로그인할 때 열기는 화면을 그릴 때마다 OS에 묻지 않고, 설정을 열거나 바꿀 때 다시 묻는다', () => {
  const clock = clockAt('2026-11-26T09:00:00Z');
  const model = makeModel(fakeGitHub(clock), clock);
  let asked = 0;
  let on = false;
  model.deps.system.getLaunchAtLogin = () => { asked += 1; return on; };
  model.deps.system.setLaunchAtLogin = (value) => { on = value; };
  for (let i = 0; i < 5; i += 1) model.viewModel();
  assert.equal(asked, 1);
  model.setLaunchAtLogin(true);
  assert.equal(model.viewModel().settings.launchAtLogin, true);
  on = false; // 시스템 설정에서 끔
  model.setShowingSettings(true);
  assert.equal(model.viewModel().settings.launchAtLogin, false);
});
