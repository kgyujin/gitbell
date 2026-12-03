// 화면 테마와 포인트 색. 테마는 색만 바꾼다(포인트 색 + 바탕에 옅게 섞는 색).
// 치이카와 테마들은 캐릭터의 대표 색만 딴 것이고, 캐릭터 그림은 앱에 넣지 않는다(저작물이라 배포하지 않는다).
// 그림을 띄우고 싶으면 사용자가 자기 컴퓨터의 그림을 고른다(설정 › 일반 › 모양 › 내 그림).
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
