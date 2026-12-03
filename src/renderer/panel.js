// 트레이 아이콘을 누르면 열리는 패널.
//
// 위:   제목 · 검색 · 모두 읽음 · 새로고침 · 설정
//       (검색창)  종류 칩(전체·PR·리뷰·커밋)  내 PR · 안 읽음만
//       저장소 고르기 · 정렬 고르기  N개
// 가운데: 묶음(날짜·저장소·안 읽음)별 활동 목록
// 아래: 마지막 확인 시각 · GitHub 열기
//
// 앱 상태는 주 프로세스가 갖고 있고, 이 화면은 받은 view를 그리기만 한다.
// 검색창·토큰 입력칸은 다시 그리지 않고 옮겨 붙여, 입력 중(한글 조합 포함)에 글자가 끊기지 않게 한다.
'use strict';

const bridge = window.gitbell;
let view = null;
let strings = {};
/** 영어에서 개수가 1일 때 쓰는 단수형 키(앱 본체의 l10n.SINGULAR를 받는다). */
let singular = {};
let locale = 'en-US';
/** 'darwin' | 'win32' | 'linux'. macOS는 Ctrl 대신 ⌘를 쓴다. */
let platform = 'win32';
let menuBuilder = null;
/** 메뉴를 연 버튼(또는 항목). 메뉴를 닫으면 초점을 여기로 돌려준다. */
let menuOpener = null;
/** 화면에만 있는 상태: 설정 탭, 미뤄 둔 항목 펼침, 알림 종류 펼침, 보기 이름 입력, 단축키 녹화. */
let settingsTab = 'notifications';
let snoozedOpen = false;
let groupsOpen = false;
let namingView = null;
let recordingShortcut = false;

const t = (key) => (Object.hasOwn(strings, key) ? strings[key] : key);
const format = (key, ...args) => {
  let index = 0;
  let chosen = key;
  if (!Object.hasOwn(strings, key) && singular[key]) {
    const count = args[(key.match(/%lld|%@/g) || []).indexOf('%lld')];
    if (Number(count) === 1) chosen = singular[key];
  }
  return t(chosen).replace(/%lld|%@/g, () => String(args[index++]));
};
/** 단축키 표기를 OS에 맞춘다('Ctrl+F' → macOS에서는 '⌘F'). */
const keys = (text) => (platform === 'darwin' ? text.replace(/Ctrl\+/g, '⌘') : text);
const esc = (value) => String(value == null ? '' : value)
  .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const attr = (value) => esc(JSON.stringify(value));
const $ = (selector) => document.querySelector(selector);

/** 'now', '3분 전'처럼 짧은 상대 시간. */
/** '3분 전' 포매터. 목록의 줄마다 불려서 언어마다 한 번만 만든다(만들기가 줄마다 그리는 것보다 비싸다). */
let relativeFormatter = null;
function relativeFormat() {
  if (!relativeFormatter || relativeFormatter.locale !== locale) {
    relativeFormatter = { locale, format: new Intl.RelativeTimeFormat(locale, { style: 'short' }) };
  }
  return relativeFormatter.format;
}

/**
 * '3분 전' 같은 시각. 단위를 넘지 않게 버림으로 센다(95분은 '1시간 전', 59분은 '59분 전').
 * 7일이 넘으면 주, 5주가 넘으면 달, 12달이 넘으면 해로 센다.
 * 시계가 어긋나 미래 시각이 오면 '방금'으로 본다.
 */
