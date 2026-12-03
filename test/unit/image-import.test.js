// 폴더 가져오기: 파일 이름 → (테마, 상황) 해석.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseImageFilename, SITUATION_ALIASES, THEME_ALIASES } = require('../../src/image-import');

test('영어 상황 이름 → 현재 테마에 매핑', () => {
  assert.deepEqual(parseImageFilename('new.png', 'chiikawa'), { theme: 'chiikawa', situation: 'new' });
  assert.deepEqual(parseImageFilename('busy.jpg', 'default'), { theme: 'default', situation: 'busy' });
  assert.deepEqual(parseImageFilename('problem.gif', 'usagi'), { theme: 'usagi', situation: 'problem' });
  assert.deepEqual(parseImageFilename('rest.webp', 'shisa'), { theme: 'shisa', situation: 'rest' });
  assert.deepEqual(parseImageFilename('paused.jpeg', 'rakko'), { theme: 'rakko', situation: 'paused' });
});

test('한글 상황 이름 → 현재 테마에 매핑', () => {
  assert.deepEqual(parseImageFilename('새알림.png', 'chiikawa'), { theme: 'chiikawa', situation: 'new' });
  assert.deepEqual(parseImageFilename('바쁨.jpg', 'default'), { theme: 'default', situation: 'busy' });
  assert.deepEqual(parseImageFilename('문제.gif', 'usagi'), { theme: 'usagi', situation: 'problem' });
  assert.deepEqual(parseImageFilename('쉬기.webp', 'shisa'), { theme: 'shisa', situation: 'rest' });
  assert.deepEqual(parseImageFilename('멈춤.jpeg', 'rakko'), { theme: 'rakko', situation: 'paused' });
});

test('테마-상황 형식(영어)', () => {
  assert.deepEqual(parseImageFilename('chiikawa-new.png', 'default'), { theme: 'chiikawa', situation: 'new' });
  assert.deepEqual(parseImageFilename('usagi-busy.jpg', 'default'), { theme: 'usagi', situation: 'busy' });
  assert.deepEqual(parseImageFilename('rakko-rest.webp', 'chiikawa'), { theme: 'rakko', situation: 'rest' });
});

test('테마-상황 형식(한글)', () => {
  assert.deepEqual(parseImageFilename('치이카와-새알림.png', 'default'), { theme: 'chiikawa', situation: 'new' });
  assert.deepEqual(parseImageFilename('우사기-바쁨.jpg', 'default'), { theme: 'usagi', situation: 'busy' });
  assert.deepEqual(parseImageFilename('랏코-쉬기.webp', 'chiikawa'), { theme: 'rakko', situation: 'rest' });
});

test('테마-상황 혼합(영+한, 한+영)', () => {
  assert.deepEqual(parseImageFilename('chiikawa-새알림.png', 'default'), { theme: 'chiikawa', situation: 'new' });
  assert.deepEqual(parseImageFilename('치이카와-busy.png', 'default'), { theme: 'chiikawa', situation: 'busy' });
});

test('대소문자 무시', () => {
  assert.deepEqual(parseImageFilename('NEW.PNG', 'default'), { theme: 'default', situation: 'new' });
  assert.deepEqual(parseImageFilename('Chiikawa-Busy.JPG', 'default'), { theme: 'chiikawa', situation: 'busy' });
});

test('지원하지 않는 확장자 → null', () => {
  assert.equal(parseImageFilename('new.svg', 'default'), null);
  assert.equal(parseImageFilename('busy.txt', 'default'), null);
  assert.equal(parseImageFilename('rest.bmp', 'default'), null);
});

test('잘못된 이름 → null', () => {
  assert.equal(parseImageFilename('.png', 'default'), null);
  assert.equal(parseImageFilename('hello.png', 'default'), null);
  assert.equal(parseImageFilename('unknown-new.png', 'default'), null);
  assert.equal(parseImageFilename('chiikawa-hello.png', 'default'), null);
  assert.equal(parseImageFilename('no-extension', 'default'), null);
});

test('SITUATION_ALIASES가 모든 상황 포함', () => {
  for (const s of ['new', 'busy', 'problem', 'rest', 'paused']) assert.equal(SITUATION_ALIASES[s], s);
});

test('THEME_ALIASES가 모든 테마 포함', () => {
  for (const t of ['default', 'chiikawa', 'hachiware', 'usagi', 'momonga', 'kurimanju', 'rakko', 'shisa', 'furuhonya']) {
    assert.equal(THEME_ALIASES[t], t);
  }
});
