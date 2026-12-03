// 알림 범위·방해 금지·요약·나중에 보기·조건어·저장한 보기.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Prefs = require('../../src/core/preferences');
const Query = require('../../src/core/activity-query');
const Snooze = require('../../src/core/snooze');
const WatchState = require('../../src/core/watch-state');
const { makeEvent } = require('../../src/core/models');
const { normalizeSettings, DEFAULT_SHORTCUT } = require('../../src/app-model');
const { clockAt, fakeGitHub, makeModel, withUnread } = require('./fake-github');

const event = (id, kind, fields = {}) => makeEvent({ id, repo: 'o/web', kind, time: '2026-11-26T09:00:00Z', actor: 'amy',
  title: `title ${id}`, url: 'https://github.com/o/web', isUnread: true, ...fields });
/** 이 컴퓨터 시간대의 2026-11-23(월) hh:mm. */
const local = (day, hh, mm = 0) => new Date(2026, 10, 23 + day, hh, mm).toISOString();

test('범위: 전체·관련·끄기와 저장소별 범위', () => {
  const prefs = Prefs.notificationPreferences({ level: 'related', repoLevels: { 'o/loud': 'off', 'o/key': 'all' } });
  const push = event('1', 'push');
  const onMine = event('2', 'comment', { number: 1, prAuthor: 'me' });
  assert.equal(Prefs.allows(prefs, push, 'me'), false, '관련 없는 push');
  assert.equal(Prefs.allows(prefs, onMine, 'me'), true, '내 PR 댓글');
  assert.equal(Prefs.allows(prefs, { ...push, repo: 'o/key' }, 'me'), true, '중요한 저장소는 모두');
  assert.equal(Prefs.allows(prefs, { ...onMine, repo: 'o/loud' }, 'me'), false, '시끄러운 저장소는 끔');
  assert.equal(Prefs.allows(prefs, event('3', 'comment', { mentionsMe: true }), 'me'), true, '멘션');
});

test('방해 금지: 잠시 끄기와 알림 받을 시간(밤을 넘기는 시간 포함)', () => {
  const base = Prefs.notificationPreferences();
  assert.equal(Prefs.quietReason(base, local(0, 3)), null, '기본은 언제나 알린다');
  assert.equal(Prefs.quietReason({ ...base, pausedUntil: local(0, 10) }, local(0, 9)), 'paused');
  assert.equal(Prefs.quietReason({ ...base, pausedUntil: local(0, 10) }, local(0, 10)), null, '때가 지나면 다시 알린다');
  const work = Prefs.notificationPreferences({ quietHours: { enabled: true } });
  assert.deepEqual([work.quietHours.days, work.quietHours.start, work.quietHours.end], [[1, 2, 3, 4, 5], '09:00', '19:00']);
  assert.equal(Prefs.quietReason(work, local(0, 9)), null, '월 09:00');
  assert.equal(Prefs.quietReason(work, local(0, 19)), 'hours', '월 19:00은 끝');
  assert.equal(Prefs.quietReason(work, local(-1, 12)), 'hours', '일요일');
  const night = Prefs.notificationPreferences({ quietHours: { enabled: true, days: [1], start: '22:00', end: '02:00' } });
  assert.equal(Prefs.quietReason(night, local(0, 23)), null, '월 23시');
  assert.equal(Prefs.quietReason(night, local(1, 1)), null, '화 01시는 월요일 밤');
  assert.equal(Prefs.quietReason(night, local(1, 23)), 'hours', '화 23시');
  const request = event('r', 'reviewRequested');
  assert.equal(Prefs.bypassesQuiet(work, 'hours', request), true, '받을 시간 밖이어도 리뷰 요청은 알린다');
  assert.equal(Prefs.bypassesQuiet(work, 'paused', request), false, '잠시 끄기는 모두 쉰다');
  assert.equal(Prefs.notificationPreferences({ quietHours: { start: '25:00', days: [9, 1, 1] } }).quietHours.start, '09:00');
  assert.deepEqual(Prefs.notificationPreferences({ quietHours: { days: [9, 1, 1] } }).quietHours.days, [1]);
});

test('하루 요약: 정한 시각이 지나면 하루 한 번, 처음에는 기준만 잡는다', () => {
  const prefs = Prefs.notificationPreferences();
  assert.deepEqual(Prefs.digestDue(prefs, null, local(0, 10)), { due: false, mark: local(0, 10) });
  assert.deepEqual(Prefs.digestDue(prefs, local(0, 10), local(0, 11)), { due: false, mark: null }, '오늘 이미 지남');
  assert.deepEqual(Prefs.digestDue(prefs, local(0, 10), local(1, 8)), { due: false, mark: null }, '내일 9시 전');
  assert.deepEqual(Prefs.digestDue(prefs, local(0, 10), local(1, 9, 1)), { due: true, mark: local(1, 9, 1) });
  assert.deepEqual(Prefs.digestDue({ ...prefs, digest: { enabled: false, time: '09:00' } }, local(0, 10), local(1, 9, 1)),
    { due: false, mark: null });
});

