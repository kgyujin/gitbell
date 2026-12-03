// '내 리뷰' 화면: 가상 자료(--demo)로 열고, PR을 누르면 GitHub 주소를 열고, Esc로 목록에 돌아온다.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { launch, isolatedEnv, screenshot } = require('./helpers');

test('내 리뷰: 리뷰할 수 있는 PR과 내가 리뷰한 PR을 보이고 Esc로 목록에 돌아온다', async (t) => {
  const { app, window, errors } = await launch({ args: ['--demo'] });
  t.after(() => app.close());
  // 보안 정책(CSP) 위반은 페이지 오류가 아니라 콘솔 오류로만 남아 따로 모은다.
  const consoleErrors = [];
  window.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });

  await window.waitForSelector('.row-item');
  // 검색칸을 열어 둔 채 들어가도 Esc는 보이는 '내 리뷰'부터 닫는다.
  await window.keyboard.press('/');
  await window.getByRole('button', { name: 'My reviews', exact: true }).click();
  await window.waitForSelector('#reviews:not([hidden]) .row-item');
  assert.equal(await window.locator('#main').isVisible(), false);

  const titles = (section) => window.locator(`#reviews section[data-section="${section}"] .title`).allTextContents();
  // 요청받은 PR이 먼저, 이미 리뷰한 #58(리뷰 뒤 새 커밋)과 #340은 리뷰할 수 있는 PR에 없다.
  assert.deepEqual(await titles('reviewable'), ['Cache user sessions in Redis', 'Add rate limiting to public endpoints', 'New color tokens for charts']);
  assert.match(await window.locator('#reviews section[data-section="reviewable"] .kind').first().textContent(), /Review requested/);
  assert.deepEqual(await titles('reviewed'), ['Spacing scale v2', 'Return 429 with Retry-After', 'Prefetch search results on hover']);
  // 제목이 잘리기 쉬워, 줄 어디에 마우스를 올려도 저장소 이름이 아니라 PR 제목이 보인다.
  const tooltips = await window.locator('#reviews .row-wrap').evaluateAll((rows) => rows.map((row) =>
    [...row.querySelectorAll('[title]')].filter((element) => !element.matches('.review-flag')).map((element) => element.title)));
  assert.deepEqual(tooltips.map((list) => [...new Set(list)]), [...await titles('reviewable'), ...await titles('reviewed')].map((title) => [title]));
  const flags = await window.locator('#reviews section[data-section="reviewed"] .row-wrap').evaluateAll((rows) => rows.map((row) => row.querySelector('.review-flag')?.textContent || ''));
  assert.deepEqual(flags, ['New commits', '', 'Merged']);
  assert.equal(await window.locator('#reviews .review-flag.alert').count(), 1);
  await screenshot(window, 'reviews-light');

  // 누르면 그 PR을 연다(시스템 브라우저 대신 연 주소를 기록해 확인한다).
  await app.evaluate(({ shell }) => { globalThis.openedURLs = []; shell.openExternal = async (url) => { globalThis.openedURLs.push(url); }; });
  await window.locator('#reviews .row-item').first().click();
  assert.deepEqual(await app.evaluate(() => globalThis.openedURLs), ['https://github.com/acme/api/pull/345']);

  await window.keyboard.press('Escape');
  await window.waitForSelector('#reviews', { state: 'hidden' });
  assert.equal(await window.locator('#main').isVisible(), true);
  assert.equal(await window.locator('#searchBox').isVisible(), true, '검색칸은 그대로 열려 있다');
  assert.deepEqual(errors, []);
  assert.deepEqual(consoleErrors, []);
});

test('내 리뷰: 어두운 화면', async (t) => {
  const { app, window, errors } = await launch({ args: ['--demo', '--force-dark-mode'], env: isolatedEnv() });
  t.after(() => app.close());
  await window.emulateMedia({ colorScheme: 'dark' });
  await window.waitForSelector('.row-item');
  await window.getByRole('button', { name: 'My reviews', exact: true }).click();
  await window.waitForSelector('#reviews:not([hidden]) .row-item');
  await screenshot(window, 'reviews-dark');
  assert.deepEqual(errors, []);
});
