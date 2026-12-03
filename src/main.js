// GitBell 진입점(Electron 주 프로세스). macOS 메뉴 막대, Windows 작업 표시줄 트레이, Linux 트레이에 사는 앱이다.
// 트레이 아이콘을 누르면 아이콘 옆에 패널(renderer/index.html)이 열리고, 다른 곳을 누르면 닫힌다.
// 설치·제거는 각 OS의 설치 파일(dmg, NSIS, AppImage·deb)이 맡는다.
//
// 확인·스크린숏용:
//   --demo   가상 자료로 띄운다(GitHub에 요청하지 않고 아무것도 저장하지 않는다)
//   --show   시작하자마자 패널을 연다
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  app, BrowserWindow, Tray, Menu, Notification, nativeImage, nativeTheme, ipcMain, shell, clipboard, safeStorage,
  screen, systemPreferences, powerMonitor, net, globalShortcut, dialog,
} = require('electron');

const { AppModel, URLS, THEMES, SITUATIONS } = require('./app-model');
const { createL10n, prefersKorean } = require('./l10n');
const { createFileStore, createMemoryStore } = require('./file-store');
const { createTokenStore } = require('./token-store');
const { createGitHubAPI, createResponseCache } = require('./core/github-api');
const { panelPosition, MARGIN } = require('./window-position');
const { demoState } = require('./demo-data');
const { repoName } = require('./core/models');
const { linuxAutostart } = require('./autostart');

const BUNDLE_ID = 'io.github.kgyujin.gitbell';
const PANEL_WIDTH = 420;
const NOTIFICATION_LIMIT = 5;
const LATEST_RELEASE_API = 'https://api.github.com/repos/kgyujin/gitbell/releases/latest';
const ICON = path.join(__dirname, '..', 'assets', 'icon.png');
const isMac = process.platform === 'darwin';
const isWindows = process.platform === 'win32';
/** 시스템의 알림 설정 화면. Linux는 데스크톱 환경마다 달라 열지 않는다. */
const NOTIFICATION_SETTINGS = {
  win32: 'ms-settings:notifications',
  darwin: 'x-apple.systempreferences:com.apple.Notifications-Settings.extension',
}[process.platform] || null;

const has = (flag) => process.argv.includes(flag);
const isDemo = has('--demo');

// 패널은 글과 작은 아이콘뿐이라 GPU가 필요 없다. GPU 프로세스를 띄우지 않아 메모리를 70MB 남짓 아낀다.
app.disableHardwareAcceleration();
if (process.platform === 'win32') app.setAppUserModelId(BUNDLE_ID);
if (process.env.GITBELL_DATA_DIR) {
  app.setPath('userData', path.resolve(process.env.GITBELL_DATA_DIR));
} else if (isDemo) {
  // 데모는 실제 데이터 폴더를 건드리지 않고, 실행 중인 실제 GitBell과 중복 실행 잠금도 나누지 않도록 임시 폴더를 쓴다.
  app.setPath('userData', path.join(app.getPath('temp'), 'GitBell-demo'));
}

/** 로그인할 때 GitBell을 켜는 설정. 설치한 앱은 실행 파일만, 개발 중에는 electron에 앱 폴더를 넘긴다. */
const loginItem = (openAtLogin) => (app.isPackaged
  ? { openAtLogin }
  // Windows는 args를 따옴표 없이 이어 붙여 레지스트리에 넣으므로, 사용자 폴더에 빈칸이 있어도 되게 직접 감싼다.
  : { openAtLogin, path: process.execPath, args: [`"${app.getAppPath()}"`] });

/** Linux는 Electron이 로그인 시 실행을 지원하지 않아 ~/.config/autostart에 .desktop 파일을 둔다. */
const autostart = process.platform === 'linux' ? linuxAutostart({
  dir: path.join(app.getPath('appData'), 'autostart'),
  // AppImage는 실행할 때마다 다른 곳에 풀리므로 AppImage 파일 자체를 실행한다.
  // 경로에 빈칸이 있어도 되게 따옴표로 감싼다(데스크톱 항목 규칙).
  command: process.env.APPIMAGE || app.isPackaged ? `"${process.env.APPIMAGE || process.execPath}"` : `"${process.execPath}" "${app.getAppPath()}"`,
}) : null;

function getLaunchAtLogin() {
  if (autostart) return autostart.isEnabled();
  const settings = app.getLoginItemSettings(loginItem());
  // Windows는 작업 관리자의 '시작 앱'에서 끌 수 있다. 그때는 등록돼 있어도 켜지지 않으니 꺼짐으로 보인다.
  if (isWindows && typeof settings.executableWillLaunchAtLogin === 'boolean') return settings.executableWillLaunchAtLogin;
  return settings.openAtLogin;
}