test('조건어: repo·author·type·is와 빼기(-)', () => {
  const list = [
    event('1', 'reviewRequested', { repo: 'o/web' }),
    event('2', 'comment', { repo: 'o/api', actor: 'mina', mentionsMe: true }),
    event('3', 'push', { repo: 'o/web', actor: 'ci[bot]', isUnread: false }),
    event('4', 'prMerged', { repo: 'o/api', actor: 'mina', prAuthor: 'me' }),
  ];
  const find = (search) => Query.filter(Query.createQuery({ search, me: 'me' }), list).map((e) => e.id);
  assert.deepEqual(find('repo:web'), ['1', '3']);
  assert.deepEqual(find('author:@Mina'), ['2', '4']);
  assert.deepEqual(find('type:review'), ['1']);
  assert.deepEqual(find('type:pr -type:merge'), []);
  assert.deepEqual(find('is:unread -is:bot repo:web'), ['1']);
  assert.deepEqual(find('is:mention'), ['2']);
  assert.deepEqual(find('is:mine'), ['4']);
  assert.deepEqual(find('is:nope'), [], '모르는 조건어는 낱말로 찾는다');
  assert.deepEqual(find('-mina'), ['1', '3'], '낱말도 뺄 수 있다');
  assert.deepEqual(Query.summarize(list), [{ type: 'request', count: 1 }, { type: 'comment', count: 1 },
    { type: 'merge', count: 1 }, { type: 'commit', count: 1 }]);
});

test('나중에: 정한 때나 같은 PR의 새 활동에 돌아오고, 기록에서 빠지면 잊는다', () => {
  const state = WatchState.createState();
  state.history = [event('a', 'comment', { number: 5 }), event('b', 'push'), event('c', 'comment', { number: 6 })];
  const now = local(0, 10);
  assert.equal(Snooze.snooze(state, 'b', 'activity', now), false, '스레드가 없는 항목은 새 활동을 기다릴 수 없다');
  assert.equal(Snooze.snooze(state, 'a', 'activity', now), true);
  assert.equal(Snooze.snooze(state, 'b', 'hour', now), true);
  assert.equal(Snooze.snooze(state, 'c', 'tomorrow', now), true);
  assert.equal(state.snoozed.c.until, local(1, 9));
  assert.equal(Snooze.snoozeUntil('evening', local(0, 19)), local(1, 18), '오후 6시가 지났으면 내일');
  state.history.forEach((e) => { e.isUnread = false; });
  let woke = Snooze.wake(state, [], local(0, 10, 30));
  assert.deepEqual([woke.byTime, woke.byActivity], [[], []]);
  woke = Snooze.wake(state, [event('n', 'comment', { number: 5 })], local(0, 11));
  assert.deepEqual([woke.byTime.map((e) => e.id), woke.byActivity.map((e) => e.id)], [['b'], ['a']]);
  assert.equal(state.history[0].isUnread && state.history[1].isUnread, true, '돌아온 항목은 안 읽음');
  state.history = state.history.filter((e) => e.id !== 'c');
  Snooze.wake(state, [], local(0, 12));
  assert.deepEqual(state.snoozed, {}, '기록에서 빠진 항목은 잊는다');
});

test('앱: 미룬 항목은 목록·숫자에서 빠졌다가 때가 되면 돌아와 알린다', async () => {
  const posted = [];
  const { clock, gh, model } = await withUnread([[6, 'amy']]);
  model.deps.notifier.post = (events) => posted.push(...events.map((e) => e.id));
  const [item] = model.visibleHistory();
  model.snooze(item.id, 'hour');
  assert.equal(model.unreadCount, 0);
  assert.equal(model.viewModel().snoozed.length, 1);
  clock.advance(61);
  await model.refresh();
  assert.deepEqual(posted, [item.id]);
  assert.equal(model.unreadCount, 1);
  assert.equal(gh.patches.length, 0, '미뤄도 GitHub 알림은 그대로 둔다');
});

