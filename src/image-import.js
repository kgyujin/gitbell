// 기본 그림 폴더의 파일 이름 해석: {캐릭터}-{상황}.png 또는 {캐릭터}.png.
'use strict';

const { THEMES } = require('./app-model');

const SITUATION_ALIASES = Object.assign(Object.create(null), {
  new: 'new', busy: 'busy', problem: 'problem', rest: 'rest', paused: 'paused',
  '새알림': 'new', '바쁨': 'busy', '문제': 'problem', '쉬기': 'rest', '멈춤': 'paused',
});

const THEME_ALIASES = Object.assign(Object.create(null), Object.fromEntries(THEMES.filter((id) => id !== 'default').map((id) => [id, id])), {
  '치이카와': 'chiikawa', '하치와레': 'hachiware', '우사기': 'usagi', '모몽가': 'momonga',
  '쿠리만쥬': 'kurimanju', '랏코': 'rakko', '시사': 'shisa', '후루혼야': 'furuhonya',
});

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp']);

/** 파일 이름 → { theme, situation }. situation이 null이면 그 캐릭터의 모든 상황. 맞지 않으면 null. */
function parseCharacterFilename(filename) {
  const dot = filename.lastIndexOf('.');
  if (dot < 1) return null;
  if (!IMAGE_EXTENSIONS.has(filename.slice(dot + 1).toLowerCase())) return null;
  const base = filename.slice(0, dot).toLowerCase();
  if (THEME_ALIASES[base]) return { theme: THEME_ALIASES[base], situation: null };
  const dash = base.indexOf('-');
  if (dash < 1) return null;
  const theme = THEME_ALIASES[base.slice(0, dash)];
  const situation = SITUATION_ALIASES[base.slice(dash + 1)];
  return theme && situation ? { theme, situation } : null;
}

module.exports = { parseCharacterFilename, SITUATION_ALIASES, THEME_ALIASES, IMAGE_EXTENSIONS };