function relative(iso) {
  const seconds = (Date.now() - Date.parse(iso)) / 1000;
  if (!(seconds >= 60)) return t('now');
  const rtf = relativeFormat();
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return rtf.format(-minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return rtf.format(-hours, 'hour');
  const days = Math.floor(hours / 24);
  if (days < 7) return rtf.format(-days, 'day');
  if (days < 35) return rtf.format(-Math.floor(days / 7), 'week');
  if (days < 365) return rtf.format(-Math.floor(days / 30), 'month');
  return rtf.format(-Math.floor(days / 365), 'year');
}

/** 긴 저장소 이름은 가운데를 줄인다. */
function shortened(text, limit = 22) {
  if (text.length <= limit) return text;
  const half = Math.floor((limit - 1) / 2);
  return `${text.slice(0, half)}…${text.slice(text.length - (limit - 1 - half))}`;
}

/** data-action을 가진 버튼. 누르면 주 프로세스의 같은 이름 동작을 부른다. */
function actionAttrs(name, ...args) {
  return `data-action="${esc(name)}" data-args="${attr(args)}"`;
}

function iconButton(symbol, title, attrs, { active = false, spinning = false } = {}) {
  return `<button class="icon-button${active ? ' active' : ''}${spinning ? ' spinning' : ''}" type="button" title="${esc(title)}" aria-label="${esc(title)}" ${attrs}>${icon(symbol)}</button>`;
}

// MARK: - 위쪽

/**
 * 앱 아이콘과 같은 로고: 보라 네모 위 흰 고양이 종. 선 아이콘(16px)으로는 귀가 안 보여 메뉴 막대 아이콘의
 * 귀 큰 실루엣(tray-icon.js의 CAT_BELL)을 채워 그린다.
 */
function brandLogo() {
  return `<svg class="brand-logo" viewBox="0 0 24 24" aria-hidden="true">
    <defs><linearGradient id="brandFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8b7cf8"/><stop offset="1" stop-color="#6a50d6"/></linearGradient></defs>
    <rect width="24" height="24" rx="6" fill="url(#brandFill)"/>
    <g transform="translate(4.2 4.5) scale(0.65)" fill="#fff" stroke="#fff" stroke-linejoin="round" stroke-linecap="round">
      <path d="${CAT_BELL}" stroke-width="1"/><path d="${CLAPPER}Z" stroke-width="1"/></g></svg>`;
}

/** 캐릭터 테마에서 그림을 보이는지. 기본 테마는 지금 모습 그대로 둔다. */
function showsPictures() {
  return view.settings.theme !== 'default' && view.settings.showsPictures;
}

/** 지금 상황(themes.js의 SITUATIONS): 문제 > 알림 쉼 > 나를 기다리는 일이 3개 넘음 > 안 읽은 소식 > 다 읽음. */
function currentSituation() {
  if (view.problemMessage) return 'problem';
  if (view.quiet && view.quiet.reason === 'paused') return 'paused';
  if (view.waiting.count >= 3) return 'busy';
  if (view.unreadCount > 0) return 'new';
  return 'rest';
}

/** 그 상황의 그림: 사용자가 고른 그림, 없으면 GitBell 고양이. 꾸밈이라 화면 읽기에는 읽히지 않는다. */
function situationPicture(situation, className) {
  const src = view.settings.pictures[situation];
  return `<span class="${className}">${src ? `<img src="${esc(src)}" alt="" draggable="false">` : mascot(situation)}</span>`;
}

/** 할 일이 쌓였거나 문제가 생기면 목록 오른쪽 아래 구석에 그림을 띄운다. 마우스를 올리면 흐려져 줄을 가리지 않는다. */
function cornerPicture() {
  const situation = currentSituation();
  if (!showsPictures() || (situation !== 'busy' && situation !== 'problem')) return '';
  return `<div class="corner-anchor">${situationPicture(situation, 'corner-picture')}</div>`;
}

function renderHeader() {
  // 숫자만 읽히면 무슨 수인지 몰라, 화면 읽기에는 '안 읽음 3개'로 읽힌다.
  // 연결 안내 화면에는 목록이 없어 안 읽은 수와 '모두 읽음'을 보이지 않는다.
  const unread = view.unreadCount > 0 && !view.showsOnboarding
    ? `<span class="count-badge" aria-hidden="true">${view.unreadCount}</span><span class="sr-only">${esc(format('%lld unread', view.unreadCount))}</span>` : '';
  const theme = THEMES.find((item) => item.id === view.settings.theme);
  const name = theme && theme.id !== 'default'
    ? `<span class="brand-name"><strong>GitBell</strong><span class="theme-label">${esc(format('%@ theme', t(theme.name)))}</span></span>`
    : '<strong>GitBell</strong>';
  const logo = showsPictures() && !view.showsOnboarding ? situationPicture(currentSituation(), 'brand-face') : brandLogo();
  $('#header').innerHTML = `
    <span class="brand">${logo}${name}${unread}</span>
    <span class="spacer"></span>
    ${view.showsOnboarding ? '' : iconButton('search', keys(t('Search (Ctrl+F)')), 'data-ui="toggleSearch"', { active: view.showingSearch && !view.showingReviews })}
    ${view.unreadCount > 0 && !view.showsOnboarding ? iconButton('checkCircle', t('Mark all as read'), actionAttrs('markRead')) : ''}
    ${iconButton('refresh', keys(t('Refresh (Ctrl+R)')), actionAttrs('refresh'), { spinning: view.isRefreshing })}
    ${iconButton('settings', keys(t('Settings (Ctrl+,)')), actionAttrs('setShowingSettings', true))}`;
}

function renderSearch(showingReviews = false) {
  const box = $('#searchBox');
  const input = $('#searchInput');
  // 검색은 알림 목록을 거른다. 내 리뷰를 보는 동안은 숨겼다가 돌아오면 그대로 보인다.
  box.hidden = !view.showingSearch || view.showsOnboarding || showingReviews;
  if (input.value !== view.query.search && document.activeElement !== input) input.value = view.query.search;
  $('#searchClear').hidden = input.value === '';
}

/** symbol: 'dot'(안 읽음 점), 'person'(내 리뷰), 그 밖에는 icons.js의 아이콘 이름. */
function chip(title, selected, attrs, { symbol = '', small = false } = {}) {
  let dot = '';
  if (symbol === 'dot' || symbol === 'person') {
    dot = `<span class="chip-dot${symbol === 'person' ? ' person' : ''}">${symbol === 'person' ? icon('userCheck') : ''}</span>`;
  } else if (symbol) {
    dot = icon(symbol, 'chip-icon');
  }
  return `<button type="button" class="chip${selected ? ' selected' : ''}${small ? ' small' : ''}" aria-pressed="${selected}" ${attrs}>${dot}${esc(title)}</button>`;
}

/**
 * 필터 줄. '내 리뷰' 칩을 누르면 같은 자리에서 목록이 내 리뷰로 바뀌고, 그동안은 알림을 거르는 둘째 줄을 숨긴다.
 * 내 리뷰를 보다가 다른 칩을 누르면 그 필터로 알림 목록에 돌아온다(setQuery가 내 리뷰를 닫는다).
 */
function renderFilters(showingReviews = false) {
  const q = view.query;
  // 종류 칩에도 목록·알림 설정과 같은 아이콘을 붙여 한눈에 알아보게 한다('전체'는 글자만).
  const categories = [[null, t('All'), ''], ['pullRequests', t('PRs'), 'pullRequest'], ['reviews', t('Reviews'), 'eye'],
    ['commits', t('Commits'), 'arrowUp']];
  return `
    <div class="filters">
      <div class="row">
        ${categories.map(([category, title, symbol]) => chip(title, !showingReviews && q.category === category, actionAttrs('setQuery', { category }), { symbol })).join('')}
        <span class="spacer"></span>
        ${chip(t('My reviews'), showingReviews, actionAttrs('setShowingReviews', !showingReviews), { symbol: 'person' })}
        ${chip(t('Unread'), !showingReviews && q.unreadOnly, actionAttrs('setQuery', { unreadOnly: showingReviews || !q.unreadOnly }), { symbol: 'dot' })}
      </div>
      ${showingReviews ? '' : `<div class="row small">
        <button type="button" class="menu-chip${q.repo ? ' active' : ''}" id="repoMenuButton" data-ui="repoMenu" aria-haspopup="menu" aria-expanded="${openMenuName() === 'repoMenu'}" aria-label="${esc(format('Repository: %@', q.repo || view.repositoryTitle))}" title="${esc(q.repo || view.repositoryTitle)}">
          ${icon('folder')}<span>${esc(shortened(view.repositoryTitle))}</span>${icon('chevronDown', 'chevron')}
        </button>
        <button type="button" class="menu-chip${q.sort !== 'newest' ? ' active' : ''}" id="sortMenuButton" data-ui="sortMenu" aria-haspopup="menu" aria-expanded="${openMenuName() === 'sortMenu'}" aria-label="${esc(format('Sort: %@', view.sortTitle))}">
          ${icon('sort')}<span>${esc(view.sortTitle)}</span>${icon('chevronDown', 'chevron')}
        </button>
        <span class="spacer"></span>
        ${view.isFiltering ? `<button type="button" class="link" ${actionAttrs('resetFilters')}>${esc(t('Reset'))}</button>` : ''}
        <span class="secondary" data-test="visible-count">${esc(format('%lld items', view.visibleCount))}</span>
      </div>
      ${renderViews()}`}
    </div>`;
}

/** 저장한 보기: 필터 줄 아래 탭처럼. 숫자는 그 보기의 안 읽은 수. 고른 보기는 ×로 지운다. */
function renderViews() {
  const views = view.savedViews.map((saved) => `<span class="view-chip">
    <button type="button" class="chip small${saved.active ? ' selected' : ''}" aria-pressed="${saved.active}" ${actionAttrs('applyView', saved.id)}>
      ${icon('bookmark', 'chip-icon')}${esc(saved.name)}${saved.unreadCount ? `<span class="view-count">${saved.unreadCount}</span>` : ''}</button>
    ${saved.active ? `<button type="button" class="view-delete" title="${esc(format('Delete view %@', saved.name))}" aria-label="${esc(format('Delete view %@', saved.name))}" ${actionAttrs('deleteView', saved.id)}>${icon('x')}</button>` : ''}
    </span>`).join('');
  let save = '';
  if (namingView != null) {
    save = `<span class="view-naming"><input id="viewName" class="view-name" maxlength="40" spellcheck="false" placeholder="${esc(t('View name'))}" aria-label="${esc(t('View name'))}" value="${esc(namingView)}">
      <button type="button" class="link" data-ui="saveViewConfirm">${esc(t('Save'))}</button></span>`;
  } else if (view.canSaveView) {
    save = `<button type="button" class="link with-icon small" data-ui="saveView">${icon('plus')}${esc(t('Save view'))}</button>`;
  }
  if (!views && !save) return '';
  return `<div class="row small views">${views}${save}</div>`;
}

/** 알림을 쉬는 중이면 목록 위에 띠로 알린다. 잠시 끈 것이면 바로 다시 켤 수 있다. */
function renderQuiet() {
  if (!view.quiet) return '';
  const resume = view.quiet.reason === 'paused'
    ? `<button type="button" class="link" ${actionAttrs('pauseNotifications', null)}>${esc(t('Resume'))}</button>` : '';
  return `<div class="quiet-bar">${icon('moon', 'tint-purple')}<span>${esc(view.quiet.text)}</span><span class="spacer"></span>${resume}</div>`;
}

/** 패널을 마지막으로 닫은 뒤 쌓인 안 읽은 소식을 종류별 수로. 누르면 그 종류만 거른다. */
function renderSince() {
  const since = view.sinceLastSeen;
  if (!since) return '';
  // 한 줄에 다 안 들어가면 fitSinceBar가 제목을 줄이고, 그래도 넘치면 수가 적은 칩부터 숨긴다(두 줄로 넘어가지 않게).
  return `<div class="since-bar"><span class="since-title" data-short="${esc(format('%lld new', since.count))}">${esc(format('%lld new since you last looked', since.count))}</span>
    ${since.buckets.map((bucket) => `<button type="button" class="since-chip" ${actionAttrs('setQuery', { search: `type:${bucket.type} is:unread` })}>${esc(bucket.label)} <strong>${bucket.count}</strong></button>`).join('')}</div>`;
}

function renderProblem() {
  if (!view.problemMessage) return '';
  const settings = view.problemOpensSettings
    ? `<button type="button" class="link problem-action with-icon" ${actionAttrs('setShowingSettings', true)}>${icon('settings')}${esc(t('Open Settings'))}</button>` : '';
  return `<div class="problem">${icon('warning', 'tint-orange')}<span>${esc(view.problemMessage)}</span>${settings}</div>`;
}

// MARK: - 목록

function renderList() {
  if (view.sections.length === 0 && view.waiting.count === 0) {
    // '나중에 볼 항목'만 남아도 빈 화면 안내를 보이고, 그 아래에 나중에 볼 항목을 둔다.
    const later = view.snoozed.length ? `<div class="list" id="list">${renderSnoozed()}</div>` : '';
    const empty = later ? 'empty with-later' : 'empty';
    if (view.isFiltering) {
      return `<div class="${empty}">${icon('filter', 'empty-icon')}<strong>${esc(t('Nothing matches these filters'))}</strong>
        <button type="button" class="pill" ${actionAttrs('resetFilters')}>${esc(t('Reset filters'))}</button></div>${later}`;
    }
    const picture = !view.isFirstLoad && showsPictures() && situationPicture(currentSituation(), 'empty-picture');
    return `<div class="${empty}">${picture || icon(view.isFirstLoad ? 'hourglass' : 'checkCircle', 'empty-icon')}
      <strong>${esc(t(view.isFirstLoad ? 'Loading your GitHub activity…' : 'No activity yet'))}</strong>
      ${view.isFirstLoad ? '' : `<span class="secondary">${esc(t('New pull requests, reviews, merges and commits will show up here.'))}</span>`}</div>${later}`;
  }
  return `<div class="list" id="list">${renderPinned()}${view.sections.map(renderSection).join('')}${renderSnoozed()}</div>${cornerPicture()}`;
}

/** '여기까지 봤어요' 구분선을 그릴 항목: 최신순일 때, 마지막으로 본 때보다 오래된 첫 항목(맨 위가 아니면). */
function seenDividerId() {
  if (!view.lastSeenAt || view.query.sort !== 'newest') return null;
  const events = view.sections.flatMap((section) => section.events);
  const index = events.findIndex((event) => Date.parse(event.time) <= Date.parse(view.lastSeenAt));
  return index > 0 ? events[index].id : null;
}

/** 맨 위 '나를 기다리는 일': 리뷰 요청·멘션·내 PR 소식. 접어 둘 수 있다(접으면 아래 목록에 섞여 보인다). */
function renderPinned() {
  const { count, collapsed, events } = view.waiting;
  if (count === 0) return '';
  return `<section class="pinned" data-section="pinned"><div class="section-header pinned-header">
    <button type="button" class="plain with-icon pinned-toggle" aria-expanded="${!collapsed}" ${actionAttrs('setOptions', { pinnedCollapsed: !collapsed })}>
      ${icon(collapsed ? 'chevronRight' : 'chevronDown')}<span role="heading" aria-level="3">${esc(t('Waiting on you'))}</span></button>
    <span class="section-count">${count}</span></div>
    ${collapsed ? '' : events.map((event) => renderRow(event)).join('')}</section>`;
}

/** 맨 아래 '나중에 볼 항목'. 접혀 있다가 누르면 펼친다. */
function renderSnoozed() {
  if (view.snoozed.length === 0) return '';
  return `<section class="snoozed" data-section="snoozed"><div class="section-header">
    <button type="button" class="plain with-icon" data-ui="toggleSnoozed" aria-expanded="${snoozedOpen}">
      ${icon(snoozedOpen ? 'chevronDown' : 'chevronRight')}${icon('alarm', 'section-icon')}<span class="secondary" role="heading" aria-level="3">${esc(t('Later'))}</span></button>
    <span class="section-count">${view.snoozed.length}</span></div>
    ${snoozedOpen ? view.snoozed.map((event) => renderRow(event, { snoozed: true })).join('') : ''}</section>`;
}

/** 묶음 머리줄 아이콘: 날짜는 달력, 안 읽음은 점 원, 읽음은 체크 원. 저장소는 폴더(아래에서 따로 그린다). */
const SECTION_ICON = { day: 'calendar', unread: 'circleDot', read: 'checkCircle' };

function renderSection(section) {
  let header;
  if (section.repo) {
    header = `<div class="section-header">${icon('folder', 'secondary')}
      <span class="section-title" role="heading" aria-level="3"><button type="button" class="plain" title="${esc(section.repo)}" ${actionAttrs('openLink', `repo:${section.repo}`)}>${esc(section.title)}</button></span>
      <span class="section-count">${section.count}</span><span class="spacer"></span>${sectionMarkRead(section)}</div>`;
  } else {
    header = `<div class="section-header">${icon(SECTION_ICON[section.type] || 'calendar', 'section-icon')}<span class="secondary" role="heading" aria-level="3">${esc(section.title)}</span><span class="section-count">${section.count}</span>
      <span class="spacer"></span>${sectionMarkRead(section)}</div>`;
  }
  const divider = seenDividerId();
  const rows = section.events.map((event) => (event.id === divider
    ? `<div class="seen-divider" role="separator"><span>${esc(t('You looked up to here'))}</span></div>` : '') + renderRow(event)).join('');
  return `<section data-section="${esc(section.id)}">${header}${rows}</section>`;
}

/** 저장소 묶음뿐 아니라 날짜·안 읽음 묶음도 한 번에 읽음으로 바꿀 수 있다(보이는 항목만, 되돌릴 수 있다). */
function sectionMarkRead(section) {
  if (section.unreadCount === 0) return '';
  return `<button type="button" class="link with-icon" ${actionAttrs('markSectionRead', section.id)}>${icon('checkCircle')}${esc(t('Mark as read'))}</button>`;
}

function renderRow(event, { snoozed = false } = {}) {
  const [symbol, tint] = KIND_STYLE[event.kind] || ['bell', 'gray'];
  const actor = event.actor ? `<span class="tertiary">·</span>${avatarImage(event.avatar)}<span class="actor">${esc(event.actor)}</span>
    ${event.isBot ? `<span class="bot">${esc(t('bot'))}</span>` : ''}` : '';
  // 화면 읽기에는 제목부터, 무슨 일·누가·어디서 순서로 읽힌다('·' 같은 꾸밈 글자는 읽히지 않는다). 시각은 설명으로 붙인다.
  const label = [event.title, [event.kindLabel, event.actor].filter(Boolean).join(', '),
    [event.showsRepository ? event.repoName : '', event.target].filter(Boolean).join(' '),
    event.isUnread ? t('Unread') : ''].filter(Boolean).join('. ');
  const timeId = `time-${event.id}`;
  return `
    <div class="row-wrap">
    <button type="button" class="row-item${event.isUnread ? ' unread' : ''}" data-event="${esc(event.id)}" aria-label="${esc(label)}" aria-describedby="${esc(timeId)}" ${actionAttrs('open', event.id)}>
      <span class="kind-badge tint-${tint}">${icon(symbol, '', { still: true })}</span>
      <span class="row-text">
        <span class="context">
          ${event.showsRepository ? `<span class="repo">${esc(event.repoName)}</span>` : ''}
          ${event.target ? `<span class="target">${esc(event.target)}</span>` : ''}
          <span class="spacer"></span>
          <span class="time" id="${esc(timeId)}" data-time="${esc(event.time)}">${esc(relative(event.time))}</span>
        </span>
        <span class="title" dir="auto" title="${esc(event.title)}">${esc(event.title)}</span>
        <span class="meta"><span class="kind tint-${tint}">${esc(event.kindLabel)}</span>
          ${event.mentionsMe ? `<span class="mention" title="${esc(t('Mentions you'))}">${icon('at')}</span>` : ''}${actor}
          <span class="spacer"></span>${snoozed ? `<span class="snooze-until with-icon">${icon('alarm')}${esc(event.untilText)}</span>` : ''}
          ${event.isUnread && !snoozed ? `<span class="unread-dot" role="img" aria-label="${esc(t('Unread'))}"></span>` : ''}</span>
      </span>
    </button>
    <span class="row-actions">${snoozed
    ? `<button type="button" class="row-action" title="${esc(t('Show now'))}" aria-label="${esc(t('Show now'))}" ${actionAttrs('unsnooze', event.id)}>${icon('undo')}</button>`
    : `<button type="button" class="row-action" title="${esc(keys(t('Later (S)')))}" aria-label="${esc(t('Later'))}" aria-haspopup="menu" data-ui="snooze:${esc(event.id)}">${icon('alarm')}</button>
      ${event.isUnread ? `<button type="button" class="row-action row-read" title="${esc(t('Mark as read (E)'))}" aria-label="${esc(t('Mark as read'))}" ${actionAttrs('markRead', event.id)}>${icon('checkCircle')}</button>` : ''}`}</span>
    </div>`;
}

/** 여러 항목을 읽음으로 바꾼 직후 잠시 보이는 '되돌리기'(Ctrl+Z). */
function renderUndo() {
  if (!view.readUndo) return '';
  return `<div class="undo-bar">${icon('checkCircle', 'secondary')}<span>${esc(view.readUndo.text)}</span>
    <span class="spacer"></span><button type="button" class="link with-icon" ${actionAttrs('undoMarkRead')}>${icon('undo')}${esc(t('Undo'))}</button></div>`;
}

function renderUpdate() {
  if (!view.availableUpdate) return '';
  return `<button type="button" class="update" ${actionAttrs('openUpdate')}>
    ${icon('download', 'accent')}<span>${esc(format('GitBell %@ is available', view.availableUpdate))}</span>
    <span class="spacer"></span><span class="accent with-icon">${esc(t('Download'))}${icon('external')}</span></button>`;
}

function renderFooter() {
  return `<footer class="footer"><span class="with-icon">${icon('clock')}${esc(view.checkedText)}</span><span class="spacer"></span>
    <button type="button" class="link with-icon" ${actionAttrs('openLink', 'notifications')}>${esc(t('Open GitHub'))}${icon('external')}</button></footer>`;
}

// MARK: - 처음 연결 안내

function renderOnboarding() {
  return `
    <div class="onboarding">
      <div><h2>${esc(t('Connect your GitHub account'))}</h2>
        <p class="secondary">${esc(t('GitBell reads your repositories and notifications to show pull requests, reviews, merges and commits.'))}</p></div>
      <div class="step"><span class="step-number">1</span><div>
        <strong>${esc(t('Already use GitHub CLI?'))}</strong>
        <p class="secondary">${esc(t('Run this in a terminal, then check again.'))}</p>
        <div class="row"><code>gh auth login</code><span class="spacer"></span>
          <button type="button" class="pill" ${actionAttrs('refresh')}>${icon('refresh')}${esc(t('Check again'))}</button></div>
      </div></div>
      <div class="step"><span class="step-number">2</span><div>
        <strong>${esc(t('Or paste a personal access token'))}</strong>
        <div data-slot="token"></div>
      </div></div>
      <p class="secondary small with-icon">${icon('lock')}${esc(t('Your token is encrypted by your operating system and stored only on this computer.'))}</p>
      ${platform === 'win32' ? `<p class="secondary small">${esc(t('Windows hides new tray icons. To always see the bell and its unread count, open ^ next to the clock and drag GitBell onto the taskbar.'))}</p>` : ''}
    </div>`;
}

/** 토큰 입력칸. 한 번만 만들고 안내 화면·설정 화면 중 보이는 곳에 옮겨 붙인다. */
const tokenField = (() => {
  const element = document.createElement('div');
  element.className = 'token-field';
  element.innerHTML = `
    <div class="row"><input id="tokenInput" type="password" placeholder="ghp_…" spellcheck="false" autocomplete="off" aria-label="Personal access token">
      <button type="button" class="button" id="tokenSave" disabled></button></div>
    <p class="error" id="tokenError" hidden></p>
    <button type="button" class="link small with-icon" data-action="openLink" data-args='["tokenCreation"]' id="tokenLink"></button>`;
  const input = element.querySelector('#tokenInput');
  const save = element.querySelector('#tokenSave');
  const submit = () => {
    if (!input.value.trim()) return;
    bridge.action('saveToken', input.value);
    input.value = '';
    save.disabled = true;
  };
  input.addEventListener('input', () => { save.disabled = input.value.trim() === ''; });
  input.addEventListener('keydown', (event) => { if (event.key === 'Enter') submit(); });
  save.addEventListener('click', submit);
  return element;
})();

function placeTokenField() {
  const slot = document.querySelector('[data-slot="token"]');
  if (slot) {
    slot.replaceWith(tokenField);
    tokenField.querySelector('#tokenSave').textContent = t('Save');
    tokenField.querySelector('#tokenInput').setAttribute('aria-label', t('Personal access token'));
    tokenField.querySelector('#tokenLink').innerHTML = esc(t('Create a token on GitHub (repo, notifications, read:org)')) + icon('external');
    const error = tokenField.querySelector('#tokenError');
    error.hidden = !view.tokenSaveFailed;
    error.textContent = view.tokenCannotEncrypt
      ? t('There is no keyring to encrypt the token. Install or unlock GNOME Keyring or KWallet, or sign in with gh auth login.')
      : t("Couldn't save the token. Try again.");
  } else {
    tokenField.remove();
  }
}

// MARK: - 설정

/** 아이콘 · 제목(· 설명) · 스위치 한 줄. 줄 어디를 눌러도 켜고 끈다. args는 누를 때 action에 넘길 값이다. */
function switchRow({ symbol, tint = 'secondary', title, subtitle = '', on, action, args, compact = false, disabled = false }) {
  return `<button type="button" role="switch" aria-checked="${on}" class="switch-row${compact ? ' compact' : ''}${disabled ? ' disabled' : ''}"
      ${disabled ? 'disabled' : ''} ${actionAttrs(action, ...args)}>
    ${symbol ? icon(symbol, `row-icon tint-${tint}`) : ''}
    <span class="row-label"><span>${esc(title)}</span>${subtitle ? `<span class="subtitle">${esc(subtitle)}</span>` : ''}</span>
    <span class="switch${on ? ' on' : ''}"><span class="knob"></span></span></button>`;
}

function settingsSection(title, body) {
  return `<div class="settings-section"><h3>${esc(title)}</h3><div class="card">${body}</div></div>`;
}

/** 가로로 고르는 칸. options: [[값, 제목]], act(값) → [동작 이름, ...인자]. */
function segmented(label, options, current, act, className = '') {
  return `<span class="segments ${className}" role="radiogroup" aria-label="${esc(label)}">${options.map(([value, title]) => `<button type="button" role="radio" class="segment${current === value ? ' selected' : ''}" aria-checked="${current === value}" ${actionAttrs(...act(value))}>${esc(title)}</button>`).join('')}</span>`;
}

const DIVIDER = '<div class="divider"></div>';

/** Windows 강조색(init). 기본 테마에서 포인트 색을 고르지 않았으면 이것을 쓴다. */
let systemAccent = null;

function renderSettings() {
  const s = view.settings;
  const tabs = [['notifications', t('Notifications'), 'bell'], ['list', t('List'), 'rows'], ['general', t('General'), 'settings']];
  const body = { notifications: notificationSettings, list: listSettings, general: generalSettings }[settingsTab] || notificationSettings;
  $('#settings').innerHTML = `
    <div class="settings-header">${iconButton('chevronLeft', t('Back'), actionAttrs('setShowingSettings', false))}<strong>${esc(t('Settings'))}</strong></div>
    <div class="tabs" role="tablist">${tabs.map(([id, title, symbol]) => `<button type="button" role="tab" class="tab${settingsTab === id ? ' selected' : ''}" aria-selected="${settingsTab === id}" data-ui="tab:${id}">${icon(symbol)}${esc(title)}</button>`).join('')}</div>
    <div class="settings-scroll" id="settingsScroll" role="tabpanel">${body(s)}</div>
    <footer class="footer"><span class="secondary">GitBell ${esc(view.version)}</span>
      ${view.availableUpdate ? `<span class="tag">${esc(format('%@ available', view.availableUpdate))}</span>` : ''}
      <button type="button" class="link with-icon" ${actionAttrs('openLink', 'project')}>${esc(t('GitHub'))}${icon('external')}</button>
      <span class="spacer"></span>
      <button type="button" class="pill" ${actionAttrs('quit')}>${icon('power')}${esc(t('Quit GitBell'))}</button></footer>`;
}

function notificationSettings(s) {
  const n = s.notificationPrefs;
  const off = n.level === 'off';
  const levelHint = { all: t('Every new activity in your repositories'), related: t('Review requests, mentions, and activity on your pull requests'),
    off: t('No notifications. The list still updates.') }[n.level];
  const level = `<div class="setting-block"><div class="setting-line">${icon('bell', 'row-icon secondary')}<span class="row-label"><span>${esc(t('Notify me about'))}</span><span class="subtitle">${esc(levelHint)}</span></span></div>
    ${segmented(t('Notify me about'), [['all', t('All activity')], ['related', t('Only things about me')], ['off', t('Off')]], n.level,
    (value) => ['setNotificationPrefs', { level: value }], 'wide')}</div>`;

  const paused = view.quiet && view.quiet.reason === 'paused';
  const pause = paused
    ? `<div class="setting-line">${icon('moon', 'row-icon tint-purple')}<span class="row-label"><span>${esc(view.quiet.text)}</span></span>
      <button type="button" class="pill" ${actionAttrs('pauseNotifications', null)}>${esc(t('Resume'))}</button></div>`
    : `<div class="setting-block"><div class="setting-line">${icon('moon', 'row-icon secondary')}<span>${esc(t('Pause notifications'))}</span></div>
      <div class="row indent wrap">${[['hour', t('For 1 hour')], ['evening', t('Until 6 PM')], ['tomorrow', t('Until tomorrow 9 AM')]]
    .map(([choice, title]) => `<button type="button" class="pill" ${actionAttrs('pauseNotifications', choice)}>${esc(title)}</button>`).join('')}</div></div>`;

  const q = n.quietHours;
  const dayFormat = new Intl.DateTimeFormat(locale, { weekday: 'short' });
  // 2024-01-07은 일요일이다. 월요일부터 늘어놓는다.
  const days = [1, 2, 3, 4, 5, 6, 0].map((day) => {
    const on = q.days.includes(day);
    const next = on ? q.days.filter((d) => d !== day) : [...q.days, day];
    return `<button type="button" class="day${on ? ' selected' : ''}" aria-pressed="${on}" ${actionAttrs('setNotificationPrefs', { quietHours: { ...q, days: next } })}>${esc(dayFormat.format(new Date(2024, 0, 7 + day)))}</button>`;
  }).join('');
  const hours = [
    switchRow({ symbol: 'clock', title: t('Notification hours'), subtitle: t('Outside these hours, new activity is summarized in one notification when the hours start.'),
      on: q.enabled, action: 'setNotificationPrefs', args: [{ quietHours: { ...q, enabled: !q.enabled } }] }),
    q.enabled ? `<div class="setting-block indent">
      <div class="days" role="group" aria-label="${esc(t('Days'))}">${days}</div>
      <div class="row times"><input type="time" class="time-input" data-pref="quietStart" value="${esc(q.start)}" aria-label="${esc(t('From'))}">
        <span class="secondary">–</span><input type="time" class="time-input" data-pref="quietEnd" value="${esc(q.end)}" aria-label="${esc(t('To'))}"></div>
      ${switchRow({ title: t('Still notify me about review requests'), on: q.allowReviewRequests, action: 'setNotificationPrefs',
    args: [{ quietHours: { ...q, allowReviewRequests: !q.allowReviewRequests } }], compact: true })}</div>` : '',
  ].join('');

  const d = n.digest;
  const digest = switchRow({ symbol: 'calendar', title: t('Daily summary'), subtitle: t('Once a day, one notification with what is still unread'),
    on: d.enabled, action: 'setNotificationPrefs', args: [{ digest: { ...d, enabled: !d.enabled } }] })
    + (d.enabled ? `<div class="row indent times"><span class="secondary">${esc(t('Send at'))}</span>
      <input type="time" class="time-input" data-pref="digestTime" value="${esc(d.time)}" aria-label="${esc(t('Send at'))}"></div>` : '');

  const repoRows = s.repoLevels.map((item) => `<div class="repo-level"><span class="repo-level-name" title="${esc(item.repo)}">${esc(item.name)}</span><span class="spacer"></span>
    ${segmented(format('Notifications for %@', item.name), [['all', t('All')], ['related', t('About me')], ['off', t('Off')]], item.level,
    (value) => ['setRepoLevel', item.repo, value], 'small')}
    <button type="button" class="icon-button tiny" title="${esc(t('Use my notification setting'))}" aria-label="${esc(t('Use my notification setting'))}" ${actionAttrs('setRepoLevel', item.repo, null)}>${icon('x')}</button></div>`).join('');
  const repos = `<div class="setting-block"><div class="setting-line">${icon('folder', 'row-icon secondary')}<span class="row-label"><span>${esc(t('Repository settings'))}</span>
    ${s.repoLevels.length ? '' : `<span class="subtitle">${esc(t('Right-click an item to choose notifications for its repository.'))}</span>`}</span>
    <span class="secondary">${s.repoLevels.length}</span></div>${repoRows}</div>`;

  const groups = `<div class="setting-block${off ? ' disabled-look' : ''}"><button type="button" class="plain-row" data-ui="toggleGroups" aria-expanded="${groupsOpen}">
    ${icon('filter', 'row-icon secondary')}<span class="row-label"><span>${esc(t('Types of activity'))}</span><span class="subtitle">${esc(format('%lld of %lld on', s.groups.filter((g) => g.enabled).length, s.groups.length))}</span></span>
    ${icon(groupsOpen ? 'chevronDown' : 'chevronRight', 'secondary')}</button>
    ${groupsOpen ? s.groups.map((group) => {
    const [symbol, tint] = GROUP_STYLE[group.id];
    return switchRow({ symbol, tint, title: group.label, subtitle: group.detail, on: group.enabled, action: 'setGroup', args: [group.id, !group.enabled], compact: true, disabled: off });
  }).join('') : ''}</div>`;

  const system = `<div class="setting-block small">
    <div class="setting-line">${icon('checkCircle', 'row-icon tint-green')}<span class="secondary">${esc(t('Banner style follows your system settings'))}</span></div>
    <div class="row indent">${platform === 'linux' ? '' : `<button type="button" class="link with-icon" ${actionAttrs('openNotificationSettings')}>${esc(t('Open system settings'))}${icon('external')}</button>`}
      <span class="spacer"></span>
      <button type="button" class="pill" ${actionAttrs('sendTestNotification')}>${icon('send')}${esc(t('Send test'))}</button></div></div>`;

  const sound = switchRow({ symbol: 'speaker', title: t('Play sound'), on: n.playsSound, action: 'setNotificationPrefs', args: [{ playsSound: !n.playsSound }], disabled: off });
  return settingsSection(t('What to notify'), [level, DIVIDER, repos, DIVIDER, groups].join(''))
    + settingsSection(t('When to notify'), [pause, DIVIDER, hours, DIVIDER, digest].join(''))
    + settingsSection(t('How to notify'), [sound, DIVIDER, system].join(''));
}

function listSettings(s) {
  const hidden = s.hiddenRepositories.map((repo) => `<div class="hidden-repo"><span>${esc(repo)}</span><span class="spacer"></span>
        <button type="button" class="link" ${actionAttrs('showRepository', repo)}>${esc(t('Show'))}</button></div>`).join('');
  // 다른 설정 줄(switchRow)과 같은 모양: 아이콘 · 제목과 10px 설명 · 오른쪽 값(두 줄 가운데에 맞춘다).
  const hiddenHint = s.hiddenRepositories.length ? ''
    : `<span class="subtitle">${esc(t('Right-click an item to hide its repository.'))}</span>`;
  const density = `<div class="setting-line">${icon('rows', 'row-icon secondary')}<span class="row-label"><span>${esc(t('Density'))}</span></span>
    ${segmented(t('Density'), [['comfortable', t('Comfortable')], ['compact', t('Compact')]], s.density, (value) => ['setOptions', { density: value }])}</div>`;
  const list = [
    density,
    DIVIDER,
    switchRow({ symbol: 'person', title: t('Include my own activity'), on: s.includeOwnActivity, action: 'setIncludeOwnActivity', args: [!s.includeOwnActivity] }),
    DIVIDER,
    switchRow({ symbol: 'cpu', title: t('Hide bot activity'), subtitle: t('Accounts ending in [bot], like CI or review bots'), on: s.hidesBots, action: 'setDisplay', args: [{ hidesBots: !s.hidesBots }] }),
    DIVIDER,
    `<div class="setting-block"><div class="setting-line">${icon('eyeOff', 'row-icon secondary')}<span class="row-label"><span>${esc(t('Hidden repositories'))}</span>${hiddenHint}</span>
      <span class="secondary">${s.hiddenRepositories.length}</span></div>${hidden}</div>`,
  ];
  const searchHelp = `<div class="setting-block small help">
    <p class="caption">${esc(t('Search filters'))}</p>
    <div class="help-grid"><code>repo:web</code><span>${esc(t('Repository name contains'))}</span>
      <code>author:mina</code><span>${esc(t('Done by'))}</span>
      <code>type:review</code><span>${esc(t('pr, merge, review, request, comment, commit'))}</span>
      <code>is:unread</code><span>${esc(t('unread, read, mine, mention, bot'))}</span>
      <code>-is:bot</code><span>${esc(t('Put - in front to exclude'))}</span></div></div>`;
  return settingsSection(t('List'), list.join('')) + settingsSection(t('Search'), searchHelp);
}

/** 모양: 테마, 포인트 색, 상황별 그림(캐릭터 테마). 색 견본은 그린 뒤 paintSwatches가 칠한다(보안 정책이 style 속성을 막는다). */
function appearanceSettings(s) {
  const current = THEMES.find((theme) => theme.id === s.theme) || THEMES[0];
  const themes = `<div class="setting-block"><div class="setting-line">${icon('palette', 'row-icon secondary')}<span class="row-label"><span>${esc(t('Theme'))}</span>
    <span class="subtitle">${esc(t('Chiikawa themes use the characters’ colors, with GitBell’s cat.'))}</span></span></div>
    <div class="theme-grid" role="radiogroup" aria-label="${esc(t('Theme'))}">${THEMES.map((theme) => `
      <button type="button" role="radio" class="theme-option${theme.id === current.id ? ' selected' : ''}" aria-checked="${theme.id === current.id}" ${actionAttrs('setOptions', { theme: theme.id })}>
        <span class="theme-swatch" data-tint="${theme.tint || ''}" data-color="${theme.id === 'default' ? (systemAccent || theme.accent) : theme.accent}"></span><span class="theme-name">${esc(t(theme.name))}</span></button>`).join('')}</div></div>`;
  const themeColor = current.id === 'default' ? (systemAccent || current.accent) : current.accent;
  const custom = s.accent && !ACCENT_PRESETS.includes(s.accent);
  const accent = `<div class="setting-block"><div class="setting-line">${icon('circleDot', 'row-icon secondary')}<span class="row-label"><span>${esc(t('Accent color'))}</span></span></div>
    <div class="swatches" role="radiogroup" aria-label="${esc(t('Accent color'))}">
      <button type="button" role="radio" class="swatch auto${s.accent ? '' : ' selected'}" aria-checked="${!s.accent}" ${actionAttrs('setOptions', { accent: null })}><span class="swatch-dot" data-color="${themeColor}"></span>${esc(t('Theme color'))}</button>
      ${ACCENT_PRESETS.map((color) => `<button type="button" role="radio" class="swatch${s.accent === color ? ' selected' : ''}" aria-checked="${s.accent === color}" aria-label="${color}" data-color="${color}" ${actionAttrs('setOptions', { accent: color })}></button>`).join('')}
      <label class="swatch custom${custom ? ' selected' : ''}" title="${esc(t('Other color…'))}"${custom ? ` data-color="${s.accent}"` : ''}>${custom ? '' : icon('plus')}
        <input type="color" id="accentInput" value="${s.accent || themeColor}" aria-label="${esc(t('Other color…'))}"></label></div></div>`;
  if (current.id === 'default') return [themes, DIVIDER, accent].join('');
  const pictures = switchRow({ symbol: 'image', title: t('Pictures by situation'), subtitle: t('GitBell’s cat changes its face. You can use your own picture instead.'),
    on: s.showsPictures, action: 'setOptions', args: [{ showsPictures: !s.showsPictures }] })
    + (s.showsPictures ? `<div class="picture-list">${SITUATIONS.map(([situation, label, face]) => {
      const mine = s.customPictures.includes(situation);
      const fromFolder = !mine && Boolean(s.pictures[situation]);
      return `<div class="picture-row">${situationPicture(situation, 'picture-preview')}
        <span class="row-label"><span>${esc(t(label))}</span><span class="subtitle">${esc(t(mine ? 'My picture' : fromFolder ? 'From pictures folder' : face))}</span></span>
        ${mine ? `<button type="button" class="pill" aria-label="${esc(`${t(label)}: ${t('Remove')}`)}" ${actionAttrs('removeThemeImage', situation)}>${esc(t('Remove'))}</button>` : ''}
        <button type="button" class="pill" aria-label="${esc(`${t(label)}: ${t('Choose a picture…')}`)}" ${actionAttrs('pickThemeImage', situation)}>${esc(t(mine ? 'Change…' : 'Choose…'))}</button></div>`;
    }).join('')}
    <div class="picture-folder">${icon('folder', 'row-icon secondary')}
      <span class="row-label"><span>${esc(t('Pictures folder'))}</span><span class="subtitle"${s.picturesFolder ? ` title="${esc(s.picturesFolder)}"` : ''}>${esc(s.picturesFolder ? s.picturesFolder.split(/[\\/]/).filter(Boolean).pop() || s.picturesFolder : t('Name files after a character, like chiikawa-busy.png or chiikawa.png.'))}</span></span>
      ${s.picturesFolder ? `<button type="button" class="pill" aria-label="${esc(`${t('Pictures folder')}: ${t('Remove')}`)}" ${actionAttrs('clearPicturesFolder')}>${esc(t('Remove'))}</button>` : ''}
      <button type="button" class="pill" aria-label="${esc(t('Choose a folder with pictures'))}" ${actionAttrs('choosePicturesFolder')}>${esc(t(s.picturesFolder ? 'Change…' : 'Choose…'))}</button></div></div>` : '');
  return [themes, DIVIDER, accent, DIVIDER, pictures].join('');
}

/** 색 견본을 칠한다. 보안 정책(CSP)이 style 속성은 막지만 스크립트로 정하는 스타일(CSSOM)은 허용한다. */
function paintSwatches(root) {
  for (const swatch of root.querySelectorAll('[data-color]')) {
    const color = swatch.dataset.color;
    swatch.style.setProperty('--swatch', color);
    if (swatch.dataset.tint) swatch.style.setProperty('--swatch-tint', swatch.dataset.tint);
  }
}

function generalSettings(s) {
  const account = `
    <div class="setting-line">${icon(view.account.isConnected ? 'checkCircle' : 'x', `row-icon ${view.account.isConnected ? 'tint-green' : 'tint-red'}`)}
      <span>${esc(view.account.text)}</span><span class="spacer"></span>
      ${view.account.canRemove ? `<button type="button" class="link" ${actionAttrs('removeSavedToken')}>${esc(t('Remove saved token'))}</button>` : ''}</div>
    ${view.account.hint ? `<p class="secondary small account-hint">${esc(view.account.hint)}</p>` : ''}
    ${view.account.needsToken ? '<div data-slot="token"></div>' : ''}`;
  const tray = switchRow({ symbol: 'hash', title: t('Show unread count on the tray icon'), on: s.showsCountInTray, action: 'setShowsCountInTray', args: [!s.showsCountInTray] })
    + (s.showsCountInTray ? `<div class="row indent tray-count"><span class="secondary">${esc(t('Count'))}</span><span class="spacer"></span>
      ${segmented(t('Count'), [['all', t('All unread')], ['needsMe', t('Waiting on you')]], s.badgeCount, (value) => ['setOptions', { badgeCount: value }])}</div>` : '');
  const shortcut = `<div class="setting-block"><div class="setting-line">${icon('keyboard', 'row-icon secondary')}<span class="row-label"><span>${esc(t('Open GitBell from anywhere'))}</span>
    <span class="subtitle">${esc(recordingShortcut ? t('Press the new shortcut. Esc cancels.') : t('Opens and closes the panel from any app'))}</span></span>
    <kbd class="shortcut${recordingShortcut ? ' recording' : ''}">${esc(recordingShortcut ? '…' : shortcutText(s.globalShortcut))}</kbd></div>
    <div class="row indent"><span class="spacer"></span>
      ${s.globalShortcut ? `<button type="button" class="pill" ${actionAttrs('setOptions', { globalShortcut: '' })}>${esc(t('Turn off'))}</button>` : ''}
      <button type="button" class="pill" data-ui="recordShortcut">${esc(t('Change'))}</button></div>
    ${s.shortcutFailed && s.globalShortcut ? `<p class="error indent">${esc(t('Another app is using this shortcut. Choose a different one.'))}</p>` : ''}</div>`;
  const keysHelp = `<div class="setting-block small help"><p class="caption">${esc(t('In the list'))}</p>
    <div class="help-grid"><kbd>J</kbd><span>${esc(t('Next'))} · <kbd>K</kbd> ${esc(t('Previous'))}</span>
      <kbd>Enter</kbd><span>${esc(t('Open'))}</span><kbd>E</kbd><span>${esc(t('Mark as read'))}</span>
      <kbd>S</kbd><span>${esc(t('Later'))}</span><kbd>/</kbd><span>${esc(t('Search'))}</span></div></div>`;
  const general = [
    `<div class="setting-line">${icon('refresh', 'row-icon secondary')}<span class="nowrap">${esc(t('Check every'))}</span><span class="spacer"></span>
      ${segmented(t('Check every'), s.refreshChoices.map((minutes) => [minutes, format('%lld min', minutes)]), s.refreshMinutes, (value) => ['setRefreshMinutes', value])}</div>`,
    DIVIDER,
    switchRow({ symbol: 'power', title: t('Open at login'), on: s.launchAtLogin, action: 'setLaunchAtLogin', args: [!s.launchAtLogin] }),
    DIVIDER,
    tray,
  ];
  return settingsSection(t('Account'), account) + settingsSection(t('Appearance'), appearanceSettings(s)) + settingsSection(t('General'), general.join(''))
    + settingsSection(t('Keyboard'), shortcut + DIVIDER + keysHelp);
}

// MARK: - 내 리뷰

/** 내 리뷰 상태별 아이콘·색과 이름(목록 항목과 같은 모양). */
const REVIEW_STYLE = {
  APPROVED: ['reviewApproved', 'Approved'],
  CHANGES_REQUESTED: ['reviewChangesRequested', 'Changes requested'],
  COMMENTED: ['reviewCommented', 'Commented'],
  DISMISSED: ['prClosed', 'Dismissed'],
};

function avatarImage(url) {
  return url && /^https:\/\/avatars\.githubusercontent\.com\//.test(url)
    ? `<img class="avatar" alt="" src="${esc(url)}${url.includes('?') ? '&' : '?'}s=40">`
    : '<span class="avatar placeholder"></span>';
}

/** '내 리뷰'의 한 줄. 누르면 GitHub에서 PR을 연다. */
function reviewRow(pull, { kind, label, time, flag = '', alert = false }) {
  const [symbol, tint] = KIND_STYLE[kind] || ['pullRequest', 'gray'];
  const where = `${pull.repo.split('/').pop()} #${pull.number}`;
  const name = [pull.title, label, pull.author, where, flag].filter(Boolean).join('. ');
  // 제목이 잘리기 쉬워, 줄 어디에 마우스를 올려도 PR 제목이 보이게 한다.
  return `<div class="row-wrap"><button type="button" class="row-item" title="${esc(pull.title)}" aria-label="${esc(name)}" ${actionAttrs('openPullRequest', pull.repo, pull.number)}>
      <span class="kind-badge tint-${tint}">${icon(symbol, '', { still: true })}</span>
      <span class="row-text">
        <span class="context"><span class="repo">${esc(pull.repo.split('/').pop())}</span><span class="target">#${pull.number}</span>
          <span class="spacer"></span><span class="time" data-time="${esc(time)}">${esc(relative(time))}</span></span>
        <span class="title" dir="auto">${esc(pull.title)}</span>
        <span class="meta"><span class="kind tint-${tint}">${esc(label)}</span><span class="tertiary">·</span>${avatarImage(pull.avatar)}<span class="actor">${esc(pull.author)}</span>
          <span class="spacer"></span>${flag ? `<span class="review-flag${alert ? ' alert' : ''}" title="${esc(flag)}">${alert ? icon('arrowUp') : ''}<span class="flag-text">${esc(flag)}</span></span>` : ''}</span>
      </span></button></div>`;
}

function reviewSection(id, title, count, rows, emptyText) {
  return `<section data-section="${id}"><div class="section-header"><span class="secondary" role="heading" aria-level="3">${esc(title)}</span>
    <span class="section-count">${count}</span></div>
    ${count ? rows : `<p class="secondary small review-empty">${esc(emptyText)}</p>`}</section>`;
}

/** 리뷰할 수 있는 열린 PR과 내가 리뷰한 PR. 이미 읽는 자료로만 만들어 API를 더 쓰지 않는다. */
function renderReviews() {
  const { reviewable, reviewed } = view.reviews;
  const toReview = reviewable.map((pull) => reviewRow(pull, pull.requested
    ? { kind: 'reviewRequested', label: t('Review requested'), time: pull.updatedAt }
    : { kind: 'prOpened', label: t('Not reviewed yet'), time: pull.updatedAt })).join('');
  const done = reviewed.map((review) => {
    const [kind, label] = REVIEW_STYLE[review.state] || REVIEW_STYLE.COMMENTED;
    const flag = review.newCommits ? t('New commits') : review.closedAs === 'merged' ? t('Merged') : review.closedAs === 'closed' ? t('Closed') : '';
    return reviewRow(review, { kind, label: t(label), time: review.at, flag, alert: review.newCommits });
  }).join('');
  return `
    <div class="list" id="reviewsList">
      ${reviewSection('reviewable', t('Pull requests you can review'), reviewable.length, toReview, t('Nothing to review right now'))}
      ${reviewSection('reviewed', t('Pull requests you reviewed'), reviewed.length, done, t('No reviews in the last 30 days'))}
      <p class="secondary small review-note">${esc(t('From the 30 most recently updated pull requests in each repository GitBell checks.'))}</p>
    </div>`;
}

// MARK: - 고르기 메뉴(저장소·정렬·우클릭)

function optionRow({ title, subtitle = '', detail = '', unread = 0, selected = null, symbol = '', label = '', attrs = '' }) {
  // 고르는 메뉴(저장소·정렬)는 골라진 것을 화면 읽기 프로그램도 알 수 있게 한다.
  const role = selected == null ? 'role="menuitem"' : `role="menuitemradio" aria-checked="${selected}"`;
  const name = label ? `aria-label="${esc(label)}"` : '';
  return `<button type="button" class="option" tabindex="-1" ${role} ${name} ${attrs}>
    ${selected == null ? '' : `<span class="check">${selected ? icon('check') : ''}</span>`}
    ${symbol ? icon(symbol, 'secondary') : ''}
    <span class="option-text"><span>${esc(title)}</span>${subtitle ? `<span class="subtitle">${esc(subtitle)}</span>` : ''}</span>
    <span class="spacer"></span>
    ${unread > 0 ? `<span class="count-badge small">${unread}</span>` : ''}
    ${detail !== '' ? `<span class="secondary">${esc(detail)}</span>` : ''}</button>`;
}

const menus = {
  repoMenu: () => {
    const total = view.repositories.reduce((sum, repo) => sum + repo.count, 0);
    return optionRow({ title: t('All repositories'), detail: total, selected: view.query.repo == null, attrs: actionAttrs('setQuery', { repo: null }) })
      + '<div class="menu-divider"></div><div class="menu-scroll">'
      + view.repositories.map((repo) => optionRow({ title: repo.name, subtitle: repo.repo, detail: repo.count, unread: repo.unreadCount,
        selected: view.query.repo === repo.repo,
        // 숫자 두 개(안 읽음·전체)만 읽히면 뜻을 몰라 이름표에 풀어 쓴다.
        label: [repo.name, repo.repo, format('%lld items', repo.count), repo.unreadCount ? format('%lld unread', repo.unreadCount) : '']
          .filter(Boolean).join(', '),
        attrs: `${actionAttrs('setQuery', { repo: repo.repo })} data-repo-menu="${esc(repo.repo)}"` })).join('')
      + '</div>';
  },
  sortMenu: () => [['newest', 'clock', 'Newest'], ['byRepository', 'folder', 'By repository'], ['unreadFirst', 'circleDot', 'Unread first']]
    .map(([sort, symbol, title]) => optionRow({ title: t(title), symbol, selected: view.query.sort === sort, attrs: actionAttrs('setQuery', { sort }) }))
    .join(''),
  eventMenu: (id) => {
    const event = findEventView(id);
    if (!event) return null;
    const snoozed = view.snoozed.some((item) => item.id === id);
    const current = (view.settings.repoLevels.find((item) => item.repo === event.repo) || {}).level || null;
    const levels = [[null, t('Use my notification setting')], ['all', t('All activity')], ['related', t('Only things about me')], ['off', t('Off')]];
    return [
      optionRow({ title: t('Open in browser'), symbol: 'external', attrs: actionAttrs('open', id) }),
      optionRow({ title: t('Copy link'), symbol: 'link', attrs: actionAttrs('copyLink', id) }),
      '<div class="menu-divider"></div>',
      event.isUnread ? optionRow({ title: t('Mark as read'), symbol: 'checkCircle', attrs: actionAttrs('markRead', id) })
        : optionRow({ title: t('Mark as unread'), symbol: 'circleDot', attrs: actionAttrs('markUnread', id) }),
      snoozed ? optionRow({ title: t('Show now'), symbol: 'undo', attrs: actionAttrs('unsnooze', id) })
        : optionRow({ title: t('Later…'), symbol: 'alarm', attrs: `data-ui="snooze:${esc(id)}"` }),
      optionRow({ title: format('Show only %@', event.repoName), symbol: 'folder', attrs: actionAttrs('setQuery', { repo: event.repo }) }),
      '<div class="menu-divider"></div>',
      `<p class="menu-caption">${esc(format('Notifications for %@', event.repoName))}</p>`,
      ...levels.map(([level, title]) => optionRow({ title, selected: current === level, attrs: actionAttrs('setRepoLevel', event.repo, level) })),
      '<div class="menu-divider"></div>',
      optionRow({ title: format('Hide %@', event.repoName), symbol: 'eyeOff', attrs: actionAttrs('hideRepository', event.repo) }),
    ].join('');
  },
  /** 나중에 보기: 1시간 뒤 · 오늘 오후 6시 · 내일 오전 9시 · 새 활동이 생기면(PR·이슈만). */
  snoozeMenu: (id) => {
    const event = findEventView(id);
    if (!event) return null;
    const choices = [['hour', t('In 1 hour')], ['evening', t('This evening (6 PM)')], ['tomorrow', t('Tomorrow morning (9 AM)')]];
    if (event.threadable) choices.push(['activity', t('When there is new activity')]);
    return `<p class="menu-caption">${esc(t('Remind me'))}</p>`
      + choices.map(([choice, title]) => optionRow({ title, symbol: choice === 'activity' ? 'comment' : 'alarm', attrs: actionAttrs('snooze', id, choice) })).join('');
  },
  repoContextMenu: (repo) => optionRow({ title: t('Hide this repository'), symbol: 'eyeOff', attrs: actionAttrs('hideRepository', repo) }),
};

/** 목록 어디에 있든(맨 위 칸·묶음·나중에) 항목 하나의 화면 자료. */
function findEventView(id) {
  return [...view.waiting.events, ...view.sections.flatMap((section) => section.events), ...view.snoozed].find((e) => e.id === id) || null;
}

function openMenuName() {
  const menu = $('#menu');
  return menu && !menu.hidden ? menu.dataset.menu : null;
}

function openMenu(name, arg, anchor, opener = null) {
  menuOpener = opener;
  menuBuilder = () => menus[name](arg);
  const html = menuBuilder();
  if (html == null) return closeMenu();
  const menu = $('#menu');
  menu.innerHTML = html;
  menu.hidden = false;
  menu.dataset.menu = name;
  // 저장소·정렬 메뉴는 연 단추의 이름(예: '정렬: 최신순')으로 읽힌다.
  const labelledBy = { repoMenu: 'repoMenuButton', sortMenu: 'sortMenuButton' }[name];
  if (labelledBy) menu.setAttribute('aria-labelledby', labelledBy);
  else menu.removeAttribute('aria-labelledby');
  const width = name === 'repoMenu' ? 280 : name === 'sortMenu' ? 200 : name === 'snoozeMenu' ? 220 : 250;
  menu.style.width = `${width}px`;
  const maxLeft = document.documentElement.clientWidth - width - 8;
  const left = Math.max(8, Math.min(anchor.x, maxLeft));
  menu.style.left = `${left}px`;
  menu.style.top = '0px';
  const height = menu.offsetHeight;
  const below = anchor.y;
  const room = document.documentElement.clientHeight - 8;
  menu.style.top = `${Math.max(8, below + height > room ? room - height : below)}px`;
  if (opener && opener.hasAttribute('aria-haspopup')) opener.setAttribute('aria-expanded', 'true');
  // 키보드로도 바로 고를 수 있게 골라진 항목(없으면 첫 항목)에 초점을 둔다.
  // 우클릭 메뉴는 맨 위 항목에(저장소 알림 범위의 골라진 항목이 아니라).
  const chosen = name === 'repoMenu' || name === 'sortMenu' ? menu.querySelector('.option[aria-checked="true"]') : null;
  const first = chosen || menu.querySelector('.option');
  if (first) first.focus();
}

/** 메뉴를 닫는다. returnFocus면 메뉴를 연 버튼으로 초점을 돌려준다(Esc로 닫을 때). */
function closeMenu({ returnFocus = false } = {}) {
  const wasOpen = !$('#menu').hidden;
  menuBuilder = null;
  $('#menu').hidden = true;
  const opener = findAgain(menuOpener);
  menuOpener = null;
  if (opener) {
    if (opener.hasAttribute('aria-expanded')) opener.setAttribute('aria-expanded', 'false');
    if (returnFocus && wasOpen) opener.focus();
  }
}

/** 화면을 다시 그리면 버튼이 새로 만들어지므로, 같은 버튼을 이름표(data-ui·data-event)로 다시 찾는다. */
function findAgain(element) {
  if (!element || element.isConnected) return element;
  if (element.dataset.ui) return document.querySelector(`[data-ui="${CSS.escape(element.dataset.ui)}"]`);
  if (element.dataset.event) return document.querySelector(`[data-event="${CSS.escape(element.dataset.event)}"]`);
  return null;
}

/** 열린 메뉴 안에서 위·아래 화살표, Home·End로 항목을 옮겨 다닌다. */
function moveMenuFocus(key) {
  const options = [...$('#menu').querySelectorAll('.option')];
  if (options.length === 0) return;
  const index = options.indexOf(document.activeElement);
  let next;
  if (key === 'ArrowDown') next = index < 0 ? 0 : (index + 1) % options.length;
  else if (key === 'ArrowUp') next = index <= 0 ? options.length - 1 : index - 1;
  else if (key === 'Home') next = 0;
  else next = options.length - 1;
  options[next].focus();
}

// MARK: - 그리기

/**
 * 다시 그리기 전에 키보드 초점이 있던 버튼을 기억할 이름표.
 * 화면을 innerHTML로 통째로 다시 그려, 그대로 두면 칩을 Enter로 누를 때마다 초점이 사라졌다.
 * data-ui·data-event는 그대로 찾고, 나머지는 같은 동작(data-action) 버튼 중 몇 번째인지로 찾는다.
 */
/**
 * 다시 그리기 전, 키보드 초점이 어디 있었는지 기억한다.
 * 화면은 다시 그릴 때마다 새 버튼으로 바뀌어 초점이 사라지므로, 같은 버튼(또는 그 자리를 대신할 곳)을 찾아 돌려준다.
 */
function focusKey() {
  const element = document.activeElement;
  if (!element || element === document.body || element.closest('#menu')) return null;
  const area = element.closest('#settings') ? 'settings' : element.closest('.list') ? 'list' : 'main';
  const rows = [...document.querySelectorAll('.list .row-item')];
  const key = { area, section: element.closest('section')?.dataset.section ?? null,
    rowIndex: rows.indexOf(element.closest('.row-wrap')?.querySelector('.row-item') ?? null) };
  if (element.id) {
    key.selector = `#${CSS.escape(element.id)}`;
  } else if (element.dataset.ui) {
    key.selector = `[data-ui="${CSS.escape(element.dataset.ui)}"]`;
  } else if (element.classList.contains('row-action') || element.dataset.event) {
    // 줄의 '읽음 표시' 단추는 누르면 사라지므로 그 줄로 초점을 옮긴다.
    const row = element.dataset.event ? element : element.closest('.row-wrap').querySelector('[data-event]');
    if (row) key.selector = `[data-event="${CSS.escape(row.dataset.event)}"]`;
  } else if (element.dataset.action) {
    key.action = element.dataset.action;
    key.index = [...document.querySelectorAll(`[data-action="${CSS.escape(key.action)}"]`)].filter(isShown).indexOf(element);
  }
  return key;
}

/** 화면에 보이는(숨은 화면·[hidden] 안이 아닌) 요소인지. 숨은 버튼에는 초점을 줄 수 없다. */
function isShown(element) {
  return element.isConnected && !element.closest('[hidden]') && element.getClientRects().length > 0;
}

function restoreFocus(key) {
  // 초점 받은 요소가 방금 숨었으면(설정 화면으로 바뀜 등) 브라우저가 아직 그 요소를 activeElement로 둘 수 있어 함께 본다.
  const active = document.activeElement;
  if (!key || (active && active !== document.body && isShown(active))) return;
  const shown = (selector) => [...document.querySelectorAll(selector)].filter(isShown);
  let element = null;
  if (key.selector) element = shown(key.selector)[0];
  else if (key.action) element = shown(`[data-action="${CSS.escape(key.action)}"]`)[key.index];
  // 그 버튼이 사라졌으면(읽음 표시 뒤 '모두 읽음', 설정 열기·닫기, 저장소 숨기기 등) 가까운 자리로 옮긴다.
  if (!element) element = fallbackFocus(key, shown);
  // 스크롤은 listAnchor가 맞춰 두었으니 초점을 옮기며 목록을 움직이지 않는다.
  if (element) element.focus({ preventScroll: true });
}

function fallbackFocus(key, shown) {
  // 설정을 열었으면 '뒤로', 닫았으면 위쪽의 '설정' 단추로.
  if (view.showingSettings) return shown('#settings .settings-header button')[0];
  if (view.showingReviews) return shown('.chip[data-action="setShowingReviews"]')[0];
  // 검색칸을 닫았으면 검색 단추로.
  if (key.selector === '#searchInput') return shown('[data-ui="toggleSearch"]')[0];
  if (key.area === 'settings') return shown('#header [data-action="setShowingSettings"]')[0];
  const rows = shown('.list .row-item');
  if (key.area === 'list' && rows.length) {
    const inSection = key.section ? shown(`section[data-section="${CSS.escape(key.section)}"] .row-item`)[0] : null;
    return inSection || rows[Math.min(Math.max(key.rowIndex, 0), rows.length - 1)];
  }
  return rows[0] || shown('#header button')[0];
}

/**
 * 다시 그리기 전 목록의 스크롤 위치를 기억한다.
 * 픽셀값만 기억하면 위에 새 항목이 쌓일 때 보던 항목이 아래로 밀린다.
 * 맨 위였으면 맨 위를(새 항목이 바로 보인다), 아니면 맨 위에 보이던 항목과 그 위치를 기억한다.
 */
function listAnchor() {
  const list = $('#list');
  if (!list || list.scrollTop <= 2) return null;
  const top = list.getBoundingClientRect().top;
  const row = [...list.querySelectorAll('.row-item')].find((item) => item.getBoundingClientRect().bottom > top);
  return { scrollTop: list.scrollTop, id: row?.dataset.event, offset: row ? row.getBoundingClientRect().top - top : 0 };
}

function restoreListAnchor(anchor) {
  const list = $('#list');
  if (!list || !anchor) return;
  list.scrollTop = anchor.scrollTop;
  const row = anchor.id && list.querySelector(`.row-item[data-event="${CSS.escape(anchor.id)}"]`);
  if (row) list.scrollTop += row.getBoundingClientRect().top - list.getBoundingClientRect().top - anchor.offset;
}

/** 종류 칩 줄이 패널 폭을 넘치면 아이콘을 빼고 글자만 남긴다. 한국어는 아이콘까지 들어간다. */
function fitFilterChips() {
  const row = document.querySelector('.filters > .row');
  if (!row) return;
  row.classList.remove('compact');
  if (row.scrollWidth > row.clientWidth) row.classList.add('compact');
}

/** '마지막으로 본 뒤' 줄이 한 줄을 넘치면 제목을 '새 소식 N개'로 줄이고, 그래도 넘치면 수가 적은 칩부터 숨긴다. */
function fitSinceBar() {
  const bar = document.querySelector('.since-bar');
  if (!bar) return;
  const overflows = () => bar.scrollWidth > bar.clientWidth;
  if (!overflows()) return;
  const title = bar.querySelector('.since-title');
  title.title = title.textContent;
  title.textContent = title.dataset.short;
  const chips = [...bar.querySelectorAll('.since-chip')]
    .sort((a, b) => Number(a.querySelector('strong').textContent) - Number(b.querySelector('strong').textContent));
  for (const chip of chips) {
    if (!overflows()) break;
    chip.hidden = true;
  }
}

/** 화면 읽기 프로그램에 마지막으로 알린 상태. 같은 내용을 다시 그릴 때마다 되풀이해 알리지 않는다. */
let announced = { problem: null, undo: null, search: '' };
let searchAnnounceTimer = null;

/**
 * 되돌리기·문제·복사처럼 새로 생긴 상태를 #announcer(늘 그 자리에 있는 알림 자리)로 알린다.
 * 띠 자체에 role=status를 두면 다시 그릴 때마다 새로 생긴 알림 자리라 읽지 않거나 되풀이해 읽는다.
 */
function announceChanges() {
  const messages = [];
  if (view.problemMessage && view.problemMessage !== announced.problem) messages.push(view.problemMessage);
  // 같은 문구라도 새로 생긴 되돌리기(stamp가 다름)면 다시 알린다.
  const undo = view.readUndo ? view.readUndo.stamp : null;
  if (undo != null && undo !== announced.undo) messages.push(view.readUndo.text);
  const search = view.query.search || '';
  if (search !== announced.search) {
    // 검색 결과 수는 글자를 다 친 뒤 한 번만 알린다.
    clearTimeout(searchAnnounceTimer);
    if (search.trim()) {
      searchAnnounceTimer = setTimeout(() => { $('#announcer').textContent = format('%lld items', view.visibleCount); }, 700);
    }
  }
  announced = { problem: view.problemMessage, undo, search };
  if (messages.length) $('#announcer').textContent = messages.join(' ');
}

function render() {
  if (!view) return;
  const focused = focusKey();
  const anchor = listAnchor();
  const settingsScroll = $('#settingsScroll');
  const settingsTop = settingsScroll ? settingsScroll.scrollTop : 0;

  const showingReviews = view.showingReviews && !view.showingSettings && view.reviews != null;
  const reviewsList = $('#reviewsList');
  const reviewsTop = reviewsList ? reviewsList.scrollTop : 0;
  document.body.classList.toggle('compact', view.settings.density === 'compact');
  applyTheme(document.documentElement, view.settings, systemAccent);
  $('#main').hidden = view.showingSettings;
  $('#settings').hidden = !view.showingSettings;
  if (view.showingSettings) {
    renderSettings();
    paintSwatches($('#settings'));
    $('#settingsScroll').scrollTop = settingsTop;
  } else if (showingReviews) {
    renderHeader();
    renderSearch(true);
    $('#body').innerHTML = renderFilters(true) + renderReviews() + renderFooter();
    wrapLabels(document.body);
    $('#reviewsList').scrollTop = reviewsTop;
    fitFilterChips();
  } else {
    renderHeader();
    renderSearch();
    $('#body').innerHTML = view.showsOnboarding
      ? renderProblem() + renderOnboarding()
      : renderFilters() + renderProblem() + renderQuiet() + renderSince() + renderList() + renderUndo() + renderUpdate() + renderFooter();
    wrapLabels(document.body);
    restoreListAnchor(anchor);
    fitFilterChips();
    fitSinceBar();
  }
  if (view.showingSettings) wrapLabels(document.body);
  placeTokenField();
  restoreFocus(focused);
  announceChanges();
  if (menuBuilder && !$('#menu').hidden) {
    const html = menuBuilder();
    if (html == null) closeMenu();
    else {
      // 새 자료가 와서 메뉴를 다시 그려도 키보드 초점이 있던 항목을 지킨다.
      const menu = $('#menu');
      const focused = [...menu.querySelectorAll('.option')].indexOf(document.activeElement);
      menu.innerHTML = html;
      if (focused >= 0) menu.querySelectorAll('.option')[focused]?.focus();
    }
  }
  requestAnimationFrame(reportSize);
}

/** 글자를 감싸 위아래 가운데를 맞출 곳: 테두리·바탕이 있는 단추와, 아이콘 옆에 글자를 둔 줄. */
const LABEL_HOSTS = '.count-badge, .chip, .since-chip, .pill, .segment, .tab, .with-icon:not(p), kbd, .shortcut, .bot';
const INLINE_TAG = /^(?:STRONG|B|EM)$/;

/**
 * 맥에서 한국어 화면은 한글 글꼴(Apple SD Gothic Neo)의 위아래 여백이 고르지 않아, 줄 상자 가운데에 두면 글자가
 * 2px쯤 위로 붙어 보였다. 단추 안의 글자를 .tx로 감싸 글꼴 여백 대신 글자 모양(대문자 높이~기준선)으로 가운데를 맞춘다
 * (panel.css의 text-box). 아이콘·점 같은 요소는 그대로 두고, 이어진 글자와 굵은 글씨만 한 덩어리로 감싼다.
 */
function wrapLabels(root) {
  for (const host of root.querySelectorAll(LABEL_HOSTS)) {
    let group = null;
    for (const node of [...host.childNodes]) {
      const inline = node.nodeType === Node.TEXT_NODE || (node.nodeType === Node.ELEMENT_NODE && (INLINE_TAG.test(node.tagName)
        || (node.tagName === 'SPAN' && !node.classList.contains('tx') && !node.children.length && node.textContent.trim())));
      if (!inline) { group = null; continue; }
      if (!group) {
        if (!node.textContent.trim()) continue;
        group = document.createElement('span');
        group.className = 'tx';
        host.insertBefore(group, node);
      }
      group.append(node);
    }
  }
}

function reportSize() {
  bridge.resize(document.body.getBoundingClientRect().height);
}

function setMaxHeight(height) {
  if (height > 0) document.documentElement.style.setProperty('--max-height', `${height}px`);
}

/**
 * 패널을 열어 둔 동안에도 '3분 전' 같은 시간이 바뀌게 한다. 숨은 패널은 고치지 않고 열 때 맞춘다(onShown).
 * force: 패널을 막 열었을 때. 그 순간에는 document.hidden이 아직 true일 수 있다.
 */
/** 패널이 숨어 있는지. 일부 환경(Linux)은 창을 숨겨도 document.hidden이 false라 앱이 따로 알려 준다(onHidden). */
let panelHidden = false;

function refreshTimes(force = false) {
  // 숨은 패널의 시각은 고치지 않는다. 열 때 다시 맞춘다(onShown).
  if (!force && (document.hidden || panelHidden)) return;
  for (const element of document.querySelectorAll('[data-time]')) element.textContent = relative(element.dataset.time);
}

// MARK: - 입력

function toggleSearch(force) {
  // 내 리뷰를 보는 동안은 검색칸이 숨어 있다. 검색을 누르면 알림 목록으로 돌아가 검색칸을 연다(setShowingSearch).
  const on = force == null ? view.showingReviews || !view.showingSearch : force;
  bridge.action('setShowingSearch', on);
  if (on) {
    // 검색칸은 주 프로세스가 보낸 화면 자료로 다시 그리기 전까지 숨어 있어 초점을 받지 못한다.
    // Ctrl+F 뒤 바로 친 글자를 잃지 않게 칸을 먼저 보이고 바로 초점을 준다.
    $('#searchBox').hidden = false;
    $('#searchInput').focus();
  } else {
    clearTimeout(searchTimer);
    $('#searchInput').value = '';
  }
}

/**
 * 마우스를 누른 버튼과 그 이름표(data-action·data-args 또는 data-ui).
 * 누르고 떼는 사이에 화면 자료가 와서 다시 그려지면(앞 동작의 결과, 확인 결과 등) 누른 버튼이 새 버튼으로 바뀐다.
 * 그러면 브라우저는 클릭을 보내지 않아 누른 것이 사라진다. 그때는 뗀 자리의 버튼이 같은 동작이면 그 버튼을 누른 것으로 본다.
 */
let pressed = null;
const actionKey = (element) => (element
  ? `${element.dataset.ui || ''}|${element.dataset.action || ''}|${element.dataset.args || ''}|${element.dataset.event || ''}` : null);

document.addEventListener('pointerdown', (event) => {
  // 마우스로 조작하는 중에는 초점을 옮겨도 고리를 그리지 않는다(.pointer-nav). 키를 누르면 다시 보인다.
  document.documentElement.classList.add('pointer-nav');
  if (event.button !== 0) { pressed = null; return; }
  const element = event.target.closest('[data-action], [data-ui]');
  pressed = element ? { element, key: actionKey(element) } : null;
});

document.addEventListener('pointerup', (event) => {
  const before = pressed;
  pressed = null;
  if (!before || before.element.isConnected) return;
  const under = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-action], [data-ui]');
  if (under && actionKey(under) === before.key) activate(under, event);
});

