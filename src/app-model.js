// 화면이 보는 앱 상태. 주기적으로 GitHub을 확인하고, 상태를 저장하고, 알림을 보낸다.
// Electron에 기대지 않도록 저장·토큰·알림·시스템 기능은 밖에서 넣어 준다(테스트에서는 가짜를 넣는다).
'use strict';

const WatchState = require('./core/watch-state');
const Query = require('./core/activity-query');
const Prefs = require('./core/preferences');
const Poller = require('./core/poller');
const Attention = require('./core/attention');
const Snooze = require('./core/snooze');
const MyReviews = require('./core/my-reviews');
const { categoryOf, repoName, EventKind } = require('./core/models');

/** 활동 종류 전체(검색용 화면 이름을 만들 때 쓴다). */
const KINDS = Object.values(EventKind);
const { isBot } = require('./core/event-builder');

const REFRESH_CHOICES = [1, 2, 5, 10, 15];
/** 패널을 열고 닫는 전역 단축키 기본값(Electron accelerator). 빈 문자열이면 쓰지 않는다. */
const DEFAULT_SHORTCUT = 'CommandOrControl+Shift+G';
/** 저장할 수 있는 보기 수. */
const MAX_VIEWS = 8;
/** 알림을 쉬는 동안 기억해 두는 항목 수(기록 크기와 같다). */
const MAX_MISSED = 150;
/** 여러 항목을 읽음으로 바꾼 뒤 '되돌리기'를 보이는 시간. */
const UNDO_MS = 8000;
/** 새 버전 확인 간격(분). 확인 주기(1·2·5·10·15분)로 나누어떨어져야 정확히 1시간마다 확인한다. */
const UPDATE_CHECK_MINUTES = 60;
/** 새 버전 띠에서 '나중에'를 누르면 다시 보이기까지의 시간. */
const UPDATE_POSTPONE_MS = 24 * 60 * 60 * 1000;
/** GitHub CLI로 로그인하는 명령(연결 안내에서 복사한다). */
const CLI_LOGIN_COMMAND = 'gh auth login';
/** 찾은 토큰을 다시 찾지 않고 쓰는 시간(currentToken). */
const TOKEN_REUSE_MS = 30 * 60 * 1000;
/** 확인 시각만 바뀐 상태도 이만큼 지나면 저장한다. */
const CHECKED_SAVE_MS = 30 * 60 * 1000;
const URLS = Object.freeze({
  notifications: 'https://github.com/notifications',
  tokenCreation: 'https://github.com/settings/tokens/new?scopes=repo,notifications,read:org&description=GitBell',
  project: 'https://github.com/kgyujin/gitbell',
  releases: 'https://github.com/kgyujin/gitbell/releases/latest',
});

function defaultSettings() {
  return {
    refreshMinutes: 1,
    includeOwnActivity: false,
    showsCountInTray: true,
    notificationPrefs: Prefs.notificationPreferences(),
    display: Prefs.displayPreferences(),
    query: { category: null, repo: null, unreadOnly: false, mineOnly: false, sort: Query.SortMode.newest },
    /** 시스템 알림으로 이미 알린 새 버전. 같은 버전은 한 번만 알린다. */
    notifiedUpdate: null,
    /** '나중에'로 미룬 새 버전 {version, until}. 더 새 버전이 나오면 바로 다시 보인다. */
    postponedUpdate: null,
    /** 목록 밀도: 'comfortable'(넉넉하게) | 'compact'(촘촘하게). */
    density: 'comfortable',
    /** 트레이 숫자가 세는 것: 'all'(모든 안 읽음) | 'needsMe'(나를 기다리는 일). */
    badgeCount: 'all',
    globalShortcut: DEFAULT_SHORTCUT,
    /** '나를 기다리는 일' 칸을 접었는지. */
    pinnedCollapsed: false,
    /** 저장한 보기 [{id, name, query: {category, repo, unreadOnly, mineOnly}, search}]. */
    savedViews: [],
  };
}

/** '나중에'로 미룬 새 버전. 모양이 다르면 버린다. */
function normalizePostponed(value) {
  return value && typeof value.version === 'string' && Number.isFinite(Date.parse(value.until))
    ? { version: value.version, until: value.until } : null;
}

/** 보기에 저장하는 필터(정렬은 보기와 상관없이 사용자가 고른 대로 둔다). */
function normalizeFilter(value) {
  const query = value && typeof value === 'object' ? value : {};
  return {
    category: ['pullRequests', 'reviews', 'commits'].includes(query.category) ? query.category : null,
    repo: typeof query.repo === 'string' ? query.repo : null,
    unreadOnly: query.unreadOnly === true,
    mineOnly: query.mineOnly === true,
  };
}

function normalizeViews(views) {
  if (!Array.isArray(views)) return [];
  return views.filter((view) => view && typeof view.id === 'string' && typeof view.name === 'string' && view.name.trim())
    .slice(0, MAX_VIEWS)
    .map((view) => ({ id: view.id, name: view.name.trim().slice(0, 40), query: normalizeFilter(view.query),
      search: typeof view.search === 'string' ? view.search.slice(0, 200) : '' }));
}

/** 단축키로 쓸 수 있는 모양인지만 가볍게 본다(실제 등록은 main이 하고, 실패하면 알린다). */
function normalizeShortcut(value) {
  if (value === '') return '';
  return typeof value === 'string' && /^[A-Za-z0-9+]{1,60}$/.test(value) && value.includes('+') ? value : DEFAULT_SHORTCUT;
}

/** 저장된 설정을 읽되, 없거나 모양이 다른 값은 기본값으로 채운다. */
function normalizeSettings(saved) {
  const value = saved && typeof saved === 'object' ? saved : {};
  const defaults = defaultSettings();
  const query = value.query && typeof value.query === 'object' ? value.query : {};
  const oneOf = (candidate, allowed, fallback) => (allowed.includes(candidate) ? candidate : fallback);
  return {
    refreshMinutes: oneOf(value.refreshMinutes, REFRESH_CHOICES, defaults.refreshMinutes),
    includeOwnActivity: value.includeOwnActivity === true,
    showsCountInTray: value.showsCountInTray !== false,
    notificationPrefs: Prefs.notificationPreferences(value.notificationPrefs),
    display: Prefs.displayPreferences(value.display),
    query: {
      category: oneOf(query.category, ['pullRequests', 'reviews', 'commits'], null),
      repo: typeof query.repo === 'string' ? query.repo : null,
      unreadOnly: query.unreadOnly === true,
      mineOnly: query.mineOnly === true,
      sort: oneOf(query.sort, Object.values(Query.SortMode), Query.SortMode.newest),
    },
    notifiedUpdate: typeof value.notifiedUpdate === 'string' ? value.notifiedUpdate : null,
    postponedUpdate: normalizePostponed(value.postponedUpdate),
    density: oneOf(value.density, ['comfortable', 'compact'], defaults.density),
    badgeCount: oneOf(value.badgeCount, ['all', 'needsMe'], defaults.badgeCount),
    globalShortcut: normalizeShortcut(value.globalShortcut),
    pinnedCollapsed: value.pinnedCollapsed === true,
    savedViews: normalizeViews(value.savedViews),
  };
}

