// 트레이 아이콘을 canvas로 그린다. 고양이 귀 달린 종 · 안 읽은 수 배지(또는 점) · 연결 문제면 사선(macOS)이나 느낌표 배지.
// macOS 메뉴 막대는 선으로 그리고 안 읽은 것이 있으면 속을 채운다(18pt). Windows·Linux 트레이는 늘 속을 채운다(16px).
// 1배와 2배(레티나·200%) 두 크기를 그려 주 프로세스에 넘긴다. Windows는 화면 배율에 맞는 크기 하나만 그린다(drawTrayIcons).
'use strict';

/**
 * 고양이 귀 달린 종을 한 윤곽으로 그린다(24칸). 앱 아이콘(assets/icon.png)의 종 윤곽을 그대로 따고,
 * 메뉴 막대 크기에서도 귀가 보이게 머리 위로 나온 귀만 세로로 2배 늘렸다.
 * 귀가 종 윤곽의 일부라 속을 비운 모양에서는 귀 안쪽도 비고, 안 읽은 것이 있어 채우면 귀도 함께 채워진다.
 */
const CAT_BELL = 'M3 18.14L3.78 17.36L4.21 16.76L5.15 14.61L5.58 12.63L5.84 8.92L6.01 8.06L6.88 6.25L6.96 1.52L7.22 1L7.56 1'
  + 'L10.32 3.76L11.61 3.24L13.08 3.41L13.68 3.76L16.18 1.17L16.69 1L16.95 1.34L17.04 6.25L17.73 7.46L18.07 8.67'
  + 'L18.33 12.37L18.67 14.18L19.11 15.47L19.79 16.85L20.22 17.45L21 18.22L21 18.74H3Z';
const CLAPPER = 'M10.3 20.34a1.75 1.75 0 0 0 3.4 0';
/** 속을 채운 종의 추. 작은 크기에서 종과 붙어 뭉개지지 않게 종 아래에 틈을 두고 채운 반원으로 그린다. */
const SOLID_CLAPPER = 'M9.2 20.9H14.8A2.8 2.4 0 0 1 9.2 20.9Z';
/** 선 굵기(24칸 기준). 귀 안쪽이 메워지지 않게 앱의 다른 선 아이콘(2)보다 조금 가늘다. */
const LINE_WIDTH = 1.5;
/** 속을 채운 종의 둘레 선(24칸 기준). 모서리를 살짝 둥글리고 귀 끝이 사라지지 않게 한다. */
const SOLID_OUTLINE = 0.8;
const BADGE_COLOR = '#e5484d';
const WARNING_COLOR = '#ffb224';

/**
 * 속을 채운 종을 아이콘 칸에 꽉 차게 놓는다(다른 앱 아이콘처럼 위아래 여백 없이).
 * 종의 밑변이 픽셀 경계에 오게 맞춰, 가장 눈에 띄는 가로선이 두 줄로 번지지 않게 한다.
 */
function fitSolidBell(ctx, size) {
  const top = 1 - SOLID_OUTLINE / 2;
  const base = 18.74 + SOLID_OUTLINE / 2;
  const clapperBottom = 23.3;
  const scaleY = Math.round((base - top) * size / (clapperBottom - top)) / (base - top);
  // 24칸에서 폭(18.8)이 높이(22.7)보다 좁아, 가로로 조금 넓혀 옆 여백을 줄인다.
  const scaleX = scaleY * 1.08;
  ctx.translate(size / 2 - 12 * scaleX, -top * scaleY);
  ctx.scale(scaleX, scaleY);
}

/**
 * template: macOS 메뉴 막대용. 검은색 하나로 그리면 시스템이 메뉴 막대 색에 맞춰 칠한다.
 * 이때 안 읽은 수는 아이콘 옆 글자(tray.setTitle)로 보이므로 배지 대신 점만 그린다(수를 끈 경우).
 */
