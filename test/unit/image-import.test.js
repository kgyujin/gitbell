// 폴더 가져오기: 파일 이름 → 캐릭터 테마 해석.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCharacterFilename, THEME_ALIASES } = require('../../src/image-import');

test('영어 캐릭터 이름 → 그 캐릭터', () => {
  assert.deepEqual(parseCharacterFilename('chiikawa.png'), { theme: 'chiikawa' });
  assert.deepEqual(parseCharacterFilename('hachiware.jpg'), { theme: 'hachiware' });
  assert.deepEqual(parseCharacterFilename('usagi.gif'), { theme: 'usagi' });
  assert.deepEqual(parseCharacterFilename('momonga.webp'), { theme: 'momonga' });
  assert.deepEqual(parseCharacterFilename('kurimanju.jpeg'), { theme: 'kurimanju' });
  assert.deepEqual(parseCharacterFilename('rakko.png'), { theme: 'rakko' });
  assert.deepEqual(parseCharacterFilename('shisa.png'), { theme: 'shisa' });
  assert.deepEqual(parseCharacterFilename('furuhonya.png'), { theme: 'furuhonya' });
});

test('한글 캐릭터 이름 → 그 캐릭터', () => {
  assert.deepEqual(parseCharacterFilename('치이카와.png'), { theme: 'chiikawa' });
  assert.deepEqual(parseCharacterFilename('하치와레.jpg'), { theme: 'hachiware' });
  assert.deepEqual(parseCharacterFilename('우사기.gif'), { theme: 'usagi' });
  assert.deepEqual(parseCharacterFilename('모몽가.webp'), { theme: 'momonga' });
  assert.deepEqual(parseCharacterFilename('쿠리만쥬.jpeg'), { theme: 'kurimanju' });
  assert.deepEqual(parseCharacterFilename('랏코.png'), { theme: 'rakko' });
  assert.deepEqual(parseCharacterFilename('시사.png'), { theme: 'shisa' });
  assert.deepEqual(parseCharacterFilename('후루혼야.png'), { theme: 'furuhonya' });
});

test('대소문자 무시', () => {
  assert.deepEqual(parseCharacterFilename('Usagi.WEBP'), { theme: 'usagi' });
  assert.deepEqual(parseCharacterFilename('CHIIKAWA.PNG'), { theme: 'chiikawa' });
});

test('default는 캐릭터가 아니다 → null', () => {
  assert.equal(parseCharacterFilename('default.png'), null);
  assert.equal(parseCharacterFilename('Default.png'), null);
});

test('상황 이름 → null', () => {
  assert.equal(parseCharacterFilename('new.png'), null);
  assert.equal(parseCharacterFilename('busy.jpg'), null);
  assert.equal(parseCharacterFilename('새알림.png'), null);
  assert.equal(parseCharacterFilename('멈춤.webp'), null);
});

test('테마-상황 형식 → null', () => {
  assert.equal(parseCharacterFilename('chiikawa-new.png'), null);
  assert.equal(parseCharacterFilename('치이카와-바쁨.jpg'), null);
});

test('모르는 이름 → null', () => {
  assert.equal(parseCharacterFilename('hello.png'), null);
  assert.equal(parseCharacterFilename('unknown.png'), null);
});

test('지원하지 않는 확장자 → null', () => {
  assert.equal(parseCharacterFilename('chiikawa.svg'), null);
  assert.equal(parseCharacterFilename('usagi.txt'), null);
  assert.equal(parseCharacterFilename('shisa.bmp'), null);
});

test('확장자 없음 → null', () => {
  assert.equal(parseCharacterFilename('chiikawa'), null);
  assert.equal(parseCharacterFilename('.png'), null);
});

test('THEME_ALIASES는 캐릭터 8종을 담고 default는 뺀다', () => {
  for (const t of ['chiikawa', 'hachiware', 'usagi', 'momonga', 'kurimanju', 'rakko', 'shisa', 'furuhonya']) {
    assert.equal(THEME_ALIASES[t], t);
  }
  assert.equal(THEME_ALIASES.default, undefined);
});