function setLaunchAtLogin(on) {
  if (isDemo) return;
  if (autostart) autostart.setEnabled(on);
  // Windows: 작업 관리자에서 꺼 둔 것도 다시 켠다(enabled).
  else app.setLoginItemSettings(isWindows ? { ...loginItem(on), enabled: on } : loginItem(on));
}

// 이미 실행 중이면 그쪽이 second-instance로 받아 패널을 연다.
if (!app.requestSingleInstanceLock()) {
  app.exit(0);
} else {
  app.on('second-instance', () => showPanel());
  // 패널은 닫지 않고 숨기므로 창이 없다고 끝나지 않게 한다.
  app.on('window-all-closed', () => {});
  app.on('before-quit', (event) => {
    quitting = true;
    // '모두 읽음' 뒤 되돌리기 시간이 끝나기 전에 끄면 GitHub 알림이 안 읽음으로 남았다.
    // 기다리던 읽음 표시를 GitHub에 보내고(최대 3초) 끝낸다.
    if (readsFlushed || !model) return;
    readsFlushed = true;
    const sync = model.flushReads();
    if (!sync) return;
    event.preventDefault();
    Promise.race([sync.catch(() => {}), new Promise((resolve) => setTimeout(resolve, 3000))]).then(() => app.quit());
  });
  // 메뉴 막대 앱이라 Dock에 아이콘을 두지 않는다(설치한 앱은 Info.plist의 LSUIElement로도 숨긴다).
  if (isMac && app.dock) app.dock.hide();
  app.whenReady().then(start);
}

let model;
let l10n;
let panel;
let tray;
let lastHiddenAt = 0;
let quitting = false;
/** 파일 고르기 창을 띄운 동안에는 패널이 초점을 잃어도(blur) 닫지 않는다. */
let pickingFile = false;
/** 테마·상황마다 고른 내 그림을 저장하는 폴더(데이터 폴더). 데모는 저장하지 않는다. */
let themeImageDir = null;
/** 끝내기 전에 GitHub 읽음 표시를 보냈는지(before-quit). */
let readsFlushed = false;
let lastTrayKey = '';
let lastTrayToolTip = '';
/** 패널을 연 때의 트레이 자리. 열린 동안 높이가 바뀌어도 이 자리를 기준으로 둔다(showPanel). */
let panelAnchor = null;
/** 연결 안내를 이번 실행에서 한 번 띄웠는지. */
let shownOnboarding = false;
/** 확인 사이에 이어 쓰는 GitHub 응답(조건부 요청용). 토큰이 바뀌면 스스로 비운다. */
const responseCache = createResponseCache();
/** 패널이 숨어 있는 동안 화면 자료가 바뀌었는지. 열 때 한 번만 보낸다(sendView). */
let viewStale = false;
/** 붙잡아 두는 알림 객체의 최대 수(showNotification). */
const MAX_LIVE_NOTIFICATIONS = 100;
const liveNotifications = new Set();
/** 항목 id → 그 항목의 알림. 읽음으로 바꾸면 알림 센터에서도 지운다. */
const notificationsById = new Map();
/** 여러 항목을 묶은 요약 알림. */
const summaryNotifications = new Set();

