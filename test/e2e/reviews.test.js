// '내 리뷰' 칩: 가상 자료(--demo)로 열고, PR을 누르면 GitHub 주소를 열고, 칩·다른 필터 칩·Esc로 알림 목록에 돌아온다.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { launch, isolatedEnv, screenshot } = require('./helpers');

test('내 리뷰: 필터 줄의 칩으로 같은 자리에서 바꿔 보고, 칩·다른 필터·Esc로 돌아온다', async (t) => {
  const { app, window, errors } = await launch({ args: ['--demo'] });
  t.after(() => app.close());
  // 보안 정책(CSP) 위반은 페이지 오류가 아니라 콘솔 오류로만 남아 따로 모은다.
  const consoleErrors = [];
  window.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });

  await window.waitForSelector('.row-item');
  // 검색칸을 열어 둔 채 들어가도 Esc는 보이는 '내 리뷰'부터 닫는다.
  await window.keyboard.press('/');
  // 필터 줄의 칩을 누르면 같은 자리에서 목록만 바뀐다(따로 화면을 열고 뒤로 가지 않는다).
  const reviewsChip = window.getByRole('button', { name: 'My reviews', exact: true });
  await reviewsChip.click();
  await window.waitForSelector('#reviewsList .row-item');
  assert.equal(await reviewsChip.getAttribute('aria-pressed'), 'true');
  assert.equal(await window.locator('#header').isVisible(), true);
  assert.equal(await window.locator('.filters .row.small').count(), 0, '알림을 거르는 둘째 줄은 숨는다');
  assert.equal(await window.locator('#searchBox').isVisible(), false, '알림 검색칸은 숨는다');
  assert.equal(await window.locator('[data-ui="toggleSearch"].active').count(), 0, '숨은 검색칸의 돋보기는 켜진 모양이 아니다');

  const titles = (section) => window.locator(`#reviewsList section[data-section="${section}"] .title`).allTextContents();
  // 요청받은 PR이 먼저, 이미 리뷰한 #58(리뷰 뒤 새 커밋)과 #340은 리뷰할 수 있는 PR에 없다.
  assert.deepEqual(await titles('reviewable'), ['Cache user sessions in Redis', 'Add rate limiting to public endpoints', 'New color tokens for charts']);
  assert.match(await window.locator('#reviewsList section[data-section="reviewable"] .kind').first().textContent(), /Review requested/);
  assert.deepEqual(await titles('reviewed'), ['Spacing scale v2', 'Return 429 with Retry-After', 'Prefetch search results on hover']);
  // 제목이 잘리기 쉬워, 줄 어디에 마우스를 올려도 저장소 이름이 아니라 PR 제목이 보인다.
  const tooltips = await window.locator('#reviewsList .row-wrap').evaluateAll((rows) => rows.map((row) =>
    [...row.querySelectorAll('[title]')].filter((element) => !element.matches('.review-flag')).map((element) => element.title)));
  assert.deepEqual(tooltips.map((list) => [...new Set(list)]), [...await titles('reviewable'), ...await titles('reviewed')].map((title) => [title]));
  const flags = await window.locator('#reviewsList section[data-section="reviewed"] .row-wrap').evaluateAll((rows) => rows.map((row) => row.querySelector('.review-flag')?.textContent || ''));
  assert.deepEqual(flags, ['New commits', '', 'Merged']);
  assert.equal(await window.locator('#reviewsList .review-flag.alert').count(), 1);
  await screenshot(window, 'reviews-light');

  // 누르면 그 PR을 연다(시스템 브라우저 대신 연 주소를 기록해 확인한다).
  await app.evaluate(({ shell }) => { globalThis.openedURLs = []; shell.openExternal = async (url) => { globalThis.openedURLs.push(url); }; });
  await window.locator('#reviewsList .row-item').first().click();
  assert.deepEqual(await app.evaluate(() => globalThis.openedURLs), ['https://github.com/acme/api/pull/345']);

  // 칩을 다시 누르면 돌아온다.
  await reviewsChip.click();
  await window.waitForSelector('#reviewsList', { state: 'detached' });
  assert.equal(await reviewsChip.getAttribute('aria-pressed'), 'false');
  // 내 리뷰를 보다가 종류 칩을 누르면 그 필터로 알림 목록에 돌아온다.
  await reviewsChip.click();
  await window.waitForSelector('#reviewsList');
  await window.getByRole('button', { name: 'PRs', exact: true }).click();
  await window.waitForSelector('#reviewsList', { state: 'detached' });
  assert.equal(await window.getByRole('button', { name: 'PRs', exact: true }).getAttribute('aria-pressed'), 'true');
  await window.getByRole('button', { name: 'All', exact: true }).click();
  // Esc로도 돌아온다.
  await reviewsChip.click();
  await window.waitForSelector('#reviewsList');
  await window.keyboard.press('Escape');
  await window.waitForSelector('#reviewsList', { state: 'detached' });
  assert.equal(await window.locator('.filters .row.small').isVisible(), true);
  assert.equal(await window.locator('#searchBox').isVisible(), true, '검색칸은 그대로 열려 있다');
  // 내 리뷰를 보다가 돋보기를 누르면 알림 목록으로 돌아가 검색칸에 초점이 간다.
  await window.keyboard.press('Escape');
  await window.waitForSelector('#searchBox', { state: 'hidden' });
  await reviewsChip.click();
  await window.waitForSelector('#reviewsList');
  await window.locator('[data-ui="toggleSearch"]').click();
  await window.waitForSelector('#reviewsList', { state: 'detached' });
  await window.waitForFunction(() => document.activeElement?.id === 'searchInput');
  assert.deepEqual(errors, []);
  assert.deepEqual(consoleErrors, []);
});

test('내 리뷰: 어두운 화면', async (t) => {
  const { app, window, errors } = await launch({ args: ['--demo', '--force-dark-mode'], env: isolatedEnv() });
  t.after(() => app.close());
  await window.emulateMedia({ colorScheme: 'dark' });
  await window.waitForSelector('.row-item');
  await window.getByRole('button', { name: 'My reviews', exact: true }).click();
  await window.waitForSelector('#reviewsList .row-item');
  await screenshot(window, 'reviews-dark');
  assert.deepEqual(errors, []);
});