class AppModel {
  /**
   * @param {object} deps
   * @param {{loadState(): any, saveState(s): void, loadSettings(): any, saveSettings(s): void}} deps.store
   * @param {{resolve(): Promise<{value: string, source: 'saved'|'githubCLI'}|null>, save(t: string): boolean, remove(): void, hasCLI?(): Promise<boolean>}} deps.tokens
   * @param {(token: string) => {get(path: string): Promise<any>}} deps.createAPI
   * @param {{post(events: object[], playsSound: boolean): void, postTest(playsSound: boolean): void,
   *   postUpdate(version: string, playsSound: boolean): void,
   *   postSummary?(summary: {title: string, body: string}, playsSound: boolean): void,
   *   dismiss?(ids: string[], includeSummaries: boolean): void}} deps.notifier
   * @param {{openURL(url: string): void, copyText(text: string): void, getLaunchAtLogin(): boolean,
   *          setLaunchAtLogin(on: boolean): void, openNotificationSettings(): void, quit(): void}} deps.system
   * @param {ReturnType<import('./l10n').createL10n>} deps.l10n
   * @param {string} deps.version
   * @param {() => Promise<string|null>} [deps.fetchLatestVersion]
   * @param {{canInstall(): boolean, install(version: string, onProgress: (percent: number) => void): Promise<void>}} [deps.updater]
   *   앱 안에서 업데이트한다. 없거나 바꿀 수 없는 설치본이면 내려받기 페이지를 연다.
   * @param {() => string} [deps.now]  ISO 시각
   * @param {() => boolean} [deps.isOnline]  인터넷에 연결돼 있는지. false면 확인을 건너뛴다.
   */
  constructor(deps) {
    this.deps = { now: () => new Date().toISOString(), fetchLatestVersion: async () => null, isOnline: () => true, ...deps };
    this.l10n = deps.l10n;
    this.listeners = new Set();
    this.state = WatchState.migrated(this.deps.store.loadState());
    this.settings = normalizeSettings(this.deps.store.loadSettings());
    // '내 PR' 칩은 '내 리뷰' 칩으로 바뀌었다. 예전에 켜 둔 채면 끌 칩이 없어 목록이 몰래 줄어 있으니 켤 때 끈다
    // (검색어 is:mine과 저장한 보기로는 계속 쓸 수 있다).
    this.settings.query.mineOnly = false;
    this.search = '';
    this.isRefreshing = false;
    this.problem = null;
    this.tokenSource = null;
    /** GitHub CLI가 설치돼 있는지. 토큰을 찾지 못했을 때만 본다(연결 안내용). */
    this.hasCLI = false;
    this.availableUpdate = null;
    /** 앱 안 업데이트 진행: 'idle' | 'downloading' | 'installing' | 'failed'. */
    this.updateProgress = { phase: 'idle', percent: 0 };
    /** 지금 받고 있는 버전. 받는 동안 더 새 버전이 나와도 띠에는 받고 있는 버전을 보인다. */
    this.updatingVersion = null;
    this.showingSettings = false;
    this.showingReviews = false;
    this.showingSearch = false;
    this.tokenSaveFailed = false;
    /** 방금 여러 항목을 읽음으로 바꾼 기록(되돌리기용). */
    this.readUndo = null;
    this.timer = null;
    this.demo = false;
    /** 확인 반복의 세대. 간격을 바꾸면 올라가고, 예전 반복은 다음 확인을 잡지 않고 끝난다. */
    this.loopGeneration = 0;
    /** 계정(토큰)의 세대. 새로고침 도중 토큰이 바뀌면 그 결과를 버린다. */
    this.accountGeneration = 0;
    this.refreshAgain = false;
    /** 기억해 둔 토큰 {token, foundAt}(currentToken). */
    this.cachedToken = null;
    /** 지난 확인에 쓴 토큰. 바뀌면 같은 계정인지 확인한다(refreshOnce). */
    this.lastTokenValue = null;
    /** 마지막으로 새 버전을 확인한 시각(ms). */
    this.lastUpdateCheck = 0;
  }

