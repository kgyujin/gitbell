// '나중에 보기': 항목을 목록·안 읽은 수에서 잠시 빼 두었다가, 정한 때나 같은 PR·이슈에 새 활동이 생기면 다시 안 읽음으로 돌린다.
'use strict';

const { time } = require('./models');
const { threadKey } = require('./watch-state');

/** 고를 수 있는 때: 1시간 뒤, 오늘 오후 6시(지났으면 내일), 내일 오전 9시, 새 활동이 생기면. */
const SNOOZE_CHOICES = ['hour', 'evening', 'tomorrow', 'activity'];

/** 고른 때를 시각(ISO)으로 바꾼다. 'activity'는 시각이 없다(null). 이 컴퓨터의 시간대를 따른다. */
function snoozeUntil(choice, now) {
  const date = new Date(now);
  const at = (dayOffset, hour) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + dayOffset, hour).toISOString();
  switch (choice) {
    case 'hour': return new Date(time(now) + 3600 * 1000).toISOString();
    case 'evening': return at(date.getHours() >= 18 ? 1 : 0, 18);
    case 'tomorrow': return at(1, 9);
    default: return null;
  }
}

/** @returns {boolean} 미뤘는지. 'activity'는 PR·이슈 항목만 된다(새 활동을 맞댈 스레드가 있어야 한다). */
function snooze(state, id, choice, now) {
  const event = state.history.find((candidate) => candidate.id === id);
  if (!event || !SNOOZE_CHOICES.includes(choice) || (choice === 'activity' && !threadKey(event))) return false;
  state.snoozed[id] = { until: snoozeUntil(choice, now) };
  return true;
}

function unsnooze(state, id) {
  delete state.snoozed[id];
}

/**
 * 때가 된 항목을 깨운다(안 읽음으로 돌린다). 기록에서 빠진 항목은 잊는다.
 * @param {object[]} newEvents  이번 확인에서 새로 생긴 활동. 같은 PR·이슈의 새 활동이 있으면 깨운다.
 * @returns {{byTime: object[], byActivity: object[]}} byTime은 따로 알리고, byActivity는 새 활동 알림으로 충분하다.
 */
function wake(state, newEvents, now) {
  const fresh = new Set(newEvents.map(threadKey).filter(Boolean));
  const result = { byTime: [], byActivity: [] };
  for (const [id, entry] of Object.entries(state.snoozed)) {
    const event = state.history.find((candidate) => candidate.id === id);
    if (!event) { delete state.snoozed[id]; continue; }
    const due = entry.until != null && time(entry.until) <= time(now);
    const active = !due && fresh.has(threadKey(event)) && !newEvents.some((candidate) => candidate.id === id);
    if (!due && !active) continue;
    event.isUnread = true;
    delete state.snoozed[id];
    (due ? result.byTime : result.byActivity).push(event);
  }
  return result;
}

module.exports = { SNOOZE_CHOICES, snoozeUntil, snooze, unsnooze, wake };