document.addEventListener('click', (event) => {
  const target = event.target.closest('[data-action], [data-ui]');
  if (!target) {
    if (!event.target.closest('#menu')) closeMenu();
    return;
  }
  activate(target, event);
});

/** 버튼 하나를 누른 것으로 처리한다(click, 또는 다시 그려진 뒤의 pointerup). */
function activate(target, event) {
  const insideMenu = event.target.closest('#menu') || target.closest('#menu');
  if (target.dataset.ui) {
    const ui = target.dataset.ui;
    if (ui === 'toggleSearch') toggleSearch();
    if (ui === 'repoMenu' || ui === 'sortMenu') {
      if (!$('#menu').hidden && $('#menu').dataset.menu === ui) return closeMenu();
      const rect = target.getBoundingClientRect();
      openMenu(ui, null, { x: rect.left, y: rect.bottom + 4 }, target);
    }
    if (ui.startsWith('snooze:')) openSnoozeMenu(ui.slice(7), target);
    if (ui.startsWith('tab:')) { settingsTab = ui.slice(4); render(); }
    if (ui === 'toggleSnoozed') { snoozedOpen = !snoozedOpen; render(); }
    if (ui === 'toggleGroups') { groupsOpen = !groupsOpen; render(); }
    if (ui === 'saveView') { namingView = ''; render(); $('#viewName')?.focus(); }
    if (ui === 'saveViewConfirm') saveNamedView();
    if (ui === 'recordShortcut') { recordingShortcut = true; render(); }
    return;
  }
  const args = JSON.parse(target.dataset.args || '[]');
  if (insideMenu) closeMenu({ returnFocus: true });
  bridge.action(target.dataset.action, ...args);
}

