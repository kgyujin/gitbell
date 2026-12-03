// 알림과 목록 표시에 관한 사용자 설정, 그 설정으로 항목을 거르는 순수 함수.
//
// - 알림: 받을 범위(모든 활동·나와 관련된 것만·끄기)와 저장소별 범위, 소리, 종류 묶음별 켜기·끄기
// - 방해 금지: 잠시 끄기(정한 때까지), 알림 받을 시간(요일·시각). 그동안 온 소식은 끝날 때 요약 하나로 알린다
// - 하루 요약: 정한 시각에 안 읽은 소식을 요약 알림 하나로 알린다
// - 숨긴 저장소: 목록·안 읽은 수·알림에서 모두 뺀다(기록은 남겨 다시 보이게 할 수 있다)
// - 봇 활동 숨기기: 이름이 '[bot]'으로 끝나는 계정의 활동을 목록·알림에서 뺀다
'use strict';

const { EventKind, NotificationGroup, notificationGroupOf } = require('./models');
const { isBot } = require('./event-builder');
const Attention = require('./attention');

const ALL_GROUPS = Object.values(NotificationGroup);
/** 알림 받을 범위. related: 리뷰 요청·멘션·내 PR 소식만. */
const LEVELS = ['all', 'related', 'off'];
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

const isObject = (value) => value != null && typeof value === 'object' && !Array.isArray(value);
const validTime = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value));

/** 저장된 값을 읽되, 없거나 모양이 다른 값은 기본값으로 채운다. 예전 설정(isEnabled·onlyMyPullRequests)은 범위로 옮긴다. */
function notificationPreferences(saved = {}) {
  const value = isObject(saved) ? saved : {};
  const bool = (source, key, fallback) => (typeof source[key] === 'boolean' ? source[key] : fallback);
  const clock = (source, key, fallback) => (CLOCK.test(source[key]) ? source[key] : fallback);
  const legacyLevel = value.isEnabled === false ? 'off' : value.onlyMyPullRequests === true ? 'related' : 'all';
  const quiet = isObject(value.quietHours) ? value.quietHours : {};
  const digest = isObject(value.digest) ? value.digest : {};
  const days = Array.isArray(quiet.days) ? [...new Set(quiet.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : null;
  return {
    level: LEVELS.includes(value.level) ? value.level : legacyLevel,
    playsSound: bool(value, 'playsSound', true),
    groups: Array.isArray(value.groups) ? ALL_GROUPS.filter((g) => value.groups.includes(g)) : [...ALL_GROUPS],
    /** 저장소별 범위 { 'owner/repo': 'all'|'related'|'off' }. 없으면 전체 범위를 따른다. */
    repoLevels: Object.fromEntries(Object.entries(isObject(value.repoLevels) ? value.repoLevels : {})
      .filter(([repo, level]) => repo.includes('/') && LEVELS.includes(level)).sort()),
    /** 이때까지 알림을 잠시 끈다(ISO). */
    pausedUntil: validTime(value.pausedUntil) ? value.pausedUntil : null,
    /** 알림 받을 시간. 고른 요일(0=일요일)의 start~end에만 알린다. end가 start보다 이르면 밤을 넘긴다. */
    quietHours: {
      enabled: bool(quiet, 'enabled', false),
      days: days || [1, 2, 3, 4, 5],
      start: clock(quiet, 'start', '09:00'),
      end: clock(quiet, 'end', '19:00'),
      /** 받을 시간이 아니어도 리뷰 요청은 바로 알린다. */
      allowReviewRequests: bool(quiet, 'allowReviewRequests', true),
    },
    /** 하루 한 번, 정한 시각에 안 읽은 소식을 요약해 알린다. */
    digest: { enabled: bool(digest, 'enabled', true), time: clock(digest, 'time', '09:00') },
  };
}

/** 이 저장소에 쓸 범위. 전체를 끄면 저장소 설정과 상관없이 모두 끈다. */
function levelFor(prefs, repo) {
  if (prefs.level === 'off') return 'off';
  return prefs.repoLevels[repo] || prefs.level;
}

const minutesOf = (clock) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));

/** 지금이 알림 받을 시간 안인지(이 컴퓨터의 시간대). */
function inReceivingHours(quietHours, now) {
  const date = new Date(now);
  const minutes = date.getHours() * 60 + date.getMinutes();
  const start = minutesOf(quietHours.start);
  const end = minutesOf(quietHours.end);
  if (start === end) return quietHours.days.includes(date.getDay());
  if (start < end) return quietHours.days.includes(date.getDay()) && minutes >= start && minutes < end;
  // 밤을 넘기는 시간(예: 22:00~02:00): 자정 뒤는 전날 요일로 본다.
  if (minutes >= start) return quietHours.days.includes(date.getDay());
  return minutes < end && quietHours.days.includes((date.getDay() + 6) % 7);
}

