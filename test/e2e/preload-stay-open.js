// E2E에서만 쓴다(electron -r). 다른 창이 초점을 가져가도 패널이 숨지 않게, 창의 'blur' 처리를 'e2e-blur'에 붙인다.
// 다른 곳을 눌렀을 때의 동작은 테스트가 'e2e-blur'를 보내 확인한다.
'use strict';

const { app } = require('electron');

app.on('browser-window-created', (_event, window) => {
  const { on } = window;
  window.on = function onExceptBlur(name, listener) {
    return on.call(this, name === 'blur' ? 'e2e-blur' : name, listener);
  };
});
