// 앱 안에서 새 버전으로 바꾼다: GitHub Release의 설치 파일을 받고, sha256을 확인하고, 설치한 뒤 다시 켠다.
//
// Windows: 설치 파일(NSIS)을 창 없이 실행한다. 설치 파일이 앱이 끝나기를 기다렸다가 바꾸고 다시 켠다.
// macOS:   .dmg 안의 앱을 옆에 복사한 뒤 지금 앱과 바꾼다. 코드 서명이 없어 Electron autoUpdater(Squirrel.Mac)는 쓸 수 없다.
// Linux:   AppImage 파일을 바꾼다. .deb로 설치한 앱은 관리자 권한이 필요해 여기서 바꾸지 않는다(내려받기 페이지를 연다).
//
// 받은 파일은 Release가 알려 주는 sha256과 같을 때만 실행한다. sha256을 알 수 없으면 설치하지 않는다.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const childProcess = require('node:child_process');

const REPO = 'kgyujin/gitbell';
/** 이 시간 동안 한 바이트도 오지 않으면 끊긴 것으로 본다. */
const STALL_MS = 60 * 1000;

/** 이 OS·CPU에 맞는 Release 파일 이름(bin/gitbell.js와 같다). 맞는 파일이 없으면 null. */
function assetName(version, platform, arch) {
  if (platform === 'darwin') return `GitBell-${version}-mac-universal.dmg`;
  if (platform === 'win32') return `GitBell-${version}-win-${arch === 'arm64' ? 'arm64' : 'x64'}.exe`;
  if (platform === 'linux' && arch === 'x64') return `GitBell-${version}-linux-x86_64.AppImage`;
  return null;
}

