// 폴더에서 그림 가져올 때 쓰는 파일-이름 해석.
'use strict';

const { THEMES } = require('./app-model');

const SITUATION_ALIASES = Object.assign(Object.create(null), {
  new: 'new', busy: 'busy', problem: 'problem', rest: 'rest', paused: 'paused',
  '새알림': 'new', '바쁨': 'busy', '문제': 'problem', '쉬기': 'rest', '멈춤': 'paused',
});

const THEME_ALIASES = Object.assign(Object.create(null), Object.fromEntries(THEMES.map((id) => [id, id])), {
  '치이카와': 'chiikawa', '하치와레': 'hachiware', '우사기': 'usagi', '모몽가': 'momonga',
  '쿠리만쥬': 'kurimanju', '랏코': 'rakko', '시사': 'shisa', '후루혼야': 'furuhonya',
});

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp']);

function parseImageFilename(filename, fallbackTheme) {
  const dot = filename.lastIndexOf('.');
  if (dot < 1) return null;
  const ext = filename.slice(dot + 1).toLowerCase();
  if (!IMAGE_EXTENSIONS.has(ext)) return null;
  const base = filename.slice(0, dot).toLowerCase();
  const dash = base.indexOf('-');
  if (dash > 0) {
    const prefix = base.slice(0, dash);
    const suffix = base.slice(dash + 1);
    if (THEME_ALIASES[prefix] && SITUATION_ALIASES[suffix]) return { theme: THEME_ALIASES[prefix], situation: SITUATION_ALIASES[suffix] };
  }
  if (SITUATION_ALIASES[base]) return { theme: fallbackTheme, situation: SITUATION_ALIASES[base] };
  return null;
}

module.exports = { parseImageFilename, SITUATION_ALIASES, THEME_ALIASES, IMAGE_EXTENSIONS };