function start() {
  // 날짜·시각은 시스템 지역 형식을 따른다(언어가 화면 언어와 같을 때, 예: en-GB면 24시간제).
  l10n = createL10n({ korean: prefersKorean(app.getPreferredSystemLanguages()), systemLocale: app.getLocale() });
  const dataDir = app.getPath('userData');
  model = new AppModel({
    store: isDemo ? createMemoryStore() : createFileStore(dataDir),
    tokens: createTokenStore({ file: path.join(dataDir, 'token.bin'), safeStorage }),
    createAPI: (token) => createGitHubAPI({ token, baseURL: process.env.GITBELL_API_URL || undefined, cache: responseCache, fetch: systemFetch }),
    notifier: {
      post: postNotifications, postTest: postTestNotification, postUpdate: postUpdateNotification,
      postSummary: postSummaryNotification, dismiss: dismissNotifications,
    },
    system: {
      openURL: openHTTPS,
      copyText: (text) => clipboard.writeText(text),
      getLaunchAtLogin,
      setLaunchAtLogin,
    },
    l10n,
    version: require('../package.json').version,
    fetchLatestVersion,
    isOnline: () => net.isOnline(),
  });
  if (isDemo) model.loadDemo(demoState());
  else {
    themeImageDir = dataDir;
    for (const theme of THEMES) {
      for (const situation of SITUATIONS) model.setThemeImage(theme, situation, readThemeImage(theme, situation));
    }
    loadPicturesFolder();
    watchPicturesFolder();
  }

  // 기본 메뉴의 Ctrl+W(창 닫기) 같은 단축키가 패널에 걸리지 않게 메뉴를 없앤다.
  // macOS는 메뉴가 없으면 토큰 칸에서 ⌘V(붙여넣기)·⌘C·⌘A도 듣지 않아 편집 메뉴만 둔다(메뉴 막대 앱이라 보이지 않는다).
  Menu.setApplicationMenu(isMac ? Menu.buildFromTemplate([{ role: 'editMenu' }]) : null);
  createPanel();
  createTray();
  model.onChange(() => {
    sendView();
    updateTray();
    updateTrayMenu();
    updateShortcut();
    showOnboardingOnce();
  });
  updateShortcut();
  app.on('will-quit', () => globalShortcut.unregisterAll());
  nativeTheme.on('updated', () => {
    lastTrayKey = '';
    updateTray();
  });
  registerIPC();
  model.start();
  // 잠자기에서 깨면 다음 주기를 기다리지 않고 바로 확인한다(네트워크가 붙을 시간을 조금 준다).
  // 따로 확인하지 않고 주기를 새로 시작해, 깨자마자 두 번 연달아 확인하지 않게 한다.
  powerMonitor.on('resume', () => setTimeout(() => model.restartLoop(), 5000));
  // 잠자기 전에 되돌리기를 기다리던 읽음 표시를 보낸다(깨어난 직후에는 네트워크가 없어 실패하기 쉽다).
  powerMonitor.on('suspend', () => model.flushReads());
}

// MARK: 패널

function createPanel() {
  panel = new BrowserWindow({
    width: PANEL_WIDTH,
    height: 560,
    show: false,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    title: 'GitBell',
    icon: ICON,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#202020' : '#f3f3f3',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // 글을 쓰는 곳이 토큰·검색칸뿐이라 맞춤법 검사기를 띄우지 않는다(메모리와 사전 내려받기를 아낀다).
      spellcheck: false,
    },
  });
  panel.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  panel.webContents.on('will-navigate', (event) => event.preventDefault());
  panel.on('blur', () => {
    if (!pickingFile && !panel.webContents.isDevToolsOpened()) hidePanel();
  });
  // Alt+F4 등으로 닫아도 창을 없애지 않고 숨긴다. 끝낼 때(before-quit)만 실제로 닫는다.
  panel.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    hidePanel();
  });
  panel.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  if (has('--show')) panel.webContents.once('did-finish-load', () => showPanel());
}

function hidePanel() {
  if (!panel.isVisible()) return;
  panel.hide();
  lastHiddenAt = Date.now();
  panel.webContents.send('hidden');
  model.panelHidden();
}

function showPanel() {
  // Windows에서 트레이 아이콘이 ^(숨겨진 아이콘) 안에 있으면, 그 창이 닫힌 뒤 트레이 위치가 0이나 ^ 단추로 바뀐다.
  // 열 때의 자리를 기억해 두고 열린 동안에는 그 자리를 쓴다(높이가 바뀔 때 패널이 튀지 않게).
  panelAnchor = workAreaNearTray();
  positionPanel();
  // 지난번에 닫은 뒤 쌓인 소식을 요약해 보이게 한다. 그 자료를 바로 보낸다.
  const opening = !panel.isVisible();
  if (opening) model.panelShown();
  if ((viewStale || opening) && !panel.webContents.isLoading()) {
    viewStale = false;
    panel.webContents.send('view', model.viewModel());
  }
  panel.show();
  panel.focus();
  panel.webContents.send('shown', maxPanelHeight());
}

function togglePanel() {
  if (panel.isVisible()) return hidePanel();
  // 패널이 열린 채 트레이를 누르면 먼저 blur로 닫히고 곧바로 click이 온다. 그때는 다시 열지 않는다.
  if (Date.now() - lastHiddenAt < 300) return;
  showPanel();
}

function workAreaNearTray() {
  const bounds = tray ? tray.getBounds() : { x: 0, y: 0, width: 0, height: 0 };
  const point = bounds.width ? { x: bounds.x, y: bounds.y } : screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(point);
  return { bounds, workArea: display.workArea, displayBounds: display.bounds };
}

/** 패널이 열려 있으면 연 때의 트레이 자리, 아니면 지금 자리. */
const panelPlace = () => (panel.isVisible() && panelAnchor) || workAreaNearTray();

