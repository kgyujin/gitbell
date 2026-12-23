// npx 설치기(bin/gitbell.js): OS·CPU에 맞는 Release 파일을 고른다.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const installer = require('../../bin/gitbell');

test('설치기: OS·CPU에 맞는 Release 파일을 고른다', () => {
  assert.equal(installer.assetName('0.6.1', 'darwin', 'arm64'), 'GitBell-0.6.1-mac-universal.dmg');
  assert.equal(installer.assetName('0.6.1', 'darwin', 'x64'), 'GitBell-0.6.1-mac-universal.dmg');
  assert.equal(installer.assetName('0.6.1', 'win32', 'x64'), 'GitBell-0.6.1-win-x64.exe');
  assert.equal(installer.assetName('0.6.1', 'win32', 'arm64'), 'GitBell-0.6.1-win-arm64.exe');
  assert.equal(installer.assetName('0.6.1', 'linux', 'x64'), 'GitBell-0.6.1-linux-x86_64.AppImage');
  assert.equal(installer.assetName('0.6.1', 'linux', 'arm64'), null, 'Linux arm64 설치 파일은 만들지 않는다');
  assert.equal(installer.assetURL('0.6.1', 'GitBell-0.6.1-win-x64.exe'),
    'https://github.com/kgyujin/gitbell/releases/download/v0.6.1/GitBell-0.6.1-win-x64.exe');
});

test('설치기: 받을 파일 이름이 electron-builder 설정과 맞는다', () => {
  const { build } = require('../../package.json');
  assert.equal(build.artifactName, 'GitBell-${version}-${os}-${arch}.${ext}');
  assert.deepEqual(build.mac.target[0].arch, ['universal']);
  assert.deepEqual(build.win.target[0].arch, ['x64', 'arm64']);
  assert.equal(build.nsis.buildUniversalInstaller, false, '두 CPU를 합친 큰 설치 파일은 만들지 않는다');
});

test('설치기: 0.5.x npx 설치본 자리를 안다(Windows)', () => {
  const paths = installer.windowsPaths({ LOCALAPPDATA: 'C:\\L', APPDATA: 'C:\\R' });
  assert.equal(paths.exe, path.join('C:\\L', 'Programs', 'GitBell', 'GitBell.exe'));
  assert.equal(paths.legacyApp, path.join('C:\\L', 'Programs', 'GitBell', 'windows'));
  assert.equal(paths.data, path.join('C:\\R', 'GitBell'));
});

// Windows에서는 이 테스트가 실제 레지스트리(로그인 항목)를 지우므로 다른 OS에서만 돌린다.
test('설치기: 0.5.x 흔적을 지울 때 0.6 설치본(같은 폴더)은 건드리지 않는다(Windows)', { skip: process.platform === 'win32' }, (t) => {
  const fs = require('node:fs');
  const os = require('node:os');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gitbell-legacy-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  t.mock.method(console, 'log', () => {});
  const paths = installer.windowsPaths({ LOCALAPPDATA: path.join(root, 'L'), APPDATA: path.join(root, 'R') });
  const touch = (file) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, ''); };

  // 0.6 설치본 + 남은 0.5.x 폴더: 0.5.x 폴더만 지운다.
  touch(paths.exe);
  touch(paths.uninstaller);
  touch(path.join(paths.legacyApp, 'package.json'));
  assert.equal(installer.removeLegacyWindows(paths), true);
  assert.equal(fs.existsSync(paths.legacyApp), false);
  assert.equal(fs.existsSync(paths.exe), true, '0.6 앱은 그대로');

  // 0.5.x만 있으면 폴더째 지운다.
  fs.rmSync(paths.installDir, { recursive: true });
  touch(path.join(paths.legacyApp, 'package.json'));
  assert.equal(installer.removeLegacyWindows(paths), true);
  assert.equal(fs.existsSync(paths.installDir), false);
});

test('설치기: gh가 없으면 gh 명령을 권하지 않는다', () => {
  assert.doesNotMatch(installer.connectHint({ status: null, error: new Error('ENOENT') }), /gh auth login/);
  assert.match(installer.connectHint({ status: 1 }), /gh auth login/);
  assert.match(installer.connectHint({ status: 0 }), /GitHub CLI/);
});

test('설치기: 버전·도움말을 보이고, 모르는 명령은 실패한다', () => {
  const run = (...args) => spawnSync(process.execPath, [path.join(__dirname, '../../bin/gitbell.js'), ...args],
    { encoding: 'utf8', env: { ...process.env, GITBELL_LANG: 'en' } });
  assert.equal(run('--version').stdout.trim(), require('../../package.json').version);
  assert.match(run('help').stdout, /npx gitbell uninstall --purge/);
  assert.equal(run('nope').status, 1);
});

test('설치기: 받은 파일을 Release의 sha256과 맞춰 보고, 다르면 설치하지 않는다', (t) => {
  const fs = require('node:fs');
  const os = require('node:os');
  const crypto = require('node:crypto');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gitbell-verify-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  t.mock.method(console, 'log', () => {});
  const file = path.join(dir, 'GitBell.exe');
  fs.writeFileSync(file, 'installer');
  const digest = `sha256:${crypto.createHash('sha256').update('installer').digest('hex')}`;
  assert.equal(installer.verify('0.6.5', 'GitBell.exe', file, digest), true);
  assert.throws(() => installer.verify('0.6.5', 'GitBell.exe', file, `sha256:${'0'.repeat(64)}`), /does not match|다릅니다/);
  assert.equal(installer.verify('0.6.5', 'GitBell.exe', file, null), false, 'Release 정보를 못 읽으면 확인 없이 계속');
});
