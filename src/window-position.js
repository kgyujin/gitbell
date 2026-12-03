// 트레이 아이콘 옆에 패널을 띄울 위치. 작업 표시줄은 아래가 기본이지만 위·왼쪽·오른쪽에 둘 수도 있다.
'use strict';

const MARGIN = 8;

const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

/**
 * @param {{trayBounds: {x,y,width,height}, size: {width,height}, workArea: {x,y,width,height}, displayBounds?: {x,y,width,height}}} input
 *   displayBounds: 화면 전체. 작업 표시줄을 자동으로 숨기면 작업 영역이 화면 전체와 같아, 트레이가 붙은 가장자리를 이것으로 고른다.
 * @returns {{x: number, y: number}}
 */
function panelPosition({ trayBounds, size, workArea, displayBounds = workArea }) {
  const minX = workArea.x + MARGIN;
  const maxX = workArea.x + workArea.width - size.width - MARGIN;
  const minY = workArea.y + MARGIN;
  const maxY = workArea.y + workArea.height - size.height - MARGIN;
  // 트레이 위치를 모르면(일부 환경) 작업 영역 오른쪽 아래에 둔다.
  if (!trayBounds || (trayBounds.width === 0 && trayBounds.height === 0)) {
    return { x: Math.round(maxX), y: Math.round(maxY) };
  }
  const centerX = trayBounds.x + trayBounds.width / 2;
  const centerY = trayBounds.y + trayBounds.height / 2;
  // 작업 표시줄은 트레이에서 가장 가까운 화면 가장자리에 있다. 패널은 트레이에서 그 반대쪽으로 띄운다.
  const outside = (value, start, length) => value < start || value > start + length;
  const distance = {
    left: centerX - displayBounds.x,
    right: displayBounds.x + displayBounds.width - centerX,
    top: centerY - displayBounds.y,
    bottom: displayBounds.y + displayBounds.height - centerY,
  };
  // 작업 영역 밖의 트레이(자동 숨김이 아닌 작업 표시줄)는 그 방향이 확실하다.
  const vertical = outside(centerX, workArea.x, workArea.width)
    || (!outside(centerY, workArea.y, workArea.height) && Math.min(distance.left, distance.right) < Math.min(distance.top, distance.bottom));
  if (vertical) {
    const x = distance.left < distance.right ? trayBounds.x + trayBounds.width + MARGIN : trayBounds.x - size.width - MARGIN;
    return { x: Math.round(clamp(x, minX, maxX)), y: Math.round(clamp(centerY - size.height / 2, minY, maxY)) };
  }
  const y = distance.top < distance.bottom ? trayBounds.y + trayBounds.height + MARGIN : trayBounds.y - size.height - MARGIN;
  return { x: Math.round(clamp(centerX - size.width / 2, minX, maxX)), y: Math.round(clamp(y, minY, maxY)) };
}

module.exports = { panelPosition, MARGIN };