function positionPanel() {
  const { bounds, workArea, displayBounds } = panelPlace();
  const [width, height] = panel.getSize();
  const { x, y } = panelPosition({ trayBounds: bounds, size: { width, height }, workArea, displayBounds });
  panel.setPosition(x, y);
}

function maxPanelHeight() {
  return panelPlace().workArea.height - 2 * MARGIN;
}

/** 내용 높이에 맞춰 패널 높이를 바꾼다(화면보다 커지지 않게). */
function resizePanel(contentHeight) {
  const height = Math.max(120, Math.min(Math.ceil(contentHeight), maxPanelHeight()));
  const [, current] = panel.getContentSize();
  if (current === height) return;
  panel.setContentSize(PANEL_WIDTH, height);
  if (panel.isVisible()) positionPanel();
}

/**
 * 화면 자료를 패널에 보낸다. 패널이 숨어 있으면 보내지 않고 열 때(showPanel) 보낸다.
 * 패널은 대부분의 시간 숨어 있으므로 숨은 동안에는 보내지 않고, 열 때(showPanel) 한 번만 보낸다.
 */
function sendView() {
  if (!panel || panel.webContents.isLoading()) return;
  if (!panel.isVisible()) {
    viewStale = true;
    return;
  }
  viewStale = false;
  panel.webContents.send('view', model.viewModel());
}

/**
 * 연결되지 않았으면(토큰 없음) 실행할 때 연결 안내를 한 번 띄운다. 처음 설치하면 트레이 아이콘만 생겨서
 * (Windows 11은 그 아이콘마저 ^ 안에 숨긴다) 아무것도 뜨지 않은 것처럼 보였다.
 */
function showOnboardingOnce() {
  // 한 번도 연결한 적 없을 때만(model.state.me 없음). gh 로그인을 쓰는데 로그인 직후 gh가 늦게 답해
  // 잠깐 토큰을 못 찾은 경우에 연결 안내가 뜨지 않게 한다.
  if (shownOnboarding || isDemo || model.state.me || !model.problem || model.problem.type !== 'noToken') return;
  shownOnboarding = true;
  if (panel.webContents.isLoading()) panel.webContents.once('did-finish-load', () => showPanel());
  else showPanel();
}

// MARK: 트레이

function createTray() {
  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  tray.setToolTip('GitBell');
  tray.on('click', togglePanel);
  // Windows에서는 트레이 아이콘을 두 번 누르는 사람이 많다. 두 번째 누름이 패널을 닫지 않고 열어 둔다.
  if (!isMac) tray.on('double-click', () => showPanel());
  // macOS는 메뉴를 붙여 두면 왼쪽 클릭도 메뉴를 열어서, 오른쪽 클릭일 때만 메뉴를 띄운다.
  if (isMac) tray.on('right-click', () => tray.popUpContextMenu(trayMenu));
  updateTrayMenu();
}

let trayMenu = null;
let trayMenuKey = '';

/** 트레이 우클릭 메뉴. 알림을 잠시 끈 동안에는 '알림 다시 켜기'를 보인다. */
function updateTrayMenu() {
  const paused = model.trayState().paused;
  const key = String(paused);
  if (key === trayMenuKey) return;
  trayMenuKey = key;
  const pause = paused
    ? { label: l10n.t('Resume notifications'), click: () => model.pauseNotifications(null) }
    : { label: l10n.t('Pause notifications'), submenu: [
      { label: l10n.t('For 1 hour'), click: () => model.pauseNotifications('hour') },
      { label: l10n.t('Until 6 PM'), click: () => model.pauseNotifications('evening') },
      { label: l10n.t('Until tomorrow 9 AM'), click: () => model.pauseNotifications('tomorrow') },
    ] };
  trayMenu = Menu.buildFromTemplate([
    { label: l10n.t('Open GitBell'), click: () => showPanel() },
    { label: l10n.t('Refresh'), click: () => model.refresh({ readAll: true }) },
    pause,
    { type: 'separator' },
    { label: l10n.t('Quit GitBell'), click: () => app.quit() },
  ]);
  if (!isMac) tray.setContextMenu(trayMenu);
}

let registeredShortcut = null;

/** 패널을 열고 닫는 전역 단축키를 설정에 맞춘다. 다른 앱이 이미 쓰는 조합이면 등록되지 않아 설정에 알린다. */
function updateShortcut() {
  const wanted = isDemo ? '' : model.settings.globalShortcut;
  if (wanted === registeredShortcut) return;
  if (registeredShortcut) globalShortcut.unregister(registeredShortcut);
  registeredShortcut = wanted;
  let ok = true;
  if (wanted) {
    try {
      ok = globalShortcut.register(wanted, togglePanel);
    } catch {
      ok = false;
    }
  }
  if (model.shortcutFailed !== !ok) {
    model.shortcutFailed = !ok;
    sendView();
  }
}