test('앱: 쉬는 동안의 소식은 다시 켤 때 요약 하나로, 리뷰 요청은 받을 시간 밖에도 바로', async () => {
  const clock = clockAt('2026-11-26T09:00:00Z');
  const gh = fakeGitHub(clock);
  for (const item of gh.pulls) item.state = 'open';
  const posted = [];
  const summaries = [];
  const model = makeModel(gh, clock, null, { notifier: {
    post: (events) => posted.push(...events.map((e) => e.kind)), postSummary: (summary) => summaries.push(summary) } });
  await model.refresh();
  // 받을 요일을 하나도 고르지 않으면 언제나 '받을 시간 밖'이다(시간대와 상관없이 시험한다).
  model.setNotificationPrefs({ quietHours: { ...model.settings.notificationPrefs.quietHours, enabled: true, days: [] } });
  clock.advance(5);
  gh.comment(5, 'amy');
  gh.comment(6, 'bob');
  Object.assign(gh.pulls[1], { requested_reviewers: ['me'], updated_at: clock.now() });
  await model.refresh();
  assert.deepEqual(posted, ['reviewRequested']);
  assert.equal(model.state.missedWhileQuiet.length, 2);
  model.markRead(model.state.history.find((e) => e.kind === 'comment' && e.number === 6).id);
  model.setNotificationPrefs({ quietHours: { ...model.settings.notificationPrefs.quietHours, enabled: false } });
  clock.advance(5);
  await model.refresh();
  assert.deepEqual(summaries, [{ title: '1 update while notifications were off', body: 'Comments 1' }], '그사이 읽은 것은 뺀다');
  assert.deepEqual(model.state.missedWhileQuiet, []);

  model.pauseNotifications('hour');
  assert.equal(model.trayState().paused, true);
  clock.advance(1);
  gh.comment(5, 'amy');
  await model.refresh();
  assert.deepEqual(posted, ['reviewRequested'], '잠시 끄면 리뷰 요청도 쉰다');
  model.pauseNotifications(null);
  assert.equal(summaries.length, 2, '다시 켜면 바로 요약한다');
});

test('앱: 하루 요약은 정한 시각 뒤 첫 확인에 한 번', async () => {
  const clock = clockAt('2026-11-26T09:00:00Z');
  const gh = fakeGitHub(clock);
  const summaries = [];
  const model = makeModel(gh, clock, null, { notifier: { postSummary: (summary) => summaries.push(summary) } });
  const at = new Date(Date.parse(clock.now()) + 30 * 60000);
  const hhmm = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
  model.setNotificationPrefs({ digest: { enabled: true, time: hhmm } });
  await model.refresh();
  gh.comment(6, 'amy');
  clock.advance(10);
  await model.refresh();
  assert.equal(summaries.length, 0, '아직 시각 전');
  clock.advance(25);
  await model.refresh();
  clock.advance(5);
  await model.refresh();
  assert.deepEqual(summaries, [{ title: '1 unread update', body: 'Comments 1' }]);
});

test('앱: 보기 저장·열기·지우기, 트레이 숫자 고르기, 설정 정리', async () => {
  const { model } = await withUnread([[6, 'amy'], [5, 'amy']]);
  model.setQuery({ unreadOnly: true, search: 'repo:o/r' });
  model.saveView('  내 저장소  ');
  model.resetFilters();
  const [view] = model.viewModel().savedViews;
  assert.deepEqual([view.name, view.unreadCount, view.active], ['내 저장소', 2, false]);
  model.applyView(view.id);
  assert.equal(model.viewModel().savedViews[0].active, true);
  assert.equal(model.search, 'repo:o/r');
  model.applyView(view.id);
  assert.equal(model.search, '', '다시 누르면 끈다');
  model.deleteView(view.id);
  assert.deepEqual(model.viewModel().savedViews, []);

  assert.equal(model.trayState().unread, 2);
  model.setOptions({ badgeCount: 'needsMe', density: 'compact', bogus: 1 });
  assert.equal(model.trayState().unread, 1, '내 PR(#5)의 댓글만');
  assert.equal(model.viewModel().settings.density, 'compact');
  const saved = normalizeSettings({ density: 'tiny', globalShortcut: 'rm -rf', savedViews: [{ id: 'x', name: '' }, 3] });
  assert.deepEqual([saved.density, saved.globalShortcut, saved.savedViews], ['comfortable', DEFAULT_SHORTCUT, []]);
  assert.equal(normalizeSettings({ globalShortcut: '' }).globalShortcut, '', '끌 수 있다');
});

test('앱: 패널을 닫은 뒤 쌓인 소식을 요약해 보인다', async () => {
  const { clock, gh, model } = await withUnread([]);
  model.panelHidden();
  clock.advance(5);
  gh.comment(6, 'amy');
  await model.refresh();
  model.panelShown();
  const view = model.viewModel();
  assert.deepEqual(view.sinceLastSeen.buckets.map((b) => [b.type, b.count]), [['comment', 1]]);
  assert.equal(view.lastSeenAt, model.state.lastSeenAt);
});
