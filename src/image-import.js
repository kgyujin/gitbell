// 폴더에서 그림 가져올 때 쓰는 파일-이름 해석. 파일 이름은 캐릭터 이름 하나다(chiikawa.png, 치이카와.png).
'use strict';

const { THEMES } = require('./app-model');

// 캐릭터 테마만 받는다. 'default'는 GitBell 고양이라 캐릭터가 아니다.
const THEME_ALIASES = Object.assign(Object.create(null), Object.fromEntries(THEMES.filter((id) => id !== 'default').map((id) => [id, id])), {
  '치이카와': 'chiikawa', '하치와레': 'hachiware', '우사기': 'usagi', '모몽가': 'momonga',
  '쿠리만쥬': 'kurimanju', '랏코': 'rakko', '시사': 'shisa', '후루혼야': 'furuhonya',
});

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp']);

/** 파일 이름이 캐릭터 이름이면 { theme }, 아니면 null. 대소문자는 가리지 않는다. */
function parseCharacterFilename(filename) {
  const dot = filename.lastIndexOf('.');
  if (dot < 1) return null;
  const ext = filename.slice(dot + 1).toLowerCase();
  if (!IMAGE_EXTENSIONS.has(ext)) return null;
  const theme = THEME_ALIASES[filename.slice(0, dot).toLowerCase()];
  return theme ? { theme } : null;
}

module.exports = { parseCharacterFilename, THEME_ALIASES, IMAGE_EXTENSIONS };
