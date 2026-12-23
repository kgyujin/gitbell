// CI 전용: 설치된 GitBell을 앱 안 업데이트(src/updater.js)와 같은 방법으로 실제 Release 버전으로 바꾼다.
// 앱 대신 이 스크립트가 받아서 설치하고, 앱이 스스로 끝나는 것은 GitBell 프로세스를 끝내는 것으로 대신한다.
// 설치된 GitBell을 정말로 끄고 바꾸므로 개발 PC에서는 돌리지 않는다.
// 쓰는 법: node test/ci/update-in-place.js <버전>
'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createUpdater } = require('../../src/updater');

if (!process.env.CI) throw new Error('This replaces the installed GitBell. It only runs in CI.');

const HOME = os.homedir();
const INSTALLED = {
  win32: () => path.join(process.env.LOCALAPPDATA, 'Programs', 'GitBell', 'GitBell.exe'),
  darwin: () => path.join(HOME, 'Applications', 'GitBell.app', 'Contents', 'MacOS', 'GitBell'),
  linux: () => path.join(HOME, 'Applications', 'GitBell.AppImage'),
}[process.platform]();

function quit() {
  if (process.platform === 'win32') spawnSync('taskkill', ['/F', '/IM', 'GitBell.exe']);
  else spawnSync('pkill', ['-x', process.platform === 'darwin' ? 'GitBell' : 'gitbell']);
}

const updater = createUpdater({
  dir: fs.mkdtempSync(path.join(os.tmpdir(), 'gitbell-update-')),
  fetch, isPackaged: true, execPath: INSTALLED, env: { ...process.env, APPIMAGE: INSTALLED }, quit,
});
if (!updater.canInstall()) throw new Error(`cannot update ${INSTALLED}`);
updater.install(process.argv[2]).then(() => console.log(`Updating ${INSTALLED} to ${process.argv[2]}`), (error) => {
  console.error(error);
  process.exitCode = 1;
});