function isWritable(target) {
  try {
    fs.accessSync(target, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * 바꿀 대상. 이 앱을 스스로 바꿀 수 없으면 null(개발 중 실행, .deb, 디스크 이미지에서 바로 연 앱, 쓸 수 없는 폴더).
 * @returns {{kind: 'installer'} | {kind: 'bundle' | 'appImage', target: string} | null}
 */
function updateTarget({ platform, arch, execPath, isPackaged, env }) {
  if (!isPackaged || !assetName('0', platform, arch)) return null;
  if (platform === 'win32') return { kind: 'installer' };
  if (platform === 'darwin') {
    const target = path.posix.resolve(execPath, '../../..');
    // 격리된 앱은 macOS가 임시 자리(AppTranslocation)에서 열어, 그 자리를 바꿔도 원래 앱은 그대로다.
    if (!target.endsWith('.app') || target.includes('/AppTranslocation/') || target.startsWith('/Volumes/')) return null;
    return isWritable(target) && isWritable(path.dirname(target)) ? { kind: 'bundle', target } : null;
  }
  const target = env.APPIMAGE;
  return target && fs.existsSync(target) && isWritable(path.dirname(target)) ? { kind: 'appImage', target } : null;
}

/** Release에서 이 파일의 크기와 sha256을 읽는다. 하나라도 없으면 던진다. */
async function releaseAsset(fetch, version, name) {
  const response = await fetch(`https://api.github.com/repos/${REPO}/releases/tags/v${version}`, {
    headers: { 'User-Agent': 'GitBell', Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`release v${version}: HTTP ${response.status}`);
  const { assets } = await response.json();
  const asset = Array.isArray(assets) ? assets.find((item) => item.name === name) : null;
  if (!asset || !(asset.size > 0) || !/^sha256:[0-9a-f]{64}$/i.test(asset.digest || '')) {
    throw new Error(`release v${version}: no verifiable ${name}`);
  }
  return { size: asset.size, sha256: asset.digest.slice('sha256:'.length).toLowerCase() };
}

/** 파일로 받으면서 크기와 sha256을 확인한다. 다르면 지우고 던진다. onProgress(0~100)는 값이 바뀔 때만 부른다. */
async function download({ fetch, url, file, size, sha256, onProgress = () => {}, stallMs = STALL_MS }) {
  const abort = new AbortController();
  let stall = null;
  const waitForMore = () => {
    clearTimeout(stall);
    stall = setTimeout(() => abort.abort(new Error('download stalled')), stallMs);
  };
  const output = await fs.promises.open(file, 'w');
  try {
    waitForMore();
    const response = await fetch(url, { headers: { 'User-Agent': 'GitBell' }, signal: abort.signal });
    if (!response.ok || !response.body) throw new Error(`download: HTTP ${response.status}`);
    const hash = crypto.createHash('sha256');
    const reader = response.body.getReader();
    let received = 0;
    let percent = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      waitForMore();
      received += value.byteLength;
      if (received > size) {
        abort.abort();
        throw new Error('download: larger than the release file');
      }
      hash.update(value);
      // writeFile은 이 핸들의 지금 자리에 이어 쓰고, 일부만 써졌을 때도 끝까지 쓴다.
      await output.writeFile(value);
      const next = Math.floor((received / size) * 100);
      if (next !== percent) {
        percent = next;
        onProgress(percent);
      }
    }
    if (received !== size || hash.digest('hex') !== sha256) throw new Error('download: does not match the release file');
    await output.close();
  } catch (error) {
    await output.close().catch(() => {});
    fs.rmSync(file, { force: true });
    throw error;
  } finally {
    clearTimeout(stall);
  }
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    childProcess.execFile(command, args, { timeout: 5 * 60 * 1000 }, (error, stdout, stderr) => {
      if (error) reject(new Error(`${path.basename(command)}: ${String(stderr || error.message).trim()}`));
      else resolve(stdout);
    });
  });
}

/** 이 앱이 끝난 뒤에도 도는 프로세스를 띄운다. 실행하지 못하면(백신이 막음 등) 던진다. */
function spawnDetached(command, args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = childProcess.spawn(command, args, { detached: true, stdio: 'ignore', cwd: os.tmpdir(), env });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}

/** .dmg 안의 GitBell.app을 target 자리에 넣는다. 실패하면 쓰던 앱을 되돌린다. 예전 앱은 `${target}.old`에 남는다. */
async function replaceBundle(dmg, target) {
  const mount = fs.mkdtempSync(path.join(path.dirname(dmg), 'mount-'));
  const staged = `${target}.new`;
  const old = `${target}.old`;
  const clear = (item) => fs.rmSync(item, { recursive: true, force: true });
  clear(staged);
  await run('/usr/bin/hdiutil', ['attach', '-nobrowse', '-noautoopen', '-readonly', '-mountpoint', mount, dmg]);
  try {
    await run('/usr/bin/ditto', [path.join(mount, 'GitBell.app'), staged]);
  } catch (error) {
    clear(staged);
    throw error;
  } finally {
    await run('/usr/bin/hdiutil', ['detach', '-quiet', '-force', mount]).catch(() => {});
  }
  clear(old);
  fs.renameSync(target, old);
  try {
    fs.renameSync(staged, target);
  } catch (error) {
    fs.renameSync(old, target);
    clear(staged);
    throw error;
  }
}

/** 새 AppImage를 target 자리에 넣는다. 실행 중인 파일에는 덮어쓸 수 없어(ETXTBSY) 옆에 쓴 뒤 이름을 바꾼다. */
function replaceAppImage(file, target) {
  const staged = `${target}.new`;
  try {
    fs.copyFileSync(file, staged);
    fs.chmodSync(staged, 0o755);
    fs.renameSync(staged, target);
  } catch (error) {
    fs.rmSync(staged, { force: true });
    throw error;
  }
}

/** 앞 프로세스($1)가 끝나기를 최대 30초 기다린다. 중복 실행 잠금 때문에 먼저 켜면 새 앱이 바로 꺼진다. */
const WAIT_FOR_EXIT = 'i=0; while kill -0 "$1" 2>/dev/null && [ $i -lt 150 ]; do sleep 0.2; i=$((i+1)); done; ';
const RELAUNCH = {
  bundle: `${WAIT_FOR_EXIT}rm -rf "$2.old"; exec /usr/bin/open "$2"`,
  appImage: `${WAIT_FOR_EXIT}exec "$2"`,
};

/** AppImage 안에서 실행할 때 붙는 환경변수. 새 AppImage가 예전 값을 이어받지 않게 뺀다. */
function withoutAppImageEnv(env) {
  const { APPIMAGE, APPDIR, ARGV0, OWD, ...rest } = env;
  return rest;
}

/**
 * @param {object} options
 * @param {string} options.dir  받은 파일을 둘 폴더(앱이 끝난 뒤에도 남아야 해서 임시 폴더 대신 앱 데이터 폴더를 쓴다)
 * @param {(url: string, options?: object) => Promise<Response>} options.fetch
 * @param {boolean} options.isPackaged
 * @param {() => Promise<void>} [options.beforeRestart]  설치를 시작하기 직전에 할 일
 * @param {() => void} options.quit
 */
function createUpdater({ dir, fetch, isPackaged, quit, beforeRestart = async () => {},
  platform = process.platform, arch = process.arch, execPath = process.execPath, env = process.env, launch = spawnDetached }) {
  const target = () => updateTarget({ platform, arch, execPath, isPackaged, env });

  return {
    canInstall: () => target() != null,

    /** 받아서 설치하고 앱을 끝낸다(새 앱은 설치 뒤에 켜진다). 실패하면 던지고, 지금 앱은 그대로 돈다. */
    async install(version, onProgress) {
      // 버전은 주소와 파일 이름에 들어가므로 숫자와 점만 받는다.
      if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`unexpected version: ${version}`);
      const place = target();
      if (!place) throw new Error('this copy of GitBell cannot update itself');
      const name = assetName(version, platform, arch);
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, name);
      const asset = await releaseAsset(fetch, version, name);
      await download({ fetch, url: `https://github.com/${REPO}/releases/download/v${version}/${name}`, file, ...asset, onProgress });

      if (place.kind === 'bundle') await replaceBundle(file, place.target);
      if (place.kind === 'appImage') replaceAppImage(file, place.target);
      await beforeRestart();
      // --updated: 업데이트로 설치(앱이 끝나기를 기다리고 설정을 남긴다), /S: 창 없이, --force-run: 설치한 뒤 실행.
      if (place.kind === 'installer') await launch(file, ['--updated', '/S', '--force-run'], env);
      else await launch('/bin/sh', ['-c', RELAUNCH[place.kind], 'sh', String(process.pid), place.target], withoutAppImageEnv(env));
      quit();
    },

    /** 지난 업데이트가 남긴 설치 파일을 지운다. 아직 쓰는 중이면 다음에 지운다. */
    cleanUp() {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // 다음에 켤 때 다시 지운다.
      }
    },
  };
}

module.exports = { createUpdater, assetName, updateTarget, download, releaseAsset, replaceBundle, replaceAppImage, RELAUNCH };