/** 작업 표시줄이 어두운지. 작업 표시줄은 앱 테마가 아니라 Windows 테마를 따른다. */
function darkTaskbar() {
  if (typeof nativeTheme.shouldUseDarkColorsForSystemIntegratedUI === 'boolean') {
    return nativeTheme.shouldUseDarkColorsForSystemIntegratedUI;
  }
  return nativeTheme.shouldUseDarkColors;
}

/** 아이콘 그림은 패널 화면이 canvas로 그려 돌려준다('tray-image'). */
function updateTray() {
  const state = model.trayState();
  // 화면 자료가 바뀔 때마다 불리므로, 설명 글과 그림은 달라졌을 때만 바꾼다.
  const toolTip = state.unread > 0 ? `GitBell · ${l10n.format('%lld unread', state.unread)}` : 'GitBell';
  if (toolTip !== lastTrayToolTip) {
    lastTrayToolTip = toolTip;
    tray.setToolTip(toolTip);
  }
  // macOS 메뉴 막대는 템플릿 그림과 옆 글자로 수를 보인다(배지 색은 메뉴 막대에서 어울리지 않는다).
  if (isMac) {
    const title = state.showsCount && state.unread > 0 && !state.hasProblem ? (state.unread > 99 ? '99+' : String(state.unread)) : '';
    if (tray.getTitle() !== title) tray.setTitle(title, { fontType: 'monospacedDigit' });
  }
  const request = { ...state, dark: darkTaskbar(), template: isMac };
  const key = JSON.stringify(request);
  if (key === lastTrayKey || panel.webContents.isLoading()) return;
  lastTrayKey = key;
  panel.webContents.send('draw-tray', request);
}

function setTrayImage(images) {
  if (!images || typeof images.x1 !== 'string' || typeof images.x2 !== 'string') return;
  const image = nativeImage.createEmpty();
  image.addRepresentation({ scaleFactor: 1, dataURL: images.x1 });
  image.addRepresentation({ scaleFactor: 2, dataURL: images.x2 });
  if (image.isEmpty()) return;
  if (isMac) image.setTemplateImage(true);
  tray.setImage(image);
}

// MARK: 알림