/** '나중에' 메뉴를 그 항목(또는 단추) 아래에 연다. 우클릭 메뉴 안에서 고르면 그 자리에 바꿔 연다. */
function openSnoozeMenu(id, target) {
  const fromMenu = target.closest('#menu');
  const anchorElement = fromMenu ? $('#menu') : target;
  const rect = anchorElement.getBoundingClientRect();
  const row = document.querySelector(`[data-event="${CSS.escape(id)}"]`);
  openMenu('snoozeMenu', id, fromMenu ? { x: rect.left, y: rect.top } : { x: rect.right - 220, y: rect.bottom + 2 }, fromMenu ? row : target);
}

function saveNamedView() {
  const name = ($('#viewName')?.value || namingView || '').trim();
  namingView = null;
  if (name) bridge.action('saveView', name);
  else render();
}

/** 항목(또는 저장소 메뉴의 저장소)의 우클릭 메뉴를 연다. point가 없으면 그 항목 바로 아래에 연다. */
function openContextMenu(target, point = null) {
  const row = target.closest('[data-event]');
  const repo = target.closest('[data-repo-menu]');
  const source = row || repo;
  if (!source) return false;
  let anchor = point;
  if (!anchor) {
    const rect = source.getBoundingClientRect();
    anchor = { x: rect.left + 24, y: rect.bottom - 4 };
  }
  // 저장소 메뉴 안에서 연 메뉴는 원래 메뉴를 대신하므로 초점을 돌려줄 곳이 없다.
  if (row) openMenu('eventMenu', row.dataset.event, anchor, row);
  else openMenu('repoContextMenu', repo.dataset.repoMenu, anchor, null);
  return true;
}

