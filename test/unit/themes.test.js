// 테마 설정: 저장된 값 정리와 화면 색 계산.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { AppModel, normalizeSettings, THEMES, SITUATIONS } = require('../../src/app-model');
const { createMemoryStore } = require('../../src/file-store');
const { createL10n } = require('../../src/l10n');

test('테마 설정: 모르는 테마·잘못된 색은 기본값으로, 색은 소문자로', () => {
  assert.equal(normalizeSettings({}).theme, 'default');
  assert.equal(normalizeSettings({}).accent, null);
  assert.equal(normalizeSettings({ theme: 'usagi', accent: '#ABCDEF' }).theme, 'usagi');
  assert.equal(normalizeSettings({ theme: 'usagi', accent: '#ABCDEF' }).accent, '#abcdef');
  assert.equal(normalizeSettings({ theme: 'unknown', accent: 'red' }).theme, 'default');
  assert.equal(normalizeSettings({ theme: 'unknown', accent: 'red' }).accent, null);
  // 상황별 그림은 끄기 전까지 켜져 있다.
  assert.equal(normalizeSettings({}).showsPictures, true);
  assert.equal(normalizeSettings({ showsPictures: false }).showsPictures, false);
});

test('상황별 그림: 테마·상황마다 따로 기억하고, 모르는 상황·그림이 아닌 값은 받지 않는다', () => {
  const model = { emit() {} };
  const set = (...args) => AppModel.prototype.setThemeImage.call(model, ...args);
  set('usagi', 'new', 'data:image/png;base64,AAAA');
  set('usagi', 'busy', 'data:image/png;base64,BBBB');
  set('chiikawa', 'new', 'data:image/png;base64,CCCC');
  set('usagi', 'unknown', 'data:image/png;base64,DDDD');
  set('usagi', 'rest', 'https://example.com/a.png');
  assert.deepEqual(model.themeImages, {
    usagi: { new: 'data:image/png;base64,AAAA', busy: 'data:image/png;base64,BBBB' },
    chiikawa: { new: 'data:image/png;base64,CCCC' },
  });
  set('usagi', 'new', null);
  assert.deepEqual(model.themeImages.usagi, { busy: 'data:image/png;base64,BBBB' });
});

test('기본 그림 폴더: 경로를 기억하고, 칸마다 고른 내 그림이 폴더 그림보다 먼저다', () => {
  assert.equal(normalizeSettings({}).picturesFolder, null);
  assert.equal(normalizeSettings({ picturesFolder: '/Users/me/Pictures/gitbell' }).picturesFolder, '/Users/me/Pictures/gitbell');
  assert.equal(normalizeSettings({ picturesFolder: '' }).picturesFolder, null);
  assert.equal(normalizeSettings({ picturesFolder: 3 }).picturesFolder, null);

  const model = new AppModel({
    store: createMemoryStore(),
    tokens: { resolve: async () => null },
    createAPI: () => ({}),
    notifier: {},
    system: { getLaunchAtLogin: () => false },
    l10n: createL10n({ korean: false }),
    version: '0.0.0',
  });
  model.setOptions({ theme: 'usagi' });
  model.setPicturesFolder('/p');
  model.setFolderImages({
    usagi: { new: 'data:image/png;base64,FOLDER1', busy: 'data:image/png;base64,FOLDER2', unknown: 'data:image/png;base64,X' },
    nobody: { new: 'data:image/png;base64,X' },
    chiikawa: { rest: 'https://example.com/a.png' },
  });
  assert.deepEqual(model.folderImages, { usagi: { new: 'data:image/png;base64,FOLDER1', busy: 'data:image/png;base64,FOLDER2' } });
  model.setThemeImage('usagi', 'busy', 'data:image/png;base64,MINE');

  let settings = model.viewModel().settings;
  assert.deepEqual(settings.pictures, { new: 'data:image/png;base64,FOLDER1', busy: 'data:image/png;base64,MINE' });
  assert.deepEqual(settings.customPictures, ['busy']);
  assert.equal(settings.picturesFolder, '/p');

  // 내 그림을 지우면 폴더 그림으로 돌아가고, 폴더를 지우면 경로도 잊는다.
  model.setThemeImage('usagi', 'busy', null);
  model.setPicturesFolder(null);
  settings = model.viewModel().settings;
  assert.equal(settings.pictures.busy, 'data:image/png;base64,FOLDER2');
  assert.deepEqual(settings.customPictures, []);
  assert.equal(settings.picturesFolder, null);
});

test('테마 색: 화면의 테마 목록이 설정과 같고, 글자 대비를 맞춘다', () => {
  const context = {};
  vm.createContext(context);
  vm.runInContext(`${fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'renderer', 'themes.js'), 'utf8')}
    ;this.THEMES = THEMES; this.applyTheme = applyTheme; this.contrast = contrast; this.SITUATIONS = SITUATIONS;
    this.CAT_BELL = 'M0 0'; this.CLAPPER = 'M0 0'; this.mascot = mascot;`, context);
  assert.deepEqual([...context.THEMES.map((theme) => theme.id)], THEMES);
  // 화면의 상황 목록도 설정과 같고, 상황마다 다른 표정을 그린다.
  assert.deepEqual([...context.SITUATIONS.map(([id]) => id)], SITUATIONS);
  assert.equal(new Set(SITUATIONS.map((situation) => context.mascot(situation))).size, SITUATIONS.length);
  const apply = (settings, system) => {
    const root = { dataset: {}, values: {}, style: { setProperty(key, value) { root.values[key] = value; }, removeProperty(key) { delete root.values[key]; } } };
    context.applyTheme(root, settings, system);
    return root;
  };
  for (const { id } of context.THEMES) {
    const { values } = apply({ theme: id });
    // 밝은 화면에서 포인트 색 글자는 바탕과 4.5:1 이상, 포인트 색 바탕 위 글자는 흰색·검은색 중 대비가 큰 쪽.
    assert.ok(context.contrast(values['--accent-ink'], '#f3f3f3') >= 4.5, id);
    assert.ok(context.contrast(values['--on-accent'], values['--accent']) >= 3.5, id);
  }
  // 기본 테마는 Windows 강조색을 따르고, 고른 포인트 색이 있으면 그것이 먼저다.
  assert.equal(apply({ theme: 'default' }, '#ff0066').values['--accent'], '#ff0066');
  assert.equal(apply({ theme: 'default', accent: '#123456' }, '#ff0066').values['--accent'], '#123456');
  assert.equal(apply({ theme: 'usagi' }, '#ff0066').values['--accent'], '#e9ad1c');
  assert.equal(apply({ theme: 'usagi' }).dataset.theme, 'usagi');
});
