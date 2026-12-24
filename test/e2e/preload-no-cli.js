// E2E에서만 쓴다(electron -r). GitHub CLI가 없는 컴퓨터처럼 보이게, gh를 실행하면 '없는 파일'로 답한다.
// macOS에서는 앱이 Homebrew의 고정 경로에서도 gh를 찾아, PATH를 비우는 것만으로는 숨길 수 없다(GitHub Actions의 macOS에는 gh가 있다).
'use strict';

const childProcess = require('node:child_process');
const path = require('node:path');

const { execFile } = childProcess;

childProcess.execFile = function execFileWithoutCLI(command, ...rest) {
  if (path.basename(command, '.exe') !== 'gh') return execFile.call(this, command, ...rest);
  const callback = rest.at(-1);
  process.nextTick(callback, Object.assign(new Error(`spawn ${command} ENOENT`), { code: 'ENOENT' }), '', '');
  return null;
};
