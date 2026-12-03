// E2E 전용: 앱 코드보다 먼저 perf_hooks를 다 불러 둔다(launch가 `-r`로 넣는다).
// Playwright의 app.evaluate는 디버거로 앱의 JS 실행 도중에도 끼어들어 globalThis.performance를 읽는다.
// 그 순간 앱의 첫 net.fetch가 fetch 구현(undici)을 불러오며 perf_hooks를 불러오는 중이면, performance 전역이
// 덜 불린 모듈을 붙잡아 요청이 "Cannot read properties of undefined (reading 'markResourceTiming')"로 실패했다.
// 실제 앱은 디버거가 끼어들지 않아 생기지 않는다.
'use strict';

require('node:perf_hooks');