document.addEventListener('contextmenu', (event) => {
  event.preventDefault();
  // 키보드로 연 경우(Windows의 메뉴 키 등)는 마우스 위치가 (0, 0)이라 항목 아래에 연다.
  const fromKeyboard = event.clientX === 0 && event.clientY === 0;
  openContextMenu(event.target, fromKeyboard ? null : { x: event.clientX, y: event.clientY });
});

document.addEventListener('keydown', () => document.documentElement.classList.remove('pointer-nav'), true);

document.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (recordingShortcut) {
    event.preventDefault();
    recordShortcut(event);
    return;
  }
  if (event.target.id === 'viewName') {
    if (event.key === 'Enter') { event.preventDefault(); saveNamedView(); }
    if (event.key === 'Escape') { event.preventDefault(); namingView = null; render(); }
    return;
  }
  // Shift+F10·메뉴 키: 초점이 있는 항목의 우클릭 메뉴(키보드만 쓰는 사람용). 이미 열린 메뉴 안에서는 무시한다.
  if ((event.key === 'F10' && event.shiftKey) || event.key === 'ContextMenu') {
    if (!event.target.closest('#menu') && openContextMenu(event.target)) event.preventDefault();
    return;
  }
  if ((platform === 'darwin' ? event.metaKey : event.ctrlKey) && !event.altKey && !event.shiftKey) {
    if (key === 'f' && !view.showingSettings && !view.showsOnboarding) { event.preventDefault(); toggleSearch(); }
    if (key === 'r') { event.preventDefault(); bridge.action('refresh'); }
    if (key === ',') { event.preventDefault(); bridge.action('setShowingSettings', true); }
    // 검색창 안의 Ctrl+Z는 글자 되돌리기로 둔다.
    if (key === 'z' && view.readUndo && !event.target.closest('input')) { event.preventDefault(); bridge.action('undoMarkRead'); }
    return;
  }
  if (!$('#menu').hidden) {
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      moveMenuFocus(event.key);
      return;
    }
    // Tab으로 메뉴 밖으로 나가면 메뉴를 닫는다(열린 채 초점만 빠져나가지 않게).
    if (event.key === 'Tab') closeMenu({ returnFocus: true });
  }
  if (listShortcut(event, key)) return;
  if (event.key === 'Escape') {
    if (!$('#menu').hidden) closeMenu({ returnFocus: true });
    // 설정 화면이나 내 리뷰가 보이면 그 뒤에 숨은 검색칸보다 먼저 닫는다(내 리뷰는 알림 목록으로 돌아간다).
    else if (view.showingSettings) bridge.action('setShowingSettings', false);
    else if (view.showingReviews) bridge.action('setShowingReviews', false);
    else if (view.showingSearch) toggleSearch(false);
    else bridge.action('hidePanel');
  }
});

