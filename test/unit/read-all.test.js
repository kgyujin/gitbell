// '모두 읽음'이 제대로 처리되지 않던 문제들의 회귀 테스트.
// 실제 AppModel과, 알림 스레드의 읽음 상태(unread·last_read_at)를 가진 가짜 GitHub으로 확인한다.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { withUnread } = require('./fake-github');

/** '되돌리기'를 누를 수 있는 시간(undoMs)이 지나 GitHub 알림에 반영할 때까지 기다린다. */
async function afterUndo(model) {
  await new Promise((resolve) => setTimeout(resolve, 80));
  await model.pendingSync;
}

const unread = (model) => model.state.history.filter((event) => event.isUnread).map((event) => `${event.actor}#${event.number}`);

test('모두 읽음: 필터·검색과 상관없이 모두 읽음이 되고, 트레이 숫자도 0이 된다', async () => {
  const { model } = await withUnread([[5, 'amy'], [6, 'bob']]);
  model.setQuery({ category: 'commits', search: 'nothing' });
  assert.equal(model.viewModel().visibleUnreadCount, 0, '필터 때문에 화면에는 안 읽은 것이 없지만');
  assert.equal(model.viewModel().unreadCount, 2, '머리말·트레이 숫자는 2');
  model.markRead();
  assert.deepEqual(unread(model), []);
  assert.equal(model.trayState().unread, 0);
});

test("모두 읽음: '봇 활동 숨기기'를 켜도 숨긴 봇 댓글까지 읽고, GitHub 알림도 읽음으로 바꾼다", async () => {
  const { gh, model } = await withUnread([[5, 'amy'], [5, 'ci[bot]']], { display: { hidesBots: true } });
  model.markRead();
  await afterUndo(model);
  assert.deepEqual(unread(model), [], '숨긴 봇 댓글도 읽음');
  assert.equal(gh.threads[5].unread, false, 'GitHub 알림도 읽음(전에는 숨긴 봇 댓글 때문에 바꾸지 않았다)');
});

test("묶음 '읽음 표시': 숨긴 봇 댓글이 남아 있어도 보이는 것을 다 읽었으면 GitHub 알림을 읽음으로 바꾼다", async () => {
  // 남의 PR(#6)에서 시험한다. 내 PR의 댓글은 맨 위 '나를 기다리는 일'에 따로 보인다.
  const { gh, model } = await withUnread([[6, 'bob'], [6, 'ci[bot]']], { display: { hidesBots: true } });
  const section = model.viewModel().sections[0];
  model.markSectionRead(section.id);
  await afterUndo(model);
  assert.deepEqual(gh.patches, ['9006']);
  assert.deepEqual(unread(model), [], 'GitHub에서 읽은 스레드의 숨긴 봇 댓글도 읽음으로 맞춘다');
});

test('모두 읽음: 확인(새로고침)이 도는 동안 눌러도 GitHub 동기화 기록이 확인 결과에 덮이지 않는다', async () => {
  const { clock, gh, model } = await withUnread([[5, 'amy'], [6, 'bob']]);
  let release;
  gh.gate = new Promise((resolve) => { release = resolve; });
  clock.advance(2);
  const running = model.refresh();
  await new Promise((resolve) => setImmediate(resolve));
  model.markRead();
  await afterUndo(model);
  gh.gate = null;
  release();
  await running;
  assert.deepEqual(unread(model), []);
  assert.equal(gh.threads[5].unread, false);
  assert.equal(model.state.threads['o/r#5'].syncedAt != null, true, '동기화 기록이 남는다');
  assert.equal(model.state.threads['o/r#5'].unread, false);
});

test('되돌리기: GitHub 서버 시계가 조금 빨라도, 다음 확인이 되돌린 항목을 다시 읽음으로 바꾸지 않는다', async () => {
  const { clock, gh, model } = await withUnread([[5, 'amy']]);
  gh.skewMs = 3000;
  model.markRead();
  model.finishUndo();
  await model.pendingSync;
  model.markUnread(model.state.history[0].id);
  assert.equal(model.unreadCount, 1);
  clock.advance(2);
  await model.refresh();
  assert.equal(model.unreadCount, 1, '되돌린 항목은 안 읽음 그대로');

  // 정말로 GitHub에서 다시 읽으면(한참 뒤) 그때는 반영한다.
  clock.advance(10);
  gh.threads[5].last_read_at = clock.now();
  clock.advance(2);
  await model.refresh();
  assert.equal(model.unreadCount, 0);
});

test('되돌리기: 되돌리면 GitHub 알림은 건드리지 않는다(GitHub에는 안 읽음으로 되돌리는 기능이 없다)', async () => {
  const { gh, model } = await withUnread([[5, 'amy'], [6, 'bob']]);
  model.markRead();
  assert.deepEqual(gh.patches, [], '되돌리기를 누를 수 있는 동안에는 GitHub에 보내지 않는다');
  model.undoMarkRead();
  await afterUndo(model);
  assert.deepEqual(gh.patches, [], '되돌렸으니 GitHub 알림은 안 읽음 그대로');
  assert.equal(gh.threads[5].unread, true);
  assert.equal(model.unreadCount, 2);
});

test('되돌리기 시간이 지나면 GitHub 알림을 읽음으로 바꾼다', async () => {
  const { gh, model } = await withUnread([[5, 'amy'], [6, 'bob']]);
  model.markRead();
  await afterUndo(model);
  assert.deepEqual(gh.patches.sort(), ['9005', '9006']);
  assert.equal(model.viewModel().readUndo, null);
});

test('되돌리기: 다른 묶음을 또 읽으면 앞의 것은 바로 GitHub에 반영한다', async () => {
  const { gh, model } = await withUnread([[5, 'amy'], [6, 'bob']]);
  const byPull = (number) => model.state.history.filter((event) => event.number === number);
  model.markEventsRead(byPull(5));
  assert.deepEqual(gh.patches, []);
  model.markEventsRead(byPull(6));
  await model.pendingSync;
  assert.equal(gh.patches.length, 1, '앞 묶음은 이제 되돌릴 수 없으니 반영한다');
  await afterUndo(model);
  assert.equal(gh.patches.length, 2);
});

test('되돌리기 시간 안에 앱을 끄면(flushReads) 기다리던 읽음 표시를 바로 GitHub에 보낸다', async () => {
  const { gh, model } = await withUnread([[5, 'amy'], [6, 'bob']]);
  model.markRead();
  assert.deepEqual(gh.patches, []);
  await model.flushReads();
  assert.deepEqual(gh.patches.sort(), ['9005', '9006']);
  assert.equal(model.viewModel().readUndo, null, '되돌리기는 더 보이지 않는다');
});
