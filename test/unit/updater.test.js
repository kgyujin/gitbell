// 앱 안 업데이트(src/updater.js): 받을 파일 고르기, sha256 확인, OS별로 바꾸는 방법, 실패했을 때 쓰던 앱이 남는지.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const { createUpdater, assetName, updateTarget, download, replaceBundle, RELAUNCH } = require('../../src/updater');
const installer = require('../../bin/gitbell');

const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gitbell-update-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** Release 정보와 설치 파일을 주는 가짜 fetch. asset으로 Release 정보의 값을 바꾼다. */
function fakeFetch({ name, content, asset = {} }) {
  const urls = [];
  const fetch = async (url) => {
    urls.push(url);
    if (url.startsWith('https://api.github.com/')) {
      return Response.json({ assets: [{ name, size: content.length, digest: `sha256:${sha256(content)}`, ...asset }] });
    }
    // 여러 조각으로 나눠 준다.
    const parts = [content.subarray(0, 3), content.subarray(3)];
    return new Response(new ReadableStream({ pull(controller) {
      if (parts.length) controller.enqueue(new Uint8Array(parts.shift()));
      else controller.close();
    } }));
  };
  return { fetch, urls };
}

test('업데이트: npx 설치기와 같은 파일을 받는다', () => {
  for (const platform of ['darwin', 'win32', 'linux']) {
    for (const arch of ['x64', 'arm64']) {
      assert.equal(assetName('1.2.3', platform, arch), installer.assetName('1.2.3', platform, arch), `${platform} ${arch}`);
    }
  }
});

test('업데이트: 스스로 바꿀 수 있는 설치본인지 가린다', (t) => {
  const dir = tempDir(t);
  const appImage = path.join(dir, 'GitBell.AppImage');
  fs.writeFileSync(appImage, '');
  const linux = { platform: 'linux', arch: 'x64', execPath: '/tmp/.mount/gitbell', isPackaged: true, env: { APPIMAGE: appImage } };
  assert.deepEqual(updateTarget(linux), { kind: 'appImage', target: appImage });
  assert.equal(updateTarget({ ...linux, env: {} }), null, '.deb로 설치한 앱은 관리자 권한이 필요하다');
  assert.equal(updateTarget({ ...linux, arch: 'arm64' }), null, '받을 파일이 없는 CPU');
  assert.equal(updateTarget({ ...linux, isPackaged: false }), null, '개발 중 실행');

  assert.deepEqual(updateTarget({ platform: 'win32', arch: 'x64', execPath: 'C:\\GitBell.exe', isPackaged: true, env: {} }), { kind: 'installer' });

  const mac = (execPath) => updateTarget({ platform: 'darwin', arch: 'arm64', execPath, isPackaged: true, env: {} });
  assert.equal(mac('/Volumes/GitBell/GitBell.app/Contents/MacOS/GitBell'), null, '디스크 이미지에서 바로 연 앱');
  assert.equal(mac('/private/var/folders/x/AppTranslocation/1/d/GitBell.app/Contents/MacOS/GitBell'), null, 'macOS가 임시 자리에서 연 앱');
});

test('업데이트(Windows): 확인한 설치 파일을 실행한 뒤에 앱을 끝낸다', async (t) => {
  const dir = path.join(tempDir(t), 'updates');
  const content = Buffer.from('installer-bytes');
  const { fetch, urls } = fakeFetch({ name: 'GitBell-1.2.3-win-x64.exe', content });
  const steps = [];
  const percents = [];
  const updater = createUpdater({ dir, fetch, isPackaged: true, platform: 'win32', arch: 'x64', env: {},
    beforeRestart: async () => { steps.push('flush'); },
    launch: async (file, args) => { steps.push([path.basename(file), args, fs.readFileSync(file).equals(content)]); },
    quit: () => steps.push('quit') });
  assert.equal(updater.canInstall(), true);
  await updater.install('1.2.3', (percent) => percents.push(percent));
  assert.deepEqual(steps, ['flush', ['GitBell-1.2.3-win-x64.exe', ['--updated', '/S', '--force-run'], true], 'quit']);
  assert.deepEqual(percents, [20, 100]);
  assert.deepEqual(urls, ['https://api.github.com/repos/kgyujin/gitbell/releases/tags/v1.2.3',
    'https://github.com/kgyujin/gitbell/releases/download/v1.2.3/GitBell-1.2.3-win-x64.exe']);
  updater.cleanUp();
  assert.equal(fs.existsSync(dir), false);
});