/**
 * 목록 단축키: J/K·↑/↓ 옮기기, E 읽음, S 나중에, / 검색. 글을 쓰는 중이나 메뉴·설정·내 리뷰를 볼 때는 쓰지 않는다.
 * ↑/↓는 목록 항목에 초점이 있을 때만 쓴다(칩·메뉴의 화살표를 빼앗지 않게).
 * @returns {boolean} 처리했는지
 */
function listShortcut(event, key) {
  if (event.ctrlKey || event.metaKey || event.altKey || event.target.closest('input, textarea') || !$('#menu').hidden) return false;
  if (view.showingSettings || view.showingReviews || view.showsOnboarding) return false;
  const rows = [...document.querySelectorAll('.list .row-item')];
  const current = event.target.closest('.row-wrap')?.querySelector('.row-item') || null;
  const onRow = rows.includes(current);
  let step = 0;
  if (key === 'j' || (event.key === 'ArrowDown' && onRow)) step = 1;
  if (key === 'k' || (event.key === 'ArrowUp' && onRow)) step = -1;
  if (step) {
    event.preventDefault();
    if (rows.length === 0) return true;
    const index = rows.indexOf(current);
    const next = rows[index < 0 ? (step > 0 ? 0 : rows.length - 1) : Math.min(Math.max(index + step, 0), rows.length - 1)];
    next.focus();
    next.scrollIntoView({ block: 'nearest' });
    return true;
  }
  if (key === '/') {
    event.preventDefault();
    toggleSearch(true);
    return true;
  }
  if (!onRow) return false;
  const id = current.dataset.event;
  if (key === 'e') {
    event.preventDefault();
    const item = findEventView(id);
    if (item) bridge.action(item.isUnread ? 'markRead' : 'markUnread', id);
    return true;
  }
  if (key === 's' && !view.snoozed.some((item) => item.id === id)) {
    event.preventDefault();
    openSnoozeMenu(id, current);
    return true;
  }
  return false;
}

