// 기본 그림 폴더: 파일 이름 → (캐릭터 테마, 상황) 해석.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCharacterFilename } = require('../../src/image-import');

test('캐릭터-상황 이름(영어·한글·섞어서)은 그 상황에', () => {
  assert.deepEqual(parseCharacterFilename('chiikawa-new.png'), { theme: 'chiikawa', situation: 'new' });
  assert.deepEqual(parseCharacterFilename('치이카와-바쁨.jpg'), { theme: 'chiikawa', situation: 'busy' });
  assert.deepEqual(parseCharacterFilename('우사기-problem.webp'), { theme: 'usagi', situation: 'problem' });
  assert.deepEqual(parseCharacterFilename('rakko-쉬기.gif'), { theme: 'rakko', situation: 'rest' });
  assert.deepEqual(parseCharacterFilename('후루혼야-멈춤.jpeg'), { theme: 'furuhonya', situation: 'paused' });
});

test('캐릭터 이름만 있으면 그 캐릭터의 모든 상황에', () => {
  assert.deepEqual(parseCharacterFilename('hachiware.png'), { theme: 'hachiware', situation: null });
  assert.deepEqual(parseCharacterFilename('모몽가.png'), { theme: 'momonga', situation: null });
});

test('대소문자는 가리지 않는다', () => {
  assert.deepEqual(parseCharacterFilename('Chiikawa-Busy.PNG'), { theme: 'chiikawa', situation: 'busy' });
  assert.deepEqual(parseCharacterFilename('SHISA.JPG'), { theme: 'shisa', situation: null });
});

test('캐릭터가 아닌 이름, 모르는 상황, 그림이 아닌 파일은 건너뛴다', () => {
  for (const name of ['new.png', '바쁨.png', 'default.png', 'default-new.png', 'unknown-new.png',
    'chiikawa-hello.png', 'chiikawa.svg', 'chiikawa-new.txt', '.png', 'chiikawa', '-new.png']) {
    assert.equal(parseCharacterFilename(name), null, name);
  }
});
