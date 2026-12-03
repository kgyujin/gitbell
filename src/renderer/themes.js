// 화면 테마와 포인트 색. 테마는 포인트 색과 바탕에 옅게 섞는 색을 정한다.
// 치이카와 테마들은 캐릭터의 대표 색만 딴 것이고, 캐릭터 그림은 앱에 넣지 않는다(저작물이라 배포하지 않는다).
// 캐릭터 테마에서는 GitBell 고양이(앱 아이콘의 고양이 종)가 상황에 따라 표정을 바꾸고, 사용자는 상황마다 자기 그림을 고를 수 있다.
'use strict';

/** id는 app-model.js의 THEMES와 같다. tint는 밝은 화면의 바탕에 옅게 섞는 색, null이면 바탕을 그대로 둔다. */
const THEMES = [
  { id: 'default', name: 'Default', accent: '#0a64d6', tint: null },
  { id: 'chiikawa', name: 'Chiikawa', accent: '#e46f97', tint: '#ffd9e5' },
  { id: 'hachiware', name: 'Hachiware', accent: '#3b72c6', tint: '#d6e6fb' },
  { id: 'usagi', name: 'Usagi', accent: '#e9ad1c', tint: '#fff0c4' },
  { id: 'momonga', name: 'Momonga', accent: '#7f69c9', tint: '#ebe5fb' },
  { id: 'kurimanju', name: 'Kurimanju', accent: '#a5683a', tint: '#f3e3d3' },
  { id: 'rakko', name: 'Rakko', accent: '#21808a', tint: '#d4eef0' },
  { id: 'shisa', name: 'Shisa', accent: '#ee8530', tint: '#ffe4cc' },
  { id: 'furuhonya', name: 'Furuhonya', accent: '#8a7a3f', tint: '#eee8d0' },
];

/** 포인트 색 고르기의 미리 정한 색. 그 밖의 색은 색 고르기 창으로 고른다. */
const ACCENT_PRESETS = ['#0a64d6', '#8250df', '#d6407a', '#cf222e', '#d9700b', '#1a7f37', '#19747a', '#57606a'];

/** sRGB 상대 휘도(WCAG). */
function luminance(hex) {
  const channel = (index) => {
    const value = parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** 두 색을 섞는다(amount: b의 비율). */
function mix(a, b, amount) {
  const part = (hex, index) => parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16);
  return `#${[0, 1, 2].map((index) => Math.round(part(a, index) * (1 - amount) + part(b, index) * amount)
    .toString(16).padStart(2, '0')).join('')}`;
}

/**
 * 테마와 포인트 색을 문서에 적용한다.
 * --on-accent: 포인트 색 바탕 위 글자. 흰 글자와 검은 글자 중 대비가 큰 쪽(노랑·분홍처럼 밝은 색이면 검은 글자).
 * --accent-ink: 밝은 화면의 글자·점에 쓰는 포인트 색. 바탕과 대비가 모자라면 어둡게 섞는다(어두운 화면은 CSS가 밝게 섞는다).
 * systemAccent: Windows 강조색. 기본 테마에서 포인트 색을 고르지 않았으면 이것을 쓴다.
 */
function applyTheme(root, { theme = 'default', accent = null } = {}, systemAccent = null) {
  const found = THEMES.find((item) => item.id === theme) || THEMES[0];
  const color = accent || (found.id === 'default' && systemAccent) || found.accent;
  let ink = color;
  for (let step = 1; contrast(ink, '#f3f3f3') < 4.5 && step <= 10; step += 1) ink = mix(color, '#000000', step * 0.08);
  root.dataset.theme = found.id;
  root.style.setProperty('--accent', color);
  root.style.setProperty('--accent-ink', ink);
  root.style.setProperty('--on-accent', contrast('#ffffff', color) >= contrast('#1b1b1b', color) ? '#ffffff' : '#1b1b1b');
  if (found.tint) root.style.setProperty('--tint', found.tint);
  else root.style.removeProperty('--tint');
}

/** 그림이 바뀌는 상황(app-model.js의 SITUATIONS와 같다). [이름, 고양이 표정]. */
const SITUATIONS = [
  ['new', 'New activity', 'Happy to see you'],
  ['busy', 'Lots waiting on you', 'Busy working'],
  ['problem', 'Something went wrong', 'Teary'],
  ['rest', 'All caught up', 'Taking it easy'],
  ['paused', 'Notifications paused', 'Asleep'],
];

/** 고양이 얼굴(24 칸 기준, 몸통 CAT_BELL 위). fill은 칠하는 점, cheek은 볼, drop은 땀·눈물. */
const MASCOT_FACES = {
  new: '<path d="M8.6 12.3l1-1 1 1M13.4 12.3l1-1 1 1"/><path class="fill" d="M10.9 13.5h2.2a1.1 1.1 0 0 1-2.2 0z"/>'
    + '<circle class="cheek" cx="8.1" cy="13.6" r=".8"/><circle class="cheek" cx="15.9" cy="13.6" r=".8"/>',
  busy: '<path d="M8.6 10.9l1.8.25M15.4 10.9l-1.8.25M11.2 14.3h1.6"/><circle class="fill" cx="9.7" cy="12.5" r=".6"/>'
    + '<circle class="fill" cx="14.3" cy="12.5" r=".6"/><path class="drop" d="M19.9 7.4q1 1.4 0 2q-1-.6 0-2z"/>',
  problem: '<path d="M8.6 10.9l1.7-.6M15.4 10.9l-1.7-.6M10.8 14.7q.6-.6 1.2 0t1.2 0"/><circle class="fill" cx="9.6" cy="12.3" r=".7"/>'
    + '<circle class="fill" cx="14.4" cy="12.3" r=".7"/><path class="drop" d="M9.1 13.3q.6 1 0 1.5q-.6-.5 0-1.5z"/>',
  rest: '<path d="M8.6 11.9q1 .9 2 0M13.4 11.9q1 .9 2 0M11.2 13.8q.8.7 1.6 0"/>'
    + '<circle class="cheek" cx="8.1" cy="13.4" r=".8"/><circle class="cheek" cx="15.9" cy="13.4" r=".8"/>',
  paused: '<path d="M8.7 12.2h1.8M13.5 12.2h1.8M19.3 4.6h1.6l-1.6 1.8h1.6M20.8 1.6h1.1l-1.1 1.2h1.1"/><circle cx="12" cy="14" r=".45"/>',
};

/** 상황에 맞는 표정의 GitBell 고양이. 색은 테마를 따른다(panel.css의 .mascot). 꾸밈이라 화면 읽기에는 읽히지 않는다. */
function mascot(situation) {
  return `<svg class="mascot" viewBox="0 0 24 24" aria-hidden="true"><path class="body" d="${CAT_BELL}"/><path class="body" d="${CLAPPER}Z"/>`
    + `<g class="face">${MASCOT_FACES[situation] || MASCOT_FACES.rest}</g></svg>`;
}