/** 전역 단축키 녹화: 수식 키(Ctrl·⌘·Alt·Shift) 하나 이상 + 글자·숫자·F키. Esc는 취소. */
function recordShortcut(event) {
  if (event.key === 'Escape') {
    recordingShortcut = false;
    return render();
  }
  const code = event.code || '';
  let main = null;
  if (/^Key[A-Z]$/.test(code)) main = code.slice(3);
  else if (/^Digit\d$/.test(code)) main = code.slice(5);
  else if (/^F([1-9]|1[0-2])$/.test(code)) main = code;
  const modifiers = [];
  if (event.ctrlKey || event.metaKey) modifiers.push('CommandOrControl');
  if (event.altKey) modifiers.push('Alt');
  if (event.shiftKey) modifiers.push('Shift');
  if (!main || modifiers.length === 0) return;
  recordingShortcut = false;
  bridge.action('setOptions', { globalShortcut: [...modifiers, main].join('+') });
}

/** 'CommandOrControl+Shift+G' → macOS '⌘⇧G', 그 밖 'Ctrl+Shift+G'. */
function shortcutText(accelerator) {
  if (!accelerator) return t('Off');
  const parts = accelerator.split('+');
  if (platform === 'darwin') {
    const mac = { CommandOrControl: '⌘', Alt: '⌥', Shift: '⇧' };
    return parts.map((part) => mac[part] || part).join('');
  }
  return parts.map((part) => (part === 'CommandOrControl' ? 'Ctrl' : part)).join('+');
}

