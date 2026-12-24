// 주석 형식의 검증. 한 가지 형식만 쓰면 나중에 양식을 한 번에 바꿀 수 있다.
//
// 파일 설명: 맨 위의 // 줄들, 바로 아래에 'use strict'
// 선언(함수·클래스·상수·필드) 설명: 선언 바로 위의 /** … */
// 함수 안의 이유: 코드 윗줄의 //(줄 끝에 붙이지 않는다)
// 구역: // MARK: 이름
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const ROOT = path.resolve(__dirname, '..', '..');

const sources = ['bin', 'src', 'test'].flatMap((folder) => fs.readdirSync(path.join(ROOT, folder), { recursive: true })
  .filter((name) => name.endsWith('.js'))
  .map((name) => {
    const file = path.join(folder, name);
    return { file, lines: fs.readFileSync(path.join(ROOT, file), 'utf8').split(/\r?\n/) };
  }));

/** isWrong(줄, 번호, 모든 줄)에 걸리는 곳을 '파일:줄'로 모은다. */
function findLines(isWrong) {
  return sources.flatMap(({ file, lines }) => lines
    .map((line, index) => (isWrong(line, index, lines) ? `${file}:${index + 1} ${line.trim()}` : null))
    .filter(Boolean));
}

test('주석: 파일마다 맨 위에 // 설명이 있고, 바로 아래에 use strict가 온다', () => {
  const wrong = sources.filter(({ lines }) => {
    const body = lines[0].startsWith('#!') ? lines.slice(1) : lines;
    const end = body.findIndex((line) => !line.startsWith('//'));
    return end < 1 || body[end] !== "'use strict';";
  });
  assert.deepEqual(wrong.map(({ file }) => file), []);
});

test('주석: /** */는 선언 바로 위에만 쓴다', () => {
  const isBlockEnd = (line) => /^\s*(?:\/\*\*.*)?\*\/\s*$/.test(line);
  assert.deepEqual(findLines((line, index, lines) => isBlockEnd(line) && /^\s*(?:$|\/\/|\/\*|\})/.test(lines[index + 1] ?? '')), []);
  assert.deepEqual(findLines((line) => /^\s*\/\*(?!\*)/.test(line)), [], '여러 줄 설명도 /**로 연다');
});

test('주석: 줄 끝에 붙이지 않고 윗줄에 쓴다', () => {
  assert.deepEqual(findLines((line) => /[;,{}()[\]]\s+\/\/ /.test(line) && !/^\s*(?:\/\/|\*|\/\*)/.test(line)), []);
});

test('주석: 구역은 MARK: 이름으로 나눈다', () => {
  assert.deepEqual(findLines((line) => /^\s*\/\/\s*(?:MARK\b|[-=*]{3,})/.test(line) && !/^\s*\/\/ MARK: [^\s-]/.test(line)), []);
});