test('업데이트: 확인하지 못한 파일은 실행하지 않고, 앱도 끝내지 않는다', async (t) => {
  const dir = path.join(tempDir(t), 'updates');
  const name = 'GitBell-1.2.3-win-x64.exe';
  const content = Buffer.from('installer-bytes');
  const attempt = (asset, version = '1.2.3', extra = {}) => createUpdater({ dir, isPackaged: true, platform: 'win32', arch: 'x64', env: {},
    fetch: fakeFetch({ name, content, asset }).fetch,
    launch: () => assert.fail('실행하면 안 된다'), quit: () => assert.fail('끝내면 안 된다'), ...extra }).install(version);
  await assert.rejects(attempt({ digest: `sha256:${'0'.repeat(64)}` }), /does not match/);
  assert.equal(fs.existsSync(path.join(dir, name)), false, '다른 파일은 남기지 않는다');
  await assert.rejects(attempt({ digest: null }), /no verifiable/, 'sha256을 모르면 설치하지 않는다');
  await assert.rejects(attempt({ size: 5 }), /larger/);
  await assert.rejects(attempt({ size: 500 }), /does not match/, '받다가 끊긴 파일');
  await assert.rejects(attempt({ name: 'other.exe' }), /no verifiable/);
  await assert.rejects(attempt({}, '../../evil'), /unexpected version/);
  await assert.rejects(attempt({}, '1.2.3', { launch: async () => { throw new Error('blocked'); } }), /blocked/, '백신이 막으면 그대로 돈다');
});

test('업데이트: 받는 중에 소식이 끊기면 멈춘다', async (t) => {
  const file = path.join(tempDir(t), 'file');
  const fetch = async (_url, { signal }) => new Response(new ReadableStream({ start(controller) {
    controller.enqueue(new Uint8Array([1]));
    signal.addEventListener('abort', () => controller.error(signal.reason));
  } }));
  await assert.rejects(download({ fetch, url: 'https://example.com', file, size: 10, sha256: 'x', stallMs: 30 }), /stalled/);
  assert.equal(fs.existsSync(file), false);
});

test('업데이트(Linux): AppImage를 같은 자리에서 바꾸고 새 파일로 다시 켠다', async (t) => {
  const root = tempDir(t);
  const appImage = path.join(root, 'GitBell.AppImage');
  fs.writeFileSync(appImage, 'old');
  const content = Buffer.from('new-app-image');
  const { fetch } = fakeFetch({ name: 'GitBell-1.2.3-linux-x86_64.AppImage', content });
  let launched = null;
  await createUpdater({ dir: path.join(root, 'updates'), fetch, isPackaged: true, platform: 'linux', arch: 'x64',
    execPath: '/tmp/.mount/gitbell', env: { APPIMAGE: appImage, APPDIR: '/tmp/.mount', HOME: '/home/a' },
    launch: async (...args) => { launched = args; }, quit() {} }).install('1.2.3');
  assert.equal(fs.readFileSync(appImage, 'utf8'), 'new-app-image');
  if (process.platform !== 'win32') assert.equal(fs.statSync(appImage).mode & 0o777, 0o755);
  assert.equal(fs.existsSync(`${appImage}.new`), false);
  assert.deepEqual(launched, ['/bin/sh', ['-c', RELAUNCH.appImage, 'sh', String(process.pid), appImage], { HOME: '/home/a' }]);
});

test('업데이트: 다시 켜는 명령은 앞 앱이 끝난 뒤에 새 앱을 실행한다', { skip: process.platform === 'win32' }, async (t) => {
  const root = tempDir(t);
  const app = path.join(root, 'Git Bell.AppImage');
  fs.writeFileSync(app, `#!/bin/sh\necho started > "${root}/started"\n`, { mode: 0o755 });
  const previous = spawn('sleep', ['30']);
  const relaunch = spawn('/bin/sh', ['-c', RELAUNCH.appImage, 'sh', String(previous.pid), app]);
  const closed = new Promise((resolve) => relaunch.once('close', resolve));
  await new Promise((resolve) => setTimeout(resolve, 600));
  assert.equal(fs.existsSync(path.join(root, 'started')), false, '앞 앱이 도는 동안에는 기다린다');
  previous.kill();
  await closed;
  assert.equal(fs.readFileSync(path.join(root, 'started'), 'utf8').trim(), 'started');
});

test('업데이트(macOS): 디스크 이미지의 앱으로 바꾸고, 앱이 없는 이미지면 쓰던 앱을 남긴다', { skip: process.platform !== 'darwin' }, async (t) => {
  const root = tempDir(t);
  const makeApp = (dir, text) => {
    fs.mkdirSync(path.join(dir, 'Contents', 'MacOS'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'Contents', 'MacOS', 'GitBell'), text);
  };
  const makeImage = (name, folder) => {
    const file = path.join(root, name);
    const result = spawnSync('hdiutil', ['create', '-quiet', '-srcfolder', folder, '-volname', 'GitBell', '-format', 'UDZO', file], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return file;
  };
  const target = path.join(root, 'Applications', 'GitBell.app');
  const binary = path.join(target, 'Contents', 'MacOS', 'GitBell');
  makeApp(target, 'old');
  makeApp(path.join(root, 'good', 'GitBell.app'), 'new');
  fs.mkdirSync(path.join(root, 'bad'));
  fs.writeFileSync(path.join(root, 'bad', 'readme.txt'), 'no app');

  await assert.rejects(replaceBundle(makeImage('bad.dmg', path.join(root, 'bad')), target));
  assert.equal(fs.readFileSync(binary, 'utf8'), 'old');
  await replaceBundle(makeImage('good.dmg', path.join(root, 'good')), target);
  assert.equal(fs.readFileSync(binary, 'utf8'), 'new');
  assert.deepEqual(fs.readdirSync(path.dirname(target)).sort(), ['GitBell.app', 'GitBell.app.old'], '예전 앱은 다시 켤 때 지운다');
});