// 설정의 시각 칸(알림 받을 시간·하루 요약)은 다 고른 뒤(change) 저장한다.
document.addEventListener('change', (event) => {
  const input = event.target.closest('[data-pref]');
  if (!input || !/^\d{2}:\d{2}$/.test(input.value)) return;
  const n = view.settings.notificationPrefs;
  if (input.dataset.pref === 'quietStart') bridge.action('setNotificationPrefs', { quietHours: { ...n.quietHours, start: input.value } });
  if (input.dataset.pref === 'quietEnd') bridge.action('setNotificationPrefs', { quietHours: { ...n.quietHours, end: input.value } });
  if (input.dataset.pref === 'digestTime') bridge.action('setNotificationPrefs', { digest: { ...n.digest, time: input.value } });
});

document.addEventListener('input', (event) => {
  if (event.target.id === 'viewName') namingView = event.target.value;
});

// 글자마다(한글은 조합 중에도) 목록 전체를 다시 그리면 입력이 버벅여서, 치기를 잠깐 멈췄을 때 한 번만 보낸다.
let searchTimer = null;
$('#searchInput').addEventListener('input', (event) => {
  $('#searchClear').hidden = event.target.value === '';
  const search = event.target.value;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => bridge.action('setQuery', { search }), 150);
});
$('#searchClear').addEventListener('click', () => {
  clearTimeout(searchTimer);
  $('#searchInput').value = '';
  $('#searchInput').focus();
  bridge.action('setQuery', { search: '' });
});

// 포인트 색의 '다른 색': 색 고르기 창을 닫을 때(change) 한 번 저장한다(끄는 동안 바뀔 때마다 저장하지 않게).
document.addEventListener('change', (event) => {
  if (event.target.id === 'accentInput') bridge.action('setOptions', { accent: event.target.value });
});

// MARK: - 시작

async function start() {
  const init = await bridge.init();
  strings = init.strings || {};
  singular = init.singular || {};
  locale = init.locale || 'en-US';
  platform = init.platform || platform;
  document.documentElement.lang = locale.slice(0, 2);
  systemAccent = init.accent || null;
  setMaxHeight(init.maxHeight);
  $('#searchIcon').innerHTML = icon('search');
  $('#searchClear').innerHTML = icon('x');
  $('#searchInput').placeholder = t('Search title, repository, person, #number');
  // 자리표시 글은 이름이 아니라서 화면 읽기용 이름을 따로 준다.
  $('#searchInput').setAttribute('aria-label', t('Search activity'));
  $('#searchClear').setAttribute('aria-label', t('Clear search'));
  $('#searchClear').title = t('Clear search');
  view = init.view;
  render();
  bridge.onView((next) => {
    view = next;
    render();
  });
  bridge.onDrawTray((request) => bridge.sendTrayImage(drawTrayIcons($('#trayCanvas'), request)));
  bridge.onShown((maxHeight) => {
    panelHidden = false;
    document.documentElement.classList.remove('panel-hidden');
    setMaxHeight(maxHeight);
    // 패널을 열 때마다 목록 맨 위(가장 새 항목)부터 보인다. 패널은 닫아도 화면을 버리지 않아,
    // 그대로 두면 지난번 스크롤 위치에 머물러 그 사이 쌓인 새 항목을 보려면 다시 올려야 한다.
    const list = $('#list');
    if (list) list.scrollTop = 0;
    refreshTimes(true);
    // 지난번에 남은 초점(검색을 Esc로 닫으면 돋보기 단추로 돌아간다)은 지워, 열 때 단추가 골라진 것처럼 보이지 않게 한다.
    if (view.showingSearch) $('#searchInput').focus();
    else document.activeElement?.blur();
  });
  // 숨은 동안에는 도는 아이콘(확인 중)을 멈춘다. 확인이 끝났다는 화면 자료는 패널이 숨어 있으면 오지 않아 계속 돌았다.
  bridge.onHidden(() => {
    panelHidden = true;
    document.documentElement.classList.add('panel-hidden');
  });
  setInterval(() => refreshTimes(), 30000);
  // 인터넷이 다시 연결되면 앱이 바로 확인한다(끊긴 동안에는 확인을 건너뛴다).
  window.addEventListener('online', () => bridge.action('networkOnline'));
  new ResizeObserver(reportSize).observe(document.body);
}

start();