/**
 * 지금 알림을 쉬는지와 그 까닭. 'paused': 잠시 끄기, 'hours': 알림 받을 시간 밖. 쉬지 않으면 null.
 */
function quietReason(prefs, now) {
  if (prefs.pausedUntil && Date.parse(prefs.pausedUntil) > Date.parse(now)) return 'paused';
  if (prefs.quietHours.enabled && !inReceivingHours(prefs.quietHours, now)) return 'hours';
  return null;
}

/** 쉬는 동안에도 바로 알릴 항목: 받을 시간 밖이어도 리뷰 요청은 알리게 했을 때. 잠시 끄기는 모두 쉰다. */
function bypassesQuiet(prefs, reason, event) {
  return reason === 'hours' && prefs.quietHours.allowReviewRequests && event.kind === EventKind.reviewRequested;
}

/**
 * 하루 요약을 보낼 때인지. 오늘 요약 시각이 지났고 그 뒤로 보내지 않았으면 그 시각을 돌려준다.
 * 처음(digestAt 없음)에는 보내지 않고 기준만 잡는다(앱을 처음 켜자마자 요약이 뜨지 않게).
 * @returns {{due: boolean, mark: string|null}} mark: digestAt에 넣을 값(바꿀 게 없으면 null)
 */
function digestDue(prefs, digestAt, now) {
  if (!prefs.digest.enabled) return { due: false, mark: null };
  const date = new Date(now);
  const minutes = minutesOf(prefs.digest.time);
  const today = new Date(date.getFullYear(), date.getMonth(), date.getDate(), Math.floor(minutes / 60), minutes % 60);
  if (!digestAt) return { due: false, mark: now };
  if (date < today || Date.parse(digestAt) >= today.getTime()) return { due: false, mark: null };
  return { due: true, mark: now };
}

function displayPreferences(saved = {}) {
  const value = saved && typeof saved === 'object' ? saved : {};
  return {
    hiddenRepositories: Array.isArray(value.hiddenRepositories) ? [...new Set(value.hiddenRepositories)].sort() : [],
    hidesBots: value.hidesBots === true,
  };
}

function allows(prefs, event, me = '') {
  const level = levelFor(prefs, event.repo);
  if (level === 'off' || !prefs.groups.includes(notificationGroupOf(event.kind))) return false;
  return level === 'all' || Attention.isRelated(event, me);
}

/** 목록·안 읽은 수·알림에 넣을지. */
function shows(display, event) {
  if (display.hiddenRepositories.includes(event.repo)) return false;
  if (display.hidesBots && isBot(event.actor)) return false;
  return true;
}

function visible(display, events) {
  return events.filter((event) => shows(display, event));
}

/** 새 항목 중 실제로 알림을 띄울 것만 고른다. */
function eventsToNotify(events, notifications, display, me = '') {
  return events.filter((event) => shows(display, event) && allows(notifications, event, me));
}

/** 화면에 보이는(숨기지 않고 미뤄 두지 않은) 항목 중 안 읽은 수. */
function visibleUnreadCount(state, display) {
  const snoozed = state.snoozed || {};
  return state.history.filter((event) => event.isUnread && !snoozed[event.id] && shows(display, event)).length;
}

/** '0.10.2'처럼 점으로 나뉜 버전을 비교한다. 숫자가 아닌 부분은 0으로 본다. */
function isNewerVersion(candidate, current) {
  const parts = (version) => version.split('-')[0].split('.').filter((p) => p !== '').map((p) => (/^\d+$/.test(p) ? Number(p) : 0));
  const lhs = parts(candidate);
  const rhs = parts(current);
  for (let i = 0; i < Math.max(lhs.length, rhs.length); i += 1) {
    const a = lhs[i] || 0;
    const b = rhs[i] || 0;
    if (a !== b) return a > b;
  }
  return false;
}

module.exports = {
  ALL_GROUPS,
  LEVELS,
  levelFor,
  quietReason,
  bypassesQuiet,
  digestDue,
  notificationPreferences,
  displayPreferences,
  allows,
  shows,
  visible,
  eventsToNotify,
  visibleUnreadCount,
  isNewerVersion,
};
