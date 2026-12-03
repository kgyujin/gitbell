// 화면 문구. 키는 영어 원문이고, 한국어는 src/locales/ko.strings에 둔다.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { isPush, repoName } = require('./core/models');

const KOREAN_STRINGS = path.join(__dirname, 'locales', 'ko.strings');

/** Apple .strings 파일("키" = "값";)을 읽는다. 주석과 빈 줄은 건너뛴다. */
function parseStrings(text) {
  const strings = new Map();
  const unescape = (value) => value.replace(/\\(["\\n])/g, (_, c) => (c === 'n' ? '\n' : c));
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*"((?:[^"\\]|\\.)*)"\s*=\s*"((?:[^"\\]|\\.)*)"\s*;/);
    if (match) strings.set(unescape(match[1]), unescape(match[2]));
  }
  return strings;
}

function loadKoreanStrings() {
  return parseStrings(fs.readFileSync(KOREAN_STRINGS, 'utf8'));
}

/**
 * 개수가 1일 때 영어에서 쓰는 단수형 키("Pushed 1 commits" 대신 "Pushed 1 commit").
 * 한국어는 단수·복수 구분이 없어 원래 키의 번역을 그대로 쓴다.
 */
const SINGULAR = Object.freeze({
  'Pushed %lld commits': 'Pushed %lld commit',
  '%lld items': '%lld item',
  'Checked %@ · %lld repositories': 'Checked %@ · %lld repository',
  "Couldn't read %lld repositories:": "Couldn't read %lld repository:",
  '%lld new activities': '%lld new activity',
  'Marked %lld items as read': 'Marked %lld item as read',
  '%lld activities': '%lld activity',
  '%lld active days': '%lld active day',
  '%lld updates while notifications were off': '%lld update while notifications were off',
  '%lld unread updates': '%lld unread update',
});

/** %lld 자리에 들어갈 값이 1이고 번역이 없으면(영어) 단수형 키를 고른다. */
function pluralKey(key, args, translated) {
  if (translated || !SINGULAR[key]) return key;
  const tokens = key.match(/%lld|%@/g) || [];
  const count = args[tokens.indexOf('%lld')];
  return Number(count) === 1 ? SINGULAR[key] : key;
}

/**
 * 화면을 한국어로 보일지. 선호 언어 목록에서 GitBell이 가진 언어(한국어·영어) 중 먼저 나오는 것을 쓴다
 * ([ja, ko]면 한국어). GITBELL_LANG(ko/en)으로 바꿀 수 있다.
 */
function prefersKorean(languages, override = process.env.GITBELL_LANG) {
  if (/^ko/i.test(override || '')) return true;
  if (/^en/i.test(override || '')) return false;
  for (const language of languages || []) {
    if (/^ko/i.test(language)) return true;
    if (/^en/i.test(language)) return false;
  }
  return false;
}

/**
 * @param {{korean: boolean, strings?: Map<string,string>, now?: () => number}} options
 */
function createL10n({ korean, strings = korean ? loadKoreanStrings() : new Map(), now = Date.now, systemLocale = '' }) {
  // 시스템 지역 형식이 화면 언어와 같은 언어면 그대로 쓴다(24시간제 같은 개인 설정을 지킨다). 아니면 화면 언어의 기본 형식.
  const language = korean ? 'ko' : 'en';
  const locale = systemLocale && systemLocale.toLowerCase().startsWith(language) ? systemLocale : (korean ? 'ko-KR' : 'en-US');
  const t = (key) => (korean && strings.has(key) ? strings.get(key) : key);
  /** %lld·%@ 자리에 값을 차례로 넣는다. */
  const format = (key, ...args) => {
    let index = 0;
    const chosen = pluralKey(key, args, korean && strings.has(key));
    return t(chosen).replace(/%lld|%@/g, () => String(args[index++]));
  };

  function kindLabel(event) {
    switch (event.kind) {
      case 'prOpened': return t('Opened');
      case 'prMerged': return t('Merged');
      case 'prClosed': return t('Closed');
      case 'reviewRequested': return t('Review requested');
      case 'reviewApproved': return t('Approved');
      case 'reviewChangesRequested': return t('Changes requested');
      case 'reviewCommented': return t('Reviewed');
      case 'comment': return t('Commented');
      case 'push': return event.commitCount > 0 ? format('Pushed %lld commits', event.commitCount) : t('Pushed');
      case 'forcePush': return t('Force-pushed');
      default: return t('New branch');
    }
  }

  /** '#33', '이슈 #12', '⎇ feat/x'처럼 무엇에 일어났는지. */
  function target(event) {
    if (event.branch != null && isPush(event.kind)) return `⎇ ${event.branch}`;
    if (event.number == null) return '';
    return event.isIssue ? format('Issue #%lld', event.number) : `#${event.number}`;
  }

  /** 봇 계정의 '[bot]' 꼬리를 뗀다. */
  const displayName = (login) => (login.endsWith('[bot]') ? login.slice(0, -5) : login);

  /** 알림 부제목: '머지됨 · #33 · octocat' */
  const headline = (event) => [kindLabel(event), target(event), displayName(event.actor)].filter(Boolean).join(' · ');

  /** 본문 한 줄. 비어 있으면 종류 이름으로 대신한다. */
  const title = (event) => event.title || kindLabel(event);

  const categoryLabel = (category) => ({ pullRequests: t('PRs'), reviews: t('Reviews'), commits: t('Commits') }[category] || t('All'));

  const groupLabel = (group) => t({
    newPullRequests: 'New pull requests', merges: 'Merged or closed', reviews: 'Reviews', comments: 'Comments', commits: 'Commits',
  }[group]);

  const groupDetail = (group) => t({
    newPullRequests: 'When someone opens a pull request',
    merges: 'When a pull request is merged or closed',
    reviews: 'Approvals, change requests and review notes',
    comments: 'Comments on pull requests and issues',
    commits: 'Pushes, force pushes and new branches',
  }[group]);

  /** 요약 묶음 이름(Query.summarize의 type). */
  const summaryLabel = (type) => t({
    request: 'Review requests', review: 'Reviews', comment: 'Comments', merge: 'Merges', pr: 'Pull requests', commit: 'Commits',
  }[type]);

  /** '리뷰 요청 2 · 승인 1 · 댓글 6'처럼 요약 묶음을 한 줄로. */
  const summaryLine = (buckets) => buckets.map((bucket) => `${summaryLabel(bucket.type)} ${bucket.count}`).join(' · ');

  const sortLabel = (sort) => t({ newest: 'Newest', byRepository: 'By repository', unreadFirst: 'Unread first' }[sort]);

  function dayTitle(iso) {
    const date = new Date(iso);
    const today = new Date(now());
    const startOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const days = Math.round((startOf(today) - startOf(date)) / 86400000);
    if (days === 0) return t('Today');
    if (days === 1) return t('Yesterday');
    return new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', weekday: 'short' }).format(date);
  }

  function sectionTitle(key) {
    switch (key.type) {
      case 'day': return dayTitle(key.date);
      case 'repository': return repoName(key.repo);
      case 'unread': return t('Unread');
      default: return t('Read');
    }
  }

  const clock = (iso) => new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(new Date(iso));

  return {
    korean, locale, t, format, kindLabel, target, displayName, headline, title,
    categoryLabel, groupLabel, groupDetail, sortLabel, dayTitle, sectionTitle, clock, summaryLabel, summaryLine,
  };
}

module.exports = {
  parseStrings, loadKoreanStrings, prefersKorean, createL10n, pluralKey, SINGULAR, KOREAN_STRINGS,
};