/** GitHub 자료에서 온 주소는 https만 연다. */
function openHTTPS(url) {
  if (/^https:\/\//i.test(url)) shell.openExternal(url);
}

/** onClick이 있으면 주소 대신 그것을 한다(요약 알림은 GitBell 패널을 연다). */
function showNotification({ title, body, playsSound, url, id, onClick, summary = false }) {
  if (!Notification.isSupported()) return;
  const notification = new Notification({ title, body, silent: !playsSound, icon: ICON });
  // 알림 객체가 사라지면 누름 이벤트도 사라져서, 닫힐 때까지 붙잡아 둔다.
  liveNotifications.add(notification);
  // Windows는 알림 센터로 넘어간 알림의 'close'를 늦게 보내거나 보내지 않기도 해서, 오래 켜 두면 끝없이 쌓인다.
  // 오래된 것부터 놓아준다(알림 센터에서 지우지는 않는다. 누르면 아무 일도 하지 않을 뿐이다).
  if (liveNotifications.size > MAX_LIVE_NOTIFICATIONS) forgetNotification(liveNotifications.values().next().value);
  if (id) notificationsById.set(id, notification);
  if (summary) summaryNotifications.add(notification);
  notification.on('click', () => {
    if (onClick) onClick();
    else if (url) openHTTPS(url);
    // 알림을 눌러 페이지를 열었으니 같은 PR의 다른 안 읽은 항목도 읽음이 된다.
    if (id) model.markOpened(id);
  });
  // Windows는 알림이 시간이 지나 알림 센터로 넘어갈 때도 'close'를 보낸다. 그때 놓아 버리면 알림 센터에서 눌러도
  // 반응이 없고, GitBell에서 읽어도 알림 센터에서 지우지 못한다. 그래서 Windows에서는 붙잡아 두고(최대 개수로 제한),
  // GitBell에서 읽어 닫을 때 놓아준다.
  if (!isWindows) notification.on('close', () => forgetNotification(notification));
  notification.show();
}

function forgetNotification(notification) {
  liveNotifications.delete(notification);
  summaryNotifications.delete(notification);
  for (const [id, value] of notificationsById) {
    if (value === notification) notificationsById.delete(id);
  }
}

function closeNotification(notification) {
  notification.close();
  forgetNotification(notification);
}

/** GitBell에서 읽은 항목의 알림을 알림 센터에서 지운다. */
function dismissNotifications(ids, includeSummaries) {
  for (const id of ids) {
    const notification = notificationsById.get(id);
    if (notification) closeNotification(notification);
  }
  if (includeSummaries) for (const notification of [...summaryNotifications]) closeNotification(notification);
}

/** 한 번에 새 항목이 많으면(5개 초과) 요약 알림 하나로 묶는다. */
function postNotifications(events, playsSound) {
  if (events.length > NOTIFICATION_LIMIT) {
    const repos = [...new Set(events.map((event) => repoName(event.repo)))].sort().join(', ');
    // 요약은 하나만 둔다. 새 요약을 보내기 전에 예전 요약을 닫아, 확인할 때마다 요약이 쌓이지 않게 한다.
    for (const old of [...summaryNotifications]) closeNotification(old);
    // 많이 쌓였을 때는 GitHub 알림 페이지보다 GitBell 목록이 보기 쉬워 패널을 연다.
    showNotification({ title: 'GitBell', body: `${l10n.format('%lld new activities', events.length)}\n${repos}`,
      playsSound, onClick: () => showPanel(), summary: true });
    return;
  }
  // 한 번에 여러 개가 오면 소리는 첫 알림에서 한 번만 낸다.
  events.forEach((event, index) => {
    showNotification({ title: repoName(event.repo), body: `${l10n.headline(event)}\n${l10n.title(event)}`,
      playsSound: playsSound && index === 0, url: event.url, id: event.id });
  });
}

function postTestNotification(playsSound) {
  showNotification({ title: 'GitBell', body: `${l10n.t('Test notification')}\n${l10n.t('Notifications are working. Click to open GitHub.')}`,
    playsSound, url: URLS.notifications });
}

/** 쉬는 동안 놓친 소식·하루 요약. 누르면 GitBell 패널을 연다. */
function postSummaryNotification({ title, body }, playsSound) {
  for (const old of [...summaryNotifications]) closeNotification(old);
  showNotification({ title, body, playsSound, onClick: () => showPanel(), summary: true });
}

/** 새 버전 알림. 누르면 내려받기 페이지(GitHub Releases)를 연다. */
function postUpdateNotification(version, playsSound) {
  showNotification({
    title: 'GitBell',
    body: `${l10n.format('GitBell %@ is available', version)}\n${l10n.t('Click to open the download page.')}`,
    playsSound,
    onClick: () => model.openUpdate(),
  });
}

/**
 * OS의 네트워크 설정(프록시·PAC, 회사 보안 프로그램의 인증서)을 따르는 fetch(Chromium 네트워크).
 * Node의 fetch는 이 설정을 보지 않아, 회사 PC에서는 GitHub에 닿지 못했다.
 * 응답 보관(ETag)은 GitBell이 직접 하므로 Chromium 캐시는 쓰지 않는다.
 */
function systemFetch(url, options = {}) {
  return net.fetch(String(url), { ...options, cache: 'no-store', credentials: 'omit' });
}

/** GitHub Releases의 최신 버전('v0.6.0' → '0.6.0'). 토큰 없이 1시간에 한 번 묻는다(주소당 시간당 60회 한도 안). */
async function fetchLatestVersion() {
  const response = await systemFetch(LATEST_RELEASE_API, {
    headers: { 'User-Agent': 'GitBell', Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) return null;
  const body = await response.json();
  return typeof body.tag_name === 'string' ? body.tag_name.replace(/^v/, '') : null;
}

// MARK: 테마 그림

/** 그림이 패널에서 차지하는 가장 큰 크기(2배 화면용 픽셀). 크게 고른 사진도 이만큼 줄여 저장한다. */
const THEME_IMAGE_MAX = 256;

const themeImageFile = (theme, situation) => (themeImageDir ? path.join(themeImageDir, `theme-image-${theme}-${situation}.png`) : null);

function readThemeImage(theme, situation) {
  const file = themeImageFile(theme, situation);
  if (!file || !fs.existsSync(file)) return null;
  const image = nativeImage.createFromPath(file);
  return image.isEmpty() ? null : image.toDataURL();
}

/**
 * 사용자가 고른 그림을 줄여 지금 테마의 그 상황 그림으로 데이터 폴더에 PNG로 저장하고 화면에 보낸다.
 * 테마·상황마다 따로 기억한다. 고르지 않은 상황은 GitBell 고양이를 그린다.
 * 캐릭터 그림을 앱에 넣거나 인터넷에서 받아 오지 않는다(남의 저작물).
 */
async function pickThemeImage(situation) {
  if (!SITUATIONS.includes(situation)) return;
  const theme = model.currentTheme();
  pickingFile = true;
  let result;
  try {
    result = await dialog.showOpenDialog(panel, {
      title: l10n.t('Choose a picture'),
      properties: ['openFile'],
      filters: [{ name: l10n.t('Pictures'), extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }],
    });
  } finally {
    pickingFile = false;
    if (panel.isVisible()) panel.focus();
  }
  if (result.canceled || !result.filePaths[0]) return;
  let image = nativeImage.createFromPath(result.filePaths[0]);
  if (image.isEmpty()) return;
  const { width, height } = image.getSize();
  const scale = Math.min(1, THEME_IMAGE_MAX / Math.max(width, height));
  if (scale < 1) image = image.resize({ width: Math.round(width * scale), height: Math.round(height * scale), quality: 'best' });
  const file = themeImageFile(theme, situation);
  if (file) {
    try { fs.writeFileSync(file, image.toPNG()); } catch (error) { console.error('GitBell: could not save picture', error); }
  }
  model.setThemeImage(theme, situation, image.toDataURL());
}

function removeThemeImage(situation) {
  if (!SITUATIONS.includes(situation)) return;
  const theme = model.currentTheme();
  const file = themeImageFile(theme, situation);
  if (file) fs.rmSync(file, { force: true });
  model.setThemeImage(theme, situation, null);
}

const { parseCharacterFilename } = require('./image-import');

/** 기본 그림 폴더를 지켜보는 것. 폴더를 바꾸거나 지우면 닫는다. */
let picturesWatcher = null;
let picturesReloadTimer = null;

/** 그림 파일을 THEME_IMAGE_MAX에 맞게 줄여 data: 주소로. 읽지 못하면 null. */
function readScaledImage(file) {
  let image = nativeImage.createFromPath(file);
  if (image.isEmpty()) return null;
  const { width, height } = image.getSize();
  const scale = Math.min(1, THEME_IMAGE_MAX / Math.max(width, height));
  if (scale < 1) image = image.resize({ width: Math.round(width * scale), height: Math.round(height * scale), quality: 'best' });
  return image.toDataURL();
}

/**
 * 기본 그림 폴더를 읽어 캐릭터 테마별 기본 그림으로 넘긴다. 데이터 폴더에 복사하지 않고 켤 때마다 다시 읽는다.
 * {캐릭터}-{상황}.png는 그 상황에, {캐릭터}.png는 그 캐릭터의 나머지 상황에 쓴다.
 */
function loadPicturesFolder() {
  const folder = model.settings.picturesFolder;
  const images = {};
  let files = [];
  if (folder) {
    try { files = fs.readdirSync(folder).sort(); } catch { files = []; }
  }
  const parsed = files.map((name) => ({ name, ...parseCharacterFilename(name) })).filter((entry) => entry.theme);
  // 상황을 적은 파일이 캐릭터 이름만 적은 파일보다 먼저다.
  for (const entry of [...parsed.filter((e) => e.situation), ...parsed.filter((e) => !e.situation)]) {
    const pictures = images[entry.theme] || (images[entry.theme] = {});
    const situations = entry.situation ? [entry.situation] : SITUATIONS.filter((situation) => !pictures[situation]);
    if (situations.every((situation) => pictures[situation])) continue;
    const dataURL = readScaledImage(path.join(folder, entry.name));
    if (!dataURL) continue;
    for (const situation of situations) if (!pictures[situation]) pictures[situation] = dataURL;
  }
  model.setFolderImages(images);
}

function watchPicturesFolder() {
  if (picturesWatcher) picturesWatcher.close();
  picturesWatcher = null;
  const folder = model.settings.picturesFolder;
  if (!folder) return;
  try {
    picturesWatcher = fs.watch(folder, () => {
      clearTimeout(picturesReloadTimer);
      picturesReloadTimer = setTimeout(loadPicturesFolder, 300);
    });
    picturesWatcher.on('error', () => {});
  } catch {
    picturesWatcher = null;
  }
}

async function choosePicturesFolder() {
  pickingFile = true;
  let result;
  try {
    result = await dialog.showOpenDialog(panel, {
      title: l10n.t('Choose a folder with pictures'),
      properties: ['openDirectory'],
    });
  } finally {
    pickingFile = false;
    if (panel.isVisible()) panel.focus();
  }
  if (result.canceled || !result.filePaths[0]) return;
  model.setPicturesFolder(result.filePaths[0]);
  loadPicturesFolder();
  watchPicturesFolder();
}

function clearPicturesFolder() {
  model.setPicturesFolder(null);
  loadPicturesFolder();
  watchPicturesFolder();
}

// MARK: 화면과 주고받기

/** 화면이 부를 수 있는 동작. 이름으로만 부르고, 주소 같은 값은 앱이 정한다. */
function registerIPC() {
  const actions = {
    // 사용자가 직접 누른 새로고침이라 조용한 저장소도 모두 읽는다.
    refresh: () => model.refresh({ readAll: true }),
    setQuery: (patch) => model.setQuery(patch),
    resetFilters: () => model.resetFilters(),
    setShowingSearch: (on) => model.setShowingSearch(on),
    setShowingSettings: (on) => model.setShowingSettings(on),
    setShowingReviews: (on) => model.setShowingReviews(on),
    openPullRequest: (repo, number) => model.openPullRequest(String(repo), Number(number)),
    open: (id) => model.open(id),
    markRead: (id) => model.markRead(id),
    markRepoRead: (repo) => model.markRepoRead(repo),
    markSectionRead: (sectionId) => model.markSectionRead(sectionId),
    undoMarkRead: () => model.undoMarkRead(),
    markUnread: (id) => model.markUnread(id),
    copyLink: (id) => model.copyLink(id),
    hideRepository: (repo) => model.hideRepository(repo),
    showRepository: (repo) => model.showRepository(repo),
    openLink: (target) => model.openLink(target),
    setNotificationPrefs: (patch) => model.setNotificationPrefs(patch),
    setGroup: (group, enabled) => model.setGroup(group, enabled),
    setDisplay: (patch) => model.setDisplay(patch),
    setRefreshMinutes: (minutes) => model.setRefreshMinutes(minutes),
    setIncludeOwnActivity: (on) => model.setIncludeOwnActivity(on),
    setShowsCountInTray: (on) => model.setShowsCountInTray(on),
    setLaunchAtLogin: (on) => model.setLaunchAtLogin(on),
    snooze: (id, choice) => model.snooze(id, choice),
    unsnooze: (id) => model.unsnooze(id),
    pauseNotifications: (choice) => model.pauseNotifications(choice),
    setRepoLevel: (repo, level) => model.setRepoLevel(repo, level),
    saveView: (name) => model.saveView(name),
    applyView: (id) => model.applyView(id),
    deleteView: (id) => model.deleteView(id),
    setOptions: (patch) => model.setOptions(patch),
    pickThemeImage: (situation) => pickThemeImage(situation),
    removeThemeImage: (situation) => removeThemeImage(situation),
    choosePicturesFolder: () => choosePicturesFolder(),
    clearPicturesFolder: () => clearPicturesFolder(),
    sendTestNotification: () => model.sendTestNotification(),
    openUpdate: () => model.openUpdate(),
    networkOnline: () => model.networkOnline(),
    saveToken: (token) => model.saveToken(token),
    removeSavedToken: () => model.removeSavedToken(),
    openNotificationSettings: () => { if (NOTIFICATION_SETTINGS) shell.openExternal(NOTIFICATION_SETTINGS); },
    hidePanel: () => hidePanel(),
    quit: () => app.quit(),
  };
  const fromPanel = (event) => event.sender === panel.webContents;

  ipcMain.handle('init', (event) => {
    if (!fromPanel(event)) return null;
    const accent = process.platform === 'win32' ? systemPreferences.getAccentColor() : '';
    return {
      locale: l10n.locale,
      platform: process.platform,
      strings: l10n.korean ? Object.fromEntries(require('./l10n').loadKoreanStrings()) : {},
      singular: require('./l10n').SINGULAR,
      accent: /^[0-9a-f]{6}/i.test(accent) ? `#${accent.slice(0, 6)}` : null,
      maxHeight: maxPanelHeight(),
      view: model.viewModel(),
    };
  });
  ipcMain.handle('action', async (event, name, ...args) => {
    if (!fromPanel(event) || !Object.hasOwn(actions, name)) return;
    await actions[name](...args);
  });
  ipcMain.on('resize', (event, height) => {
    if (fromPanel(event) && Number.isFinite(height)) resizePanel(height);
  });
  ipcMain.on('tray-image', (event, images) => {
    if (fromPanel(event)) setTrayImage(images);
  });
  panel.webContents.on('did-finish-load', () => {
    lastTrayKey = '';
    updateTray();
    // 불러오는 동안 바뀐 자료(--show로 바로 연 패널의 '마지막으로 본 뒤' 등)를 다시 보낸다.
    panel.webContents.send('view', model.viewModel());
  });
}