  onChange(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit() {
    for (const listener of this.listeners) listener();
  }

  // MARK: 시작·확인 주기

  start() {
    this.restartLoop();
  }

  stop() {
    this.loopGeneration += 1;
    clearTimeout(this.timer);
    this.timer = null;
  }

  /** GitHub에 요청하지 않고 가상 자료만 보여 준다. 저장도 하지 않는다. */
  loadDemo(state) {
    this.demo = true;
    this.state = state;
    this.tokenSource = 'githubCLI';
    this.settings = defaultSettings();
    this.emit();
  }

  restartLoop() {
    this.stop();
    if (this.demo) return;
    const generation = this.loopGeneration;
    const tick = async () => {
      this.timer = null;
      try {
        await this.refresh();
        // 새 버전은 첫 확인 때와 그 뒤 1시간마다 확인한다(GitHub Releases에 작은 요청 하나라 부담이 없다).
        // 마지막 확인 시각으로 재서, 간격을 바꾸거나 잠자기에서 깨어 반복을 새로 시작해도 1시간 주기가 흐트러지지 않는다.
        if (Date.parse(this.deps.now()) - this.lastUpdateCheck >= UPDATE_CHECK_MINUTES * 60 * 1000) {
          await this.checkForUpdate();
        }
      } catch (error) {
        // 예상하지 못한 오류가 나도 다음 확인은 잡는다(반복이 소리 없이 멈추지 않게).
        console.error('GitBell: check failed', error);
      } finally {
        // 확인하는 동안 간격이 바뀌어 새 반복이 시작됐으면 이 반복은 여기서 끝난다.
        if (generation === this.loopGeneration) this.timer = setTimeout(tick, this.settings.refreshMinutes * 60 * 1000);
      }
    };
    this.timer = setTimeout(tick, 0);
  }

  /**
   * @param {{readAll?: boolean}} options readAll: 사용자가 직접 누른 새로고침(Ctrl+R, 새로고침 단추, 다시 확인).
   *   조용한 저장소도 기다리지 않고 모두 읽는다.
   */
  async refresh({ readAll = false } = {}) {
    if (readAll) this.readAllNext = true;
    if (this.demo) return;
    if (this.isRefreshing) {
      // 토큰을 바꾼 직후처럼 꼭 다시 확인해야 할 때는 지금 확인이 끝난 뒤 한 번 더 한다.
      this.refreshAgain = true;
      return;
    }
    this.isRefreshing = true;
    try {
      this.emit();
      do {
        this.refreshAgain = false;
        await this.refreshOnce();
      } while (this.refreshAgain);
    } finally {
      this.isRefreshing = false;
      this.emit();
    }
  }

  /**
   * 확인할 때마다 토큰 파일을 풀고 gh를 실행하지 않도록 찾은 토큰을 잠시 기억한다.
   * 토큰을 저장·삭제하거나 401을 받으면 지우고, 30분이 지나도 다시 찾는다(gh로 다른 계정에 로그인했을 수 있다).
   */
  async currentToken() {
    const now = Date.parse(this.deps.now());
    if (this.cachedToken && now - this.cachedToken.foundAt < TOKEN_REUSE_MS) return this.cachedToken.token;
    const token = await this.deps.tokens.resolve();
    this.cachedToken = token ? { token, foundAt: now } : null;
    return token;
  }

  async refreshOnce() {
    let account = this.accountGeneration;
    // API 한도에 걸렸으면 풀리는 시각까지는 보내지 않는다(보내도 실패하고 2차 한도 위험만 커진다).
    if (this.problem && this.problem.type === 'rateLimited' && this.problem.resetAt
      && Date.parse(this.problem.resetAt) > Date.parse(this.deps.now())) return;
    // 연결이 없으면 요청을 보내지 않는다(어차피 실패하고 배터리만 쓴다). 다시 연결되면 networkOnline이 바로 확인한다.
    if (!this.deps.isOnline()) {
      this.problem = { type: 'network', detail: this.deps.l10n.t('You appear to be offline.') };
      return;
    }
    const usedCachedToken = this.cachedToken != null;
    try {
      const token = await this.currentToken();
      if (!token) {
        const hasCLI = typeof this.deps.tokens.hasCLI === 'function' && await this.deps.tokens.hasCLI();
        if (account !== this.accountGeneration) return;
        this.hasCLI = hasCLI;
        this.tokenSource = null;
        this.problem = { type: 'noToken' };
        return;
      }
      this.tokenSource = token.source;
      const api = this.deps.createAPI(token.value);
      // 다른 계정의 토큰이면(gh auth login·gh auth switch, 새로 넣은 토큰) 앞 계정의 기록을 이어 쓰면
      // 새 계정의 하루치가 모두 새 알림이 되고 내 활동도 거르지 못한다. 그래서 첫 실행처럼 다시 채운다.
      // 앱을 켠 뒤 처음 확인할 때도 확인한다(꺼져 있는 동안 계정을 바꿨을 수 있다). 확인하지 못하면 이번 확인은 멈춘다.
      if (this.lastTokenValue !== token.value && this.state.me) {
        const { login } = await api.get('user');
        if (account !== this.accountGeneration) return;
        if (login !== this.state.me) this.resetAccount();
        account = this.accountGeneration;
      }
      this.lastTokenValue = token.value;
      const unreadBefore = new Set(this.state.history.filter((e) => e.isUnread).map((e) => e.id));
      const readAll = this.readAllNext === true;
      this.readAllNext = false;
      const result = await Poller.refresh(api, this.state,
        { now: this.deps.now(), includeOwn: this.settings.includeOwnActivity, readAll });
      // 확인하는 동안 토큰이 바뀌었으면 예전 계정의 결과라 버린다(곧 다시 확인한다).
      if (account !== this.accountGeneration) return;
      // 새로고침이 도는 동안 사용자가 바꾼 읽음 표시를 지킨다.
      this.state = WatchState.adoptingReadMarks(result.state, this.state);
      // GitHub에서 읽은 PR·이슈의 활동은 GitBell에서도 읽음으로 바꾼다(알림 센터의 알림도 지운다).
      const readOnGitHub = WatchState.applyGitHubReads(this.state, result.newEvents.map((event) => event.id));
      if (readOnGitHub.length && this.deps.notifier.dismiss) this.deps.notifier.dismiss(readOnGitHub, false);
      // 미뤄 둔 항목 중 때가 됐거나 같은 PR에 새 활동이 생긴 것을 다시 안 읽음으로 돌린다.
      const woke = Snooze.wake(this.state, result.newEvents, this.deps.now());
      // 확인 사이에 GitHub에서 이미 읽은 새 활동은 알리지 않는다.
      const stillUnread = this.unreadIds();
      const toNotify = Prefs.eventsToNotify(result.newEvents.filter((event) => stillUnread.has(event.id)),
        this.settings.notificationPrefs, this.settings.display, this.state.me);
      // 정한 때가 되어 돌아온 항목은 알림 범위와 상관없이 알린다(사용자가 직접 부탁한 알림이다).
      this.notify([...toNotify, ...woke.byTime.filter((event) => Prefs.shows(this.settings.display, event))]);
      this.maybeDigest();
      this.saveCheckedState();
      // 기록이 넘쳐 목록에서 빠진 안 읽은 항목의 알림은 알림 센터에서도 지운다(누를 곳이 없는 알림이 남지 않게).
      const kept = new Set(this.state.history.map((e) => e.id));
      const dropped = [...unreadBefore].filter((id) => !kept.has(id));
      if (dropped.length && this.deps.notifier.dismiss) this.deps.notifier.dismiss(dropped, false);
      if (result.failedRepos.length) this.problem = { type: 'partial', repos: result.failedRepos };
      else this.problem = result.notificationsUnavailable ? { type: 'limited' } : null;
    } catch (error) {
      if (account !== this.accountGeneration) return;
      if (error && error.kind === 'unauthorized') {
        this.cachedToken = null;
        // 기억해 둔 토큰이 그사이 바뀌었을 수 있다(gh auth login을 다시 함). 새로 찾아 한 번 더 확인한다.
        if (usedCachedToken) this.refreshAgain = true;
        else this.problem = { type: 'unauthorized' };
      }
      else if (error && error.kind === 'rateLimited') {
        // GitHub의 한도 창은 1시간이다. 이 PC 시계가 틀려 다시 쓸 시각이 아주 멀어 보여도 1시간 넘게 쉬지 않는다.
        const limit = Date.parse(this.deps.now()) + 3600 * 1000;
        const resetAt = error.resetAt ? new Date(Math.min(Date.parse(error.resetAt), limit)).toISOString() : null;
        this.problem = { type: 'rateLimited', resetAt };
      }
      else if (error && error.kind === 'http') this.problem = { type: 'network', detail: `HTTP ${error.status} ${error.message}`.trim() };
      else this.problem = { type: 'network', detail: this.networkDetail(error) };
    }
  }

  /**
   * 새 항목을 알린다. 알림을 쉬는 동안(잠시 끄기·알림 받을 시간 밖)에는 모아 두었다가,
   * 다시 알릴 수 있게 되면 '쉬는 동안 놓친 소식' 요약 알림 하나로 알린다(그사이 읽은 항목은 뺀다).
   * 상태(missedWhileQuiet)는 부른 쪽이 저장한다.
   */
  notify(events) {
    const prefs = this.settings.notificationPrefs;
    const reason = Prefs.quietReason(prefs, this.deps.now());
    if (reason) {
      const urgent = events.filter((event) => Prefs.bypassesQuiet(prefs, reason, event));
      if (urgent.length) this.deps.notifier.post(urgent, prefs.playsSound);
      const held = events.filter((event) => !urgent.includes(event)).map((event) => event.id);
      if (held.length) this.state.missedWhileQuiet = [...new Set([...this.state.missedWhileQuiet, ...held])].slice(-MAX_MISSED);
      return;
    }
    if (this.state.missedWhileQuiet.length) {
      const missed = new Set(this.state.missedWhileQuiet);
      this.state.missedWhileQuiet = [];
      const pending = [...this.waitingCandidates().filter((event) => event.isUnread && missed.has(event.id)),
        ...events.filter((event) => !missed.has(event.id))];
      if (pending.length && this.deps.notifier.postSummary) {
        this.deps.notifier.postSummary({
          title: this.l10n.format('%lld updates while notifications were off', pending.length),
          body: this.l10n.summaryLine(Query.summarize(pending)),
        }, prefs.playsSound);
        return;
      }
    }
    if (events.length) this.deps.notifier.post(events, prefs.playsSound);
  }

  /** 하루 한 번, 정한 시각이 지나면 안 읽은 소식을 요약해 알린다. 잠시 꺼 둔 동안에는 미룬다. 상태는 부른 쪽이 저장한다. */
  maybeDigest() {
    const prefs = this.settings.notificationPrefs;
    const now = this.deps.now();
    if (Prefs.quietReason(prefs, now) === 'paused') return;
    const { due, mark } = Prefs.digestDue(prefs, this.state.digestAt, now);
    if (!mark) return;
    this.state.digestAt = mark;
    const unread = this.waitingCandidates().filter((event) => event.isUnread);
    if (!due || unread.length === 0 || !this.deps.notifier.postSummary) return;
    this.deps.notifier.postSummary({
      title: this.l10n.format('%lld unread updates', unread.length),
      body: this.l10n.summaryLine(Query.summarize(unread)),
    }, prefs.playsSound);
  }

  /**
   * 네트워크 오류를 화면 언어로 풀어 쓴다. Node fetch는 'fetch failed'처럼 영어로만 알려 줘서,
   * 흔한 경우(시간 초과·연결 없음)는 번역한 문구로 바꾼다.
   */
  networkDetail(error) {
    const message = (error && error.message) || String(error);
    const l10n = this.deps.l10n;
    // Node fetch(ENOTFOUND 등)와 OS 네트워크(Chromium, net::ERR_…)의 오류를 모두 알아본다.
    if (/abort|timeout|timed out|ERR_TIMED_OUT|ERR_CONNECTION_TIMED_OUT/i.test(message)) return l10n.t('The request timed out.');
    if (/fetch failed|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ENETUNREACH|EHOSTUNREACH|ERR_(INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|CONNECTION_|NETWORK_|ADDRESS_UNREACHABLE|PROXY_)/i.test(message)) {
      return l10n.t('You appear to be offline.');
    }
    return message;
  }

  /** 인터넷이 다시 연결됐을 때. 연결 문제로 멈춰 있었으면 다음 주기를 기다리지 않고 바로 확인한다. */
  networkOnline() {
    if (this.problem && this.problem.type === 'network' && this.timer) this.restartLoop();
  }

  // MARK: 목록

  /** 목록에 보이는 항목: 숨긴 저장소·봇과 미뤄 둔 항목을 뺀다. */
  visibleHistory() {
    return Prefs.visible(this.settings.display, this.state.history).filter((event) => !this.state.snoozed[event.id]);
  }

  /** 요약·'나를 기다리는 일'이 보는 항목(필터와 상관없이 보이는 항목 전체). */
  waitingCandidates() {
    return this.visibleHistory();
  }

  /** 아래 목록에 그릴 항목: 펼친 '나를 기다리는 일'에 있는 항목은 빼 두 번 보이지 않게 한다. */
  listedHistory(waiting = this.waitingOnMe()) {
    const pinned = new Set(this.settings.pinnedCollapsed ? [] : waiting.map((event) => event.id));
    return this.visibleHistory().filter((event) => !pinned.has(event.id));
  }

  /** 맨 위 '나를 기다리는 일'. 목록 필터를 따른다. */
  waitingOnMe() {
    return Query.filter(this.effectiveQuery(), Attention.waitingOnMe(this.visibleHistory(), this.state));
  }

  effectiveQuery() {
    return { ...this.settings.query, search: this.search, me: this.state.me, kindLabels: this.kindLabels() };
  }

  /** 검색에 쓰는 화면 언어 종류 이름('머지', '승인'으로도 찾게 한다). */
  kindLabels() {
    if (!this.cachedKindLabels) {
      this.cachedKindLabels = Object.fromEntries(KINDS.map((kind) => [kind, this.l10n.kindLabel({ kind })]));
    }
    return this.cachedKindLabels;
  }

  get unreadCount() {
    return Prefs.visibleUnreadCount(this.state, this.settings.display);
  }

  /** 트레이 숫자: 고른 대로 모든 안 읽음 또는 나를 기다리는 일(필터와 상관없이). */
  get badgeNumber() {
    if (this.settings.badgeCount !== 'needsMe') return this.unreadCount;
    return Attention.waitingOnMe(this.visibleHistory(), this.state).length;
  }

  setQuery(patch) {
    const allowed = ['category', 'repo', 'unreadOnly', 'mineOnly', 'sort', 'search'];
    for (const [key, value] of Object.entries(patch || {})) {
      if (!allowed.includes(key)) continue;
      if (key === 'search') {
        this.search = String(value || '');
        // 요약 줄처럼 검색어를 넣어 거르면 검색칸을 보여 무엇으로 걸렀는지 알게 한다.
        if (this.search) this.showingSearch = true;
      }
      else this.settings.query[key] = value;
    }
    this.settings = normalizeSettings(this.settings);
    // 내 리뷰를 보다가 알림 필터를 고르면 그 필터로 알림 목록에 돌아온다.
    if (Object.keys(patch || {}).some((key) => key !== 'search')) this.showingReviews = false;
    // 검색어는 저장하지 않으므로, 글자를 칠 때마다 설정 파일을 다시 쓰지 않는다.
    if (Object.keys(patch || {}).some((key) => key !== 'search')) this.saveSettings();
    this.emit();
  }

  /** 검색어와 필터를 지운다. 정렬 방식은 사용자가 고른 대로 둔다. */
  resetFilters() {
    this.search = '';
    this.showingSearch = false;
    this.settings.query = { ...defaultSettings().query, sort: this.settings.query.sort };
    this.saveSettings();
    this.emit();
  }

  setShowingSearch(on) {
    this.showingSearch = Boolean(on);
    if (!this.showingSearch) this.search = '';
    // 검색은 알림 목록을 거른다. 내 리뷰를 보다가 검색을 열면 알림 목록으로 돌아간다.
    if (this.showingSearch) this.showingReviews = false;
    this.emit();
  }

  setShowingSettings(on) {
    this.showingSettings = Boolean(on);
    // 설정을 열 때 OS에 다시 묻는다(시스템 설정·작업 관리자에서 바꿨을 수 있다).
    if (this.showingSettings) this.launchAtLoginCache = null;
    this.emit();
  }

  setShowingReviews(on) {
    this.showingReviews = Boolean(on);
    this.emit();
  }

  /** '내 리뷰'의 PR을 연다. 두 목록에 있는 PR만 연다(화면에서 임의 주소를 넘기지 못하게). */
  openPullRequest(repo, number) {
    const url = MyReviews.urlFor(this.state, repo, number);
    if (url) this.deps.system.openURL(url);
  }

  findEvent(id) {
    return this.state.history.find((event) => event.id === id);
  }

  open(id) {
    const event = this.findEvent(id);
    if (!event) return;
    this.deps.system.openURL(event.url);
    this.markOpened(id);
  }

  /** 항목(또는 그 알림)을 열었을 때. 같은 PR·이슈의 다른 안 읽은 항목도 함께 읽음이 된다. */
  markOpened(id) {
    const before = this.unreadIds();
    WatchState.markThreadRead(this.state, id);
    this.saveState();
    this.emit();
    this.dismissRead(before);
  }

  /** 지금 안 읽은 항목 id. 읽음으로 바꾼 뒤 알림 센터에서 지울 항목을 가리는 데 쓴다. */
  unreadIds() {
    return new Set(this.state.history.filter((event) => event.isUnread).map((event) => event.id));
  }

  /**
   * GitBell에서 읽은 항목의 알림을 알림 센터에서도 지운다(이미 본 알림이 쌓이지 않게).
   * 보이는 안 읽은 항목이 하나도 없으면 여러 항목을 묶은 요약 알림까지 지운다.
   */
  dismissRead(before, { sync = true } = {}) {
    const after = this.unreadIds();
    const ids = [...before].filter((id) => !after.has(id));
    if (ids.length && this.deps.notifier.dismiss) this.deps.notifier.dismiss(ids, this.unreadCount === 0);
    if (ids.length && sync) this.syncReadsToGitHub(ids);
  }

  /**
   * GitBell에서 읽은 PR·이슈를 GitHub 알림에서도 읽음으로 바꾼다. 그 PR·이슈의 GitBell 활동을 모두 읽었을 때만 바꾼다
   * (WatchState.threadsToMarkRead). 실패해도(권한 없는 토큰, 네트워크) GitBell의 읽음 표시는 그대로 둔다.
   * @returns {Promise<void>} 테스트가 끝나기를 기다릴 수 있게 돌려준다.
   */
  syncReadsToGitHub(ids) {
    if (this.demo) return Promise.resolve();
    const keys = ids.map((id) => this.findEvent(id)).filter(Boolean).map(WatchState.threadKey).filter(Boolean);
    const isShown = (event) => Prefs.shows(this.settings.display, event);
    const targets = WatchState.threadsToMarkRead(this.state, keys, isShown);
    if (targets.length === 0) return Promise.resolve();
    const account = this.accountGeneration;
    this.pendingSync = (async () => {
      const token = await this.currentToken().catch(() => null);
      if (!token) return;
      const api = this.deps.createAPI(token.value);
      for (const { key } of targets) {
        // 요청 사이에 '되돌리기'로 다시 안 읽음이 됐으면 그 스레드는 GitHub에서 읽음으로 바꾸지 않는다.
        const [target] = WatchState.threadsToMarkRead(this.state, [key], isShown);
        if (!target) continue;
        try {
          await api.patch(`notifications/threads/${encodeURIComponent(target.id)}`);
        } catch {
          continue;
        }
        if (account !== this.accountGeneration) return;
        WatchState.markThreadReadOnGitHub(this.state, key, this.deps.now(), isShown);
      }
      this.saveState();
      this.emit();
    })();
    return this.pendingSync;
  }

  /**
   * id가 없으면 모든 항목을 읽음으로 바꾼다(되돌릴 수 있다). 필터·검색과 상관없이, 숨긴 저장소·봇 활동까지 모두다.
   * 보이는 것만 바꾸면 필터를 켜 둔 채 누를 때 나머지가 안 읽음으로 남아 트레이 숫자가 줄지 않고,
   * 숨긴 봇 댓글이 남은 PR은 GitHub 알림도 읽음으로 바뀌지 않았다. 일부만 읽으려면 묶음의 '읽음 표시'를 쓴다.
   */
  markRead(id) {
    if (id == null) return this.markEventsRead(this.state.history);
    const before = this.unreadIds();
    WatchState.markRead(this.state, id);
    this.saveState();
    this.emit();
    this.dismissRead(before);
  }

  /** 저장소 하나의 보이는 항목을 읽음으로 바꾼다. */
  markRepoRead(repo) {
    this.markEventsRead(this.visibleFiltered().filter((event) => event.repo === repo));
  }

  /** 화면의 묶음 하나(날짜·저장소·안 읽음)를 읽음으로 바꾼다. */
  markSectionRead(sectionId) {
    const section = Query.sections(this.effectiveQuery(), this.listedHistory())
      .find((candidate) => Query.sectionID(candidate.key) === sectionId);
    if (section) this.markEventsRead(section.events);
  }

  visibleFiltered() {
    return Query.filter(this.effectiveQuery(), this.visibleHistory());
  }

  /** 여러 항목을 읽음으로 바꾸고 잠시 '되돌리기'를 보인다. */
  markEventsRead(events) {
    const ids = events.filter((event) => event.isUnread).map((event) => event.id);
    if (ids.length === 0) return;
    const before = this.unreadIds();
    WatchState.markReadIds(this.state, ids);
    this.saveState();
    this.offerUndo(ids);
    this.emit();
    // GitHub에는 '안 읽음으로 되돌리기'가 없어서, GitHub 알림은 되돌리기를 누를 수 있는 동안 기다렸다가 바꾼다.
    this.dismissRead(before, { sync: false });
  }

  /** 잘못 눌렀을 때 되돌릴 수 있게 방금 읽음으로 바꾼 항목을 잠시(undoMs) 남긴다. */
  offerUndo(ids) {
    // 앞의 되돌리기는 이제 누를 수 없으니 그 항목은 바로 GitHub에 반영한다.
    this.finishUndo();
    // stamp: 같은 개수를 다시 읽음으로 바꿔도 새 되돌리기로 알아보게(화면 읽기 알림) 매번 다른 값을 둔다.
    this.undoStamp = (this.undoStamp || 0) + 1;
    const undo = { ids, stamp: this.undoStamp };
    this.readUndo = undo;
    const timer = setTimeout(() => {
      if (this.readUndo !== undo) return;
      this.finishUndo();
      this.emit();
    }, this.deps.undoMs ?? UNDO_MS);
    // 테스트나 앱 종료를 이 타이머가 붙잡지 않게 한다.
    if (timer.unref) timer.unref();
  }

  /** 되돌리기 시간이 끝났다: 읽음으로 바꾼 항목을 GitHub 알림에도 반영한다(되돌린 항목은 이미 안 읽음이라 빠진다). */
  finishUndo() {
    const undo = this.readUndo;
    if (!undo) return;
    this.readUndo = null;
    this.syncReadsToGitHub(undo.ids);
  }

  /**
   * 앱을 끄거나 잠자기 전에: 되돌리기를 기다리던 읽음 표시를 지금 GitHub에 보내고, 보내는 중인 요청을 돌려준다.
   * @returns {Promise<void>|null}
   */
  flushReads() {
    this.finishUndo();
    return this.pendingSync || null;
  }

  undoMarkRead() {
    if (!this.readUndo) return;
    WatchState.markUnreadIds(this.state, this.readUndo.ids);
    this.readUndo = null;
    this.saveState();
    this.emit();
  }

  markUnread(id) {
    WatchState.markUnread(this.state, id);
    this.saveState();
    this.emit();
  }

  /** 항목을 '나중에'로 미룬다. choice: 'hour' | 'evening' | 'tomorrow' | 'activity'. */
  snooze(id, choice) {
    const before = this.unreadIds();
    if (!Snooze.snooze(this.state, id, choice, this.deps.now())) return;
    this.saveState();
    this.emit();
    // 미룬 항목의 알림은 알림 센터에서 지운다(GitHub 알림은 그대로 둔다: 다시 돌아올 항목이다).
    if (before.has(id) && this.deps.notifier.dismiss) this.deps.notifier.dismiss([id], this.unreadCount === 0);
  }

  unsnooze(id) {
    Snooze.unsnooze(this.state, id);
    this.saveState();
    this.emit();
  }

  /** 알림을 잠시 끈다. choice: 'hour' | 'evening' | 'tomorrow', null이면 다시 켠다. */
  pauseNotifications(choice) {
    const until = choice ? Snooze.snoozeUntil(choice, this.deps.now()) : null;
    if (choice && !until) return;
    this.setNotificationPrefs({ pausedUntil: until });
    // 다시 켜면 쉬는 동안 놓친 소식을 바로 알린다(다음 확인을 기다리지 않는다).
    if (!until) {
      this.notify([]);
      this.saveState();
    }
  }

  /** 저장소 하나의 알림 범위를 정한다. level이 null이면 전체 설정을 따른다. */
  setRepoLevel(repo, level) {
    const repoLevels = { ...this.settings.notificationPrefs.repoLevels };
    if (level == null) delete repoLevels[repo];
    else repoLevels[repo] = level;
    this.setNotificationPrefs({ repoLevels });
  }

  /** 지금 거른 상태를 이름 붙여 저장한다. */
  saveView(name) {
    const trimmed = String(name || '').trim();
    if (!trimmed || this.settings.savedViews.length >= MAX_VIEWS) return;
    const id = `v${Date.parse(this.deps.now()).toString(36)}${this.settings.savedViews.length}`;
    this.settings.savedViews = normalizeViews([...this.settings.savedViews,
      { id, name: trimmed, query: normalizeFilter(this.settings.query), search: this.search.trim() }]);
    this.saveSettings();
    this.emit();
  }

  /** 저장한 보기를 연다. 이미 그 보기면 필터를 지운다(탭처럼 눌러 켜고 끈다). */
  applyView(id) {
    const view = this.settings.savedViews.find((candidate) => candidate.id === id);
    if (!view) return;
    if (this.isActiveView(view)) return this.resetFilters();
    this.settings.query = { ...this.settings.query, ...view.query };
    this.search = view.search;
    this.showingSearch = view.search !== '';
    this.saveSettings();
    this.emit();
  }

  deleteView(id) {
    this.settings.savedViews = this.settings.savedViews.filter((view) => view.id !== id);
    this.saveSettings();
    this.emit();
  }

  isActiveView(view) {
    const current = normalizeFilter(this.settings.query);
    return Object.keys(current).every((key) => current[key] === view.query[key]) && this.search.trim() === view.search;
  }

  /** 목록·트레이 표시 설정(밀도, 트레이 숫자, 전역 단축키, '나를 기다리는 일' 접기). */
  setOptions(patch) {
    const allowed = ['density', 'badgeCount', 'globalShortcut', 'pinnedCollapsed'];
    const picked = Object.fromEntries(Object.entries(patch || {}).filter(([key]) => allowed.includes(key)));
    this.settings = normalizeSettings({ ...this.settings, ...picked });
    this.saveSettings();
    this.emit();
  }

  /** 패널을 열었다: 지난번에 닫은 시각을 '마지막으로 본 때'로 잡는다. */
  panelShown() {
    this.seenBefore = this.state.lastSeenAt;
    this.emit();
  }

  /** 패널을 닫았다: 다음에 열 때 그사이 쌓인 소식을 요약해 보이게 시각을 남긴다. */
  panelHidden() {
    this.state.lastSeenAt = this.deps.now();
    this.saveState();
  }

  copyLink(id) {
    const event = this.findEvent(id);
    if (event) this.deps.system.copyText(event.url);
  }

  hideRepository(repo) {
    const hidden = new Set(this.settings.display.hiddenRepositories).add(repo);
    this.settings.display = Prefs.displayPreferences({ ...this.settings.display, hiddenRepositories: [...hidden] });
    if (this.settings.query.repo === repo) this.settings.query.repo = null;
    this.saveSettings();
    this.emit();
  }

  showRepository(repo) {
    const hidden = this.settings.display.hiddenRepositories.filter((name) => name !== repo);
    this.settings.display = Prefs.displayPreferences({ ...this.settings.display, hiddenRepositories: hidden });
    this.saveSettings();
    this.emit();
  }

  /** 정해 둔 주소만 연다. 화면에서 임의 주소를 넘기지 못하게 한다. */
  openLink(target) {
    if (URLS[target]) return this.deps.system.openURL(URLS[target]);
    const repo = typeof target === 'string' && target.startsWith('repo:') ? target.slice(5) : null;
    if (repo && this.state.history.some((event) => event.repo === repo)) {
      this.deps.system.openURL(`https://github.com/${repo}`);
    }
  }

  // MARK: 설정

  setNotificationPrefs(patch) {
    this.settings.notificationPrefs = Prefs.notificationPreferences({ ...this.settings.notificationPrefs, ...patch });
    this.saveSettings();
    this.emit();
  }

  setGroup(group, enabled) {
    const groups = new Set(this.settings.notificationPrefs.groups);
    if (enabled) groups.add(group);
    else groups.delete(group);
    this.setNotificationPrefs({ groups: [...groups] });
  }

  setDisplay(patch) {
    this.settings.display = Prefs.displayPreferences({ ...this.settings.display, ...patch });
    this.saveSettings();
    this.emit();
  }

  setRefreshMinutes(minutes) {
    if (!REFRESH_CHOICES.includes(minutes) || minutes === this.settings.refreshMinutes) return;
    this.settings.refreshMinutes = minutes;
    this.saveSettings();
    this.emit();
    if (this.timer) this.restartLoop();
  }

  setIncludeOwnActivity(on) {
    this.settings.includeOwnActivity = Boolean(on);
    this.saveSettings();
    this.emit();
  }

  setShowsCountInTray(on) {
    this.settings.showsCountInTray = Boolean(on);
    this.saveSettings();
    this.emit();
  }

  setLaunchAtLogin(on) {
    this.deps.system.setLaunchAtLogin(Boolean(on));
    this.launchAtLoginCache = null;
    this.emit();
  }

  /**
   * 로그인할 때 열기가 켜져 있는지. 화면 자료를 만들 때마다 OS(Windows 레지스트리·macOS 로그인 항목)에 묻지 않게 기억해 둔다.
   */
  launchAtLogin() {
    if (this.launchAtLoginCache == null) this.launchAtLoginCache = Boolean(this.deps.system.getLaunchAtLogin());
    return this.launchAtLoginCache;
  }

  sendTestNotification() {
    this.deps.notifier.postTest(this.settings.notificationPrefs.playsSound);
  }

  // MARK: 새 버전

  async checkForUpdate() {
    this.lastUpdateCheck = Date.parse(this.deps.now());
    try {
      const latest = await this.deps.fetchLatestVersion();
      this.availableUpdate = latest && Prefs.isNewerVersion(latest, this.deps.version) ? latest : null;
      this.notifyUpdate();
      this.emit();
    } catch {
      // 다음 확인 때 다시 본다.
    }
  }

  /**
   * 새 버전을 패널 띠뿐 아니라 시스템 알림으로도 바로 알린다. 패널을 열지 않는 사용자도 알 수 있게 한다.
   * 같은 버전은 한 번만 알린다(앱을 다시 켜도 다시 알리지 않는다). 알림을 꺼 둔 사용자에게는 띠만 보인다.
   */
  notifyUpdate() {
    const version = this.availableUpdate;
    const prefs = this.settings.notificationPrefs;
    if (!version || version === this.settings.notifiedUpdate || prefs.level === 'off') return;
    this.deps.notifier.postUpdate(version, prefs.playsSound);
    // 실제로 알린 뒤에만 '알림'으로 기록한다. 알림을 꺼 둔 동안 나온 버전은 다시 켜면 다음 확인 때 알린다.
    this.settings.notifiedUpdate = version;
    this.saveSettings();
  }

  /** 받는 중이거나 설치하는 중인지. */
  get isUpdating() {
    return ['downloading', 'installing'].includes(this.updateProgress.phase);
  }

  /** 새 버전을 받아 설치하고 다시 켠다. 스스로 바꿀 수 없는 설치본이면 내려받기 페이지를 연다. */
  async installUpdate() {
    const version = this.availableUpdate;
    if (!version || this.isUpdating) return;
    if (!this.canInstallUpdate()) return this.openUpdate();
    const progress = (phase, percent = 0) => {
      this.updateProgress = { phase, percent };
      this.emit();
    };
    this.updatingVersion = version;
    progress('downloading');
    try {
      await this.deps.updater.install(version, (percent) => progress(percent < 100 ? 'downloading' : 'installing', percent));
    } catch (error) {
      console.error('GitBell: update failed', error);
      progress('failed');
    }
  }

  canInstallUpdate() {
    return Boolean(this.deps.updater && this.deps.updater.canInstall());
  }

  /** 새 버전 띠를 하루 동안 숨긴다. 설정 화면에서는 계속 업데이트할 수 있다. */
  postponeUpdate() {
    if (!this.availableUpdate || this.isUpdating) return;
    this.updateProgress = { phase: 'idle', percent: 0 };
    this.settings.postponedUpdate = { version: this.availableUpdate,
      until: new Date(Date.parse(this.deps.now()) + UPDATE_POSTPONE_MS).toISOString() };
    this.saveSettings();
    this.emit();
  }

  /** 미뤄 둔 새 버전 띠를 다시 보인다(새 버전 알림을 눌렀을 때). */
  resumeUpdate() {
    if (!this.settings.postponedUpdate) return;
    this.settings.postponedUpdate = null;
    this.saveSettings();
    this.emit();
  }

  /** 새 버전 띠와 설정 화면에 그릴 값. 새 버전이 없으면 null. 미뤄 두었으면 isPostponed로 띠만 숨긴다. */
  updateView() {
    const version = this.isUpdating ? this.updatingVersion : this.availableUpdate;
    if (!version) return null;
    const postponed = this.settings.postponedUpdate;
    const isPostponed = !this.isUpdating && postponed != null && postponed.version === version
      && Date.parse(this.deps.now()) < Date.parse(postponed.until);
    return { version, ...this.updateProgress, isPostponed, canInstall: this.canInstallUpdate() };
  }

  /** 새 버전 내려받기 페이지를 연다. */
  openUpdate() {
    this.deps.system.openURL(URLS.releases);
  }

  // MARK: 계정

  saveToken(token) {
    const trimmed = String(token || '').trim();
    if (!trimmed) return;
    this.tokenSaveFailed = !this.deps.tokens.save(trimmed);
    if (this.tokenSaveFailed) return this.emit();
    return this.tokenChanged();
  }

  /** 토큰을 새로 넣어야 하는지(연결한 적 없음, 만료됨). */
  get needsToken() {
    return this.tokenSource == null || (this.problem != null && this.problem.type === 'unauthorized');
  }

  copyCLICommand() {
    this.deps.system.copyText(CLI_LOGIN_COMMAND);
  }

  removeSavedToken() {
    this.deps.tokens.remove();
    return this.tokenChanged();
  }

  /**
   * 토큰이 바뀌었다. 기록은 바로 지우지 않고, 다음 확인에서 새 토큰의 계정을 확인해 다른 계정일 때만 비운다
   * (잘못 붙여 넣은 토큰 때문에 안 읽은 표시가 사라지지 않게).
   */
  tokenChanged() {
    this.accountGeneration += 1;
    this.cachedToken = null;
    this.lastTokenValue = null;
    // 앞 계정의 문제(한도 초과 등)가 새 계정의 첫 확인을 막지 않게 지운다.
    this.problem = null;
    this.emit();
    return this.refresh();
  }

  /** 다른 계정이다: 첫 실행처럼 다시 채운다. */
  resetAccount() {
    this.accountGeneration += 1;
    this.readUndo = null;
    this.state = WatchState.createState();
    this.saveState();
  }

  // MARK: 저장

  /**
   * 파일에 쓰지 못해도(Windows에서 백신·OneDrive가 파일을 잡고 있음, 디스크 가득 참) 앱은 그대로 돈다.
   * 상태는 메모리에 있으니 다음에 저장할 때 다시 쓴다. 저장 오류로 확인 반복이 멈추거나 알림이 빠지지 않게 한다.
   */
  /** @returns {boolean} 저장했는지(데모는 저장한 것으로 본다). */
  saveState() {
    if (this.demo) return true;
    try {
      this.deps.store.saveState(this.state);
      return true;
    } catch (error) {
      console.error('GitBell: could not save state', error);
      return false;
    }
  }

  /**
   * 확인 뒤 저장. 확인할 때마다(2분) 수백 KB 파일을 다시 쓰지 않게, 확인 시각과 본 항목만 바뀌었으면 30분에 한 번만 쓴다.
   * 그 사이에 앱이 꺼지면 다음에 조금 더 앞부터 다시 읽을 뿐이다(본 항목은 기록·알림과 함께 바뀌면 저장된다).
   */
  saveCheckedState() {
    const { lastChecked, lastRead, signals, checkedRepos, seen, ...rest } = this.state;
    const signature = JSON.stringify(rest);
    const now = Date.parse(this.deps.now());
    // 시계가 뒤로 돌아갔으면(now < 마지막 저장) 기다리지 않고 쓴다.
    const recent = now >= this.checkedSavedAt && now - this.checkedSavedAt < CHECKED_SAVE_MS;
    if (signature === this.checkedSignature && recent) return;
    // 쓰지 못했으면 저장한 것으로 치지 않는다(다음 확인에서 다시 쓴다).
    if (!this.saveState()) return;
    this.checkedSignature = signature;
    this.checkedSavedAt = now;
  }

  saveSettings() {
    if (this.demo) return;
    try {
      this.deps.store.saveSettings(this.settings);
    } catch (error) {
      console.error('GitBell: could not save settings', error);
    }
  }

  // MARK: 화면에 넘길 값

  /** 트레이 아이콘에 필요한 값. */
  trayState() {
    return {
      unread: this.badgeNumber,
      showsCount: this.settings.showsCountInTray,
      paused: Prefs.quietReason(this.settings.notificationPrefs, this.deps.now()) === 'paused',
      hasProblem: this.problem != null && (this.problem.type === 'noToken' || this.problem.type === 'unauthorized'),
    };
  }

  /** 연결 안내를 보일지: 토큰이 없거나, 처음 넣은 토큰이 거절됐을 때. */
  get showsOnboarding() {
    if (!this.problem) return false;
    return this.problem.type === 'noToken' || (this.problem.type === 'unauthorized' && this.state.history.length === 0);
  }

  problemMessage() {
    const { t, format } = this.l10n;
    switch (this.problem && this.problem.type) {
      // 연결 안내 화면에는 바로 아래에 입력칸이 있어 설정으로 보내지 않는다.
      case 'unauthorized': return t(this.showsOnboarding
        ? 'This GitHub token is invalid or expired. Copy it again, or create a new one below.'
        : 'Your GitHub token is invalid or expired. Update it in Settings.');
      case 'network': return `${t("Couldn't reach GitHub.")} ${this.problem.detail}`;
      case 'partial': return `${format("Couldn't read %lld repositories:", this.problem.repos.length)} ${this.problem.repos.map(repoName).join(', ')}`;
      case 'rateLimited': return this.problem.resetAt
        ? format("GitHub's API limit was reached. GitBell will check again after %@.", this.l10n.clock(this.problem.resetAt))
        : t("GitHub's API limit was reached. GitBell will check again later.");
      case 'limited': return t("This token can't read your GitHub notifications, so only repositories with recent pushes are checked. Use GitHub CLI or a classic token.");
      default: return null;
    }
  }

  /** 목록 한 줄에 그릴 값. */
  eventView(event, { showsRepository = true } = {}) {
    const { l10n } = this;
    return {
      id: event.id,
      repo: event.repo,
      repoName: repoName(event.repo),
      showsRepository,
      kind: event.kind,
      category: categoryOf(event.kind),
      time: event.time,
      target: l10n.target(event),
      title: l10n.title(event),
      kindLabel: l10n.kindLabel(event),
      actor: event.actor ? l10n.displayName(event.actor) : '',
      isBot: isBot(event.actor),
      avatar: event.actorAvatarURL,
      isUnread: event.isUnread,
      mentionsMe: event.mentionsMe === true,
      /** PR·이슈 항목인지('새 활동이 생기면 다시 알림'을 고를 수 있다). */
      threadable: event.number != null,
    };
  }

  /** 시각을 '오늘 18:00', '내일 09:00', '11월 30일 09:00'처럼. */
  whenText(iso) {
    const { l10n } = this;
    const start = (value) => { const date = new Date(value); return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime(); };
    const days = Math.round((start(iso) - start(this.deps.now())) / 86400000);
    const day = days === 0 ? l10n.t('Today') : days === 1 ? l10n.t('Tomorrow') : l10n.dayTitle(iso);
    return `${day} ${l10n.clock(iso)}`;
  }

  /** 화면(renderer)이 그대로 그리는 값. 문구는 여기서 만들고, 상대 시간만 화면이 만든다. */
  viewModel() {
    const { l10n } = this;
    const query = this.effectiveQuery();
    const visible = this.visibleHistory();
    const filtered = Query.filter(query, visible);
    const groupedByRepo = query.sort === Query.SortMode.byRepository;
    const prefs = this.settings.notificationPrefs;
    const now = this.deps.now();
    const waiting = this.waitingOnMe();
    const listed = this.listedHistory(waiting);
    const seenBefore = this.seenBefore || null;
    const sinceSeen = seenBefore ? visible.filter((event) => event.isUnread && Date.parse(event.time) > Date.parse(seenBefore)) : [];
    const quiet = Prefs.quietReason(prefs, now);
    const isExpired = this.tokenSource != null && this.problem != null && this.problem.type === 'unauthorized';
    const isConnected = this.tokenSource != null && !isExpired;
    const login = this.state.me ? ` · @${this.state.me}` : '';
    const accountText = isExpired
      ? l10n.t(this.tokenSource === 'githubCLI' ? 'The GitHub CLI login has expired.' : 'The saved token is invalid or expired.')
      : {
        githubCLI: l10n.t('Connected with GitHub CLI') + login,
        saved: l10n.t('Connected with a personal access token') + login,
      }[this.tokenSource] || l10n.t('Not connected');
    // 만료된 토큰을 설정에서 바로 바꿀 수 있게 한다. 저장한 토큰이 GitHub CLI보다 먼저 쓰이므로
    // CLI 로그인이 만료됐을 때도 새 토큰을 붙여넣으면 바로 이어진다.
    const accountHint = !isExpired ? ''
      : l10n.t(this.tokenSource === 'githubCLI' ? 'Run gh auth login again, or paste a new token below.' : 'Paste a new token below.');

    return {
      version: this.deps.version,
      demo: this.demo,
      unreadCount: this.unreadCount,
      visibleCount: filtered.length,
      visibleUnreadCount: filtered.filter((event) => event.isUnread).length,
      isRefreshing: this.isRefreshing,
      isFirstLoad: this.state.lastChecked == null,
      problemMessage: this.problemMessage(),
      showsOnboarding: this.showsOnboarding,
      hasCLI: this.hasCLI,
      showingSettings: this.showingSettings,
      showingReviews: this.showingReviews,
      /** '내 리뷰' 두 목록. 볼 때만 만든다(숨긴 저장소·봇 설정을 따른다). */
      reviews: this.showingReviews ? MyReviews.lists(this.state, this.settings.display) : null,
      showingSearch: this.showingSearch,
      query: { ...this.settings.query, search: this.search },
      isFiltering: Query.isFiltering(query),
      repositoryTitle: query.repo ? repoName(query.repo) : l10n.t('All repositories'),
      sortTitle: l10n.sortLabel(query.sort),
      /** 맨 위 '나를 기다리는 일'. */
      waiting: { count: waiting.length, collapsed: this.settings.pinnedCollapsed, events: waiting.map((event) => this.eventView(event)) },
      /** '나중에'로 미뤄 둔 항목. */
      snoozed: Object.entries(this.state.snoozed)
        .map(([id, entry]) => ({ event: this.findEvent(id), entry }))
        .filter(({ event }) => event && Prefs.shows(this.settings.display, event))
        .sort((a, b) => Date.parse(b.event.time) - Date.parse(a.event.time))
        .map(({ event, entry }) => ({ ...this.eventView(event),
          untilText: entry.until ? this.whenText(entry.until) : l10n.t('When there is new activity') })),
      /** 패널을 마지막으로 닫은 뒤 쌓인 안 읽은 소식. */
      sinceLastSeen: sinceSeen.length ? {
        count: sinceSeen.length,
        buckets: Query.summarize(sinceSeen).map((bucket) => ({ ...bucket, label: l10n.summaryLabel(bucket.type) })),
      } : null,
      /** 목록의 '여기까지 봤어요' 구분선 기준(최신순일 때만 그린다). */
      lastSeenAt: seenBefore,
      /** 알림을 쉬는 중이면 패널 위에 띠로 알린다. */
      quiet: quiet === 'paused' ? { reason: quiet, text: l10n.format('Notifications paused until %@', this.whenText(prefs.pausedUntil)) }
        : quiet === 'hours' ? { reason: quiet, text: l10n.t('Outside notification hours. New activity is still listed.') } : null,
      savedViews: this.settings.savedViews.map((view) => ({
        id: view.id, name: view.name, active: this.isActiveView(view),
        unreadCount: Query.filter({ ...query, ...view.query, search: view.search }, visible).filter((event) => event.isUnread).length,
      })),
      canSaveView: Query.isFiltering(query) && this.settings.savedViews.length < MAX_VIEWS
        && !this.settings.savedViews.some((view) => this.isActiveView(view)),
      sections: Query.sections(query, listed).map((section) => ({
        id: Query.sectionID(section.key),
        title: l10n.sectionTitle(section.key),
        repo: section.key.repo || null,
        /** 'day' | 'repository' | 'unread' | 'read'. 묶음 머리줄 아이콘을 고른다. */
        type: section.key.type,
        count: section.events.length,
        unreadCount: section.events.filter((event) => event.isUnread).length,
        events: section.events.map((event) => this.eventView(event, { showsRepository: !groupedByRepo })),
      })),
      repositories: Query.repositorySummaries(visible),
      checkedText: this.state.lastChecked
        ? l10n.format('Checked %@ · %lld repositories', l10n.clock(this.state.lastChecked), this.state.checkedRepos.length)
        : l10n.t('Checking…'),
      update: this.updateView(),
      account: {
        isConnected, text: accountText, hint: accountHint,
        canRemove: this.tokenSource === 'saved', needsToken: this.needsToken,
      },
      /** 문제 안내 옆에 '설정 열기'를 붙일지(토큰 문제는 설정에서 고친다). */
      problemOpensSettings: isExpired && !this.showsOnboarding,
      tokenSaveFailed: this.tokenSaveFailed,
      /** 저장 실패 까닭: 암호화할 수 없음(Linux 키링 없음)이면 다시 해도 소용없어 다른 안내를 보인다. */
      tokenCannotEncrypt: this.tokenSaveFailed && typeof this.deps.tokens.canEncrypt === 'function' && !this.deps.tokens.canEncrypt(),
      readUndo: this.readUndo ? { text: l10n.format('Marked %lld items as read', this.readUndo.ids.length), stamp: this.readUndo.stamp } : null,
      settings: {
        refreshMinutes: this.settings.refreshMinutes,
        refreshChoices: REFRESH_CHOICES,
        includeOwnActivity: this.settings.includeOwnActivity,
        showsCountInTray: this.settings.showsCountInTray,
        notificationPrefs: prefs,
        density: this.settings.density,
        badgeCount: this.settings.badgeCount,
        globalShortcut: this.settings.globalShortcut,
        /** main이 단축키를 등록하지 못했으면(다른 앱이 이미 씀) 설정에 알린다. */
        shortcutFailed: Boolean(this.shortcutFailed),
        repoLevels: Object.entries(prefs.repoLevels).map(([repo, level]) => ({ repo, name: repoName(repo), level })),
        hidesBots: this.settings.display.hidesBots,
        hiddenRepositories: this.settings.display.hiddenRepositories,
        launchAtLogin: this.launchAtLogin(),
        groups: Prefs.ALL_GROUPS.map((group) => ({
          id: group,
          label: l10n.groupLabel(group),
          detail: l10n.groupDetail(group),
          enabled: this.settings.notificationPrefs.groups.includes(group),
        })),
      },
    };
  }
}

module.exports = { AppModel, defaultSettings, normalizeSettings, REFRESH_CHOICES, URLS, DEFAULT_SHORTCUT };