function drawTrayIcon(canvas, size, { unread, showsCount, hasProblem, dark, template = false }) {
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const unit = size / 24;
  ctx.clearRect(0, 0, size, size);

  ctx.save();
  if (template) ctx.scale(unit, unit);
  else fitSolidBell(ctx, size);
  const color = template ? '#000000' : (dark ? '#ffffff' : '#1f1f1f');
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const bell = new Path2D(CAT_BELL);
  if (template) {
    ctx.lineWidth = LINE_WIDTH;
    // 안 읽은 것이 있으면 종 속을 채운다(수를 끈 사람도 한눈에 안다).
    if (unread > 0 && !hasProblem) ctx.fill(bell);
    ctx.stroke(bell);
    ctx.stroke(new Path2D(CLAPPER));
  } else {
    // 16px에서 선으로 그리면 선 하나가 1px이라 반투명한 회색으로 번져, 색을 채운 다른 앱 아이콘보다 흐려 보였다.
    // 안 읽은 것이 있는지는 배지(수를 끄면 점)로 안다.
    ctx.lineWidth = SOLID_OUTLINE;
    ctx.fill(bell);
    ctx.stroke(bell);
    ctx.fill(new Path2D(SOLID_CLAPPER));
  }
  if (hasProblem && template) {
    // 사선 둘레를 지운 뒤 사선을 그어 종과 겹쳐도 잘 보이게 한다.
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(3, 3);
    ctx.lineTo(21, 21);
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineWidth = LINE_WIDTH;
    ctx.stroke();
  }
  ctx.restore();

  // 속을 채운 종 위의 사선은 16px에서 뭉개져, 색 있는 느낌표 배지로 알린다.
  const warns = hasProblem && !template;
  if (!warns && (hasProblem || unread <= 0 || (template && showsCount))) return canvas.toDataURL('image/png');

  if (!warns && !showsCount) {
    const radius = size * 0.2;
    badge(ctx, size - radius - size * 0.02, radius + size * 0.02, radius, radius, template ? '#000000' : BADGE_COLOR);
    return canvas.toDataURL('image/png');
  }

  const text = warns ? '!' : (unread > 99 ? '99+' : String(unread));
  const height = size * 0.62;
  const padding = height * 0.45;
  let fontSize = Math.round(height * 0.82);
  const setFont = () => { ctx.font = `bold ${fontSize}px "Segoe UI", system-ui, sans-serif`; };
  setFont();
  // '99+'처럼 긴 글자는 그대로 그리면 아이콘 폭을 넘어 왼쪽이 잘린다. 넘치면 글자를 줄여 아이콘 안에(왼쪽에 조금 띄워) 맞춘다.
  const maxWidth = size - Math.max(1, size * 0.06);
  if (ctx.measureText(text).width + padding > maxWidth) {
    fontSize = Math.floor(fontSize * (maxWidth - padding) / ctx.measureText(text).width);
    setFont();
  }
  const width = Math.min(maxWidth, Math.max(height, ctx.measureText(text).width + padding));
  const centerX = size - width / 2;
  const centerY = height / 2;
  badge(ctx, centerX, centerY, width / 2, height / 2, warns ? WARNING_COLOR : BADGE_COLOR);
  ctx.fillStyle = warns ? '#1f1f1f' : '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, centerX, centerY + size * 0.02, width);
  return canvas.toDataURL('image/png');
}

/** 둘레를 조금 지우고 빨간 알약(또는 원)을 그린다. */
function badge(ctx, centerX, centerY, halfWidth, halfHeight, color = BADGE_COLOR) {
  const pill = (grow) => {
    ctx.beginPath();
    ctx.roundRect(centerX - halfWidth - grow, centerY - halfHeight - grow, (halfWidth + grow) * 2, (halfHeight + grow) * 2, halfHeight + grow);
  };
  ctx.globalCompositeOperation = 'destination-out';
  pill(ctx.canvas.width * 0.06);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = color;
  pill(0);
  ctx.fill();
}

function drawTrayIcons(canvas, request) {
  // Windows에서 Electron은 트레이에 1배 그림만 쓴다. 16px을 그대로 두면 배율 125% 이상에서 늘어나 흐려져,
  // 화면 배율에 맞는 크기(125% 20px, 150% 24px…)로 그린 그림 하나를 넘긴다.
  if (request.scale) return { x1: drawTrayIcon(canvas, Math.round(16 * request.scale), request) };
  // macOS 메뉴 막대는 다른 아이콘이 16pt보다 커서 18pt로 그린다. Windows·Linux 트레이는 16px이 표준이다.
  const size = request.template ? 18 : 16;
  return { x1: drawTrayIcon(canvas, size, request), x2: drawTrayIcon(canvas, size * 2, request) };
}
