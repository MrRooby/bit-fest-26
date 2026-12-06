/** Wspólne narzędzia rysowania 1:1 w przestrzeni kanonicznej okienka DuckWindow (340×248, jednolite skalowanie). */
import { getShowSprite, type ShowSpriteKey } from './sprites';
import type { SceneLayout } from './types';

export const BOX_CW = 340;
export const BOX_CH = 248;
export const BOX_DUCK_Y = 144; // 58% z 248 — identyczna linia stóp na podłodze co w welding/basket/coffee!
export const BOX_FLOOR_Y = 232;
export const BOX_DUCK_SIZE = 184;

export function beginBoxStage(ctx: CanvasRenderingContext2D, layout: SceneLayout): void {
  const stage = layout.duckStage;
  const sc = Math.min(stage.width / BOX_CW, stage.height / BOX_CH);
  const ox = stage.left + (stage.width - BOX_CW * sc) * 0.5;
  const oy = stage.bottom - BOX_CH * sc;

  ctx.save();
  ctx.beginPath();
  ctx.rect(stage.left + 1, stage.top, stage.width - 2, stage.height);
  ctx.clip();
  ctx.translate(ox, oy);
  ctx.scale(sc, sc);
}

export function drawBoxShadow(ctx: CanvasRenderingContext2D, cx: number, rx = 56, alpha = 0.36): void {
  ctx.fillStyle = `rgba(0, 0, 0, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(cx, BOX_FLOOR_Y + 2, rx, 9, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function drawBoxDuck(
  ctx: CanvasRenderingContext2D,
  sprite: ShowSpriteKey,
  cx: number,
  cy: number,
  rotDeg = 0,
  sx = 1,
  sy = 1,
  size = BOX_DUCK_SIZE,
): void {
  const img = getShowSprite(sprite);
  if (!img) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((rotDeg * Math.PI) / 180);
  ctx.scale(sx, sy);
  ctx.drawImage(img, -size / 2, -size / 2, size, size);
  ctx.restore();
}

export function drawBoxBubble(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, accent = '#d97a32'): void {
  ctx.save();
  ctx.font = '700 12px "Space Mono", monospace';
  const tw = ctx.measureText(text).width + 14;
  const bx = Math.max(8, Math.min(BOX_CW - tw - 8, cx - tw / 2));
  ctx.fillStyle = '#161422';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.4;
  ctx.fillRect(bx, cy - 11, tw, 22);
  ctx.strokeRect(bx, cy - 11, tw, 22);
  ctx.fillStyle = '#ffdfb8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, bx + tw / 2, cy);
  ctx.restore();
}

export function drawDuckWing(
  ctx: CanvasRenderingContext2D,
  pivotX: number,
  pivotY: number,
  tipX: number,
  tipY: number,
  flip = false,
): void {
  // Stylizowane skrzydełko kaczki (ciepły żółto-pomarańczowy odcień spójny z modelem 3D) do gestów przesuwania/trzymania
  const ang = Math.atan2(tipY - pivotY, tipX - pivotX);
  const len = Math.max(16, Math.hypot(tipX - pivotX, tipY - pivotY));
  ctx.save();
  ctx.translate(pivotX, pivotY);
  ctx.rotate(ang);
  if (flip) ctx.scale(1, -1);

  const grad = ctx.createLinearGradient(0, -10, len, 10);
  grad.addColorStop(0, '#e39c2b');
  grad.addColorStop(0.65, '#f2b844');
  grad.addColorStop(1, '#d1821c');

  ctx.fillStyle = grad;
  ctx.strokeStyle = '#5c360c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.quadraticCurveTo(len * 0.55, -13, len, -2);
  ctx.quadraticCurveTo(len * 0.85, 8, len * 0.45, 9);
  ctx.quadraticCurveTo(len * 0.15, 8, 0, 5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
