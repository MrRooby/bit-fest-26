/** Akt 1: Kaczka wchodzi z koszykiem zakupowym do okienka Naczelnego Złomiarza, wskakuje do środka, kwacze i idzie dalej. */
import { getShowSprite, type ShowSpriteKey } from '../sprites';
import { clamp, easeInOut, easeOut, lerp, type ActStepResult, type DuckAct, type SceneLayout } from '../types';

const TOTAL_DUR = 15.6;

function drawBasketBack(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number, rotRad: number, sx: number, sy: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotRad);
  ctx.scale((w / 120) * sx, (h / 92) * sy);
  ctx.translate(-60, -46);

  // Tylna rączka
  ctx.strokeStyle = '#8a5a30';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(24, 34);
  ctx.bezierCurveTo(30, 8, 90, 8, 96, 34);
  ctx.stroke();

  // Ciemne wnętrze
  ctx.fillStyle = '#181218';
  ctx.strokeStyle = '#6f4726';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(12, 34);
  ctx.lineTo(108, 34);
  ctx.lineTo(97, 82);
  ctx.lineTo(23, 82);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Tylna krawędź
  ctx.fillStyle = '#9c5c28';
  ctx.strokeStyle = '#3b2210';
  ctx.lineWidth = 1.5;
  ctx.fillRect(8, 30, 104, 7);
  ctx.strokeRect(8, 30, 104, 7);

  ctx.restore();
}

function drawBasketFront(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  rotRad: number,
  sx: number,
  sy: number,
  handleUp: boolean,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotRad);
  ctx.scale((w / 120) * sx, (h / 92) * sy);
  ctx.translate(-60, -46);

  // Przednia ścianka
  ctx.fillStyle = '#c96e29';
  ctx.strokeStyle = '#3a200e';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(12, 35);
  ctx.lineTo(108, 35);
  ctx.lineTo(97, 84);
  ctx.lineTo(23, 84);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Ażurowe szczeliny
  ctx.fillStyle = 'rgba(38, 24, 22, 0.88)';
  for (let i = 0; i < 5; i++) {
    ctx.fillRect(24 + i * 14, 45, 9, 27);
  }

  // Dolny rant
  ctx.fillStyle = '#9b4f18';
  ctx.beginPath();
  ctx.moveTo(21, 79);
  ctx.lineTo(99, 79);
  ctx.lineTo(97, 85);
  ctx.lineTo(23, 85);
  ctx.closePath();
  ctx.fill();

  // Górna obręcz przednia
  ctx.fillStyle = '#e58636';
  ctx.strokeStyle = '#3a200e';
  ctx.lineWidth = 2;
  ctx.fillRect(7, 31, 106, 8);
  ctx.strokeRect(7, 31, 106, 8);

  // Przedni uchwyt
  ctx.globalAlpha = handleUp ? 1 : 0.18;
  ctx.strokeStyle = '#ffad5c';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(26, 33);
  ctx.bezierCurveTo(34, 11, 86, 11, 94, 33);
  ctx.stroke();

  ctx.restore();
}

export function createBasketAct(): DuckAct {
  let t = 0;

  return {
    id: 'basket',
    reset() {
      t = 0;
    },
    step(dt: number, ctx: CanvasRenderingContext2D, layout: SceneLayout): ActStepResult {
      t += dt;
      if (t >= TOTAL_DUR) {
        return { done: true, hud: { hideIdleDuck: false } };
      }

      const stage = layout.duckStage;
      const sw = stage.width;
      const sh = stage.height;

      let dx = 50;
      let dy = 56;
      let drot = 0;
      let dscale = 1;
      let clipBottom = 0;
      let bx = 50;
      let by = 77;
      let brot = 0;
      let bsx = 1;
      let bsy = 1;
      let handleUp = true;
      let sprite: ShowSpriteKey = 'basket_stroll_0';
      let showQuack = false;
      let quackText = 'KWA!';
      let shadowX = 50;
      let shadowScale = 1;
      let say = 'Na zakupach po elektrośmieci...';

      if (t < 3.4) {
        const p = easeInOut(t / 3.4);
        dx = lerp(-24, 42, p);
        const stepPhase = t * 5.2;
        dy = 56 - Math.abs(Math.sin(stepPhase)) * 3.2;
        drot = Math.sin(stepPhase) * 3.8;
        const seq: ShowSpriteKey[] = ['basket_stroll_0', 'basket_stroll_1', 'basket_stroll_2', 'basket_stroll_3'];
        sprite = seq[Math.floor(t * 3.6) % 4];
        bx = dx + 17;
        by = 68 - Math.abs(Math.sin(stepPhase)) * 2.6;
        brot = Math.sin(stepPhase) * 4.5;
        shadowX = dx + 6;
      } else if (t < 4.4) {
        const p = (t - 3.4) / 1.0;
        dx = lerp(42, 38, easeInOut(clamp(p * 1.4, 0, 1)));
        if (p < 0.38) {
          sprite = p < 0.19 ? 'basket_look_l' : 'basket_look_r';
          dy = 56;
          bx = lerp(59, 53, p / 0.38);
          by = 68;
        } else {
          const dp = easeOut((p - 0.38) / 0.62);
          sprite = 'basket_set_down';
          dy = 56 + Math.sin(dp * Math.PI) * 3.5;
          drot = Math.sin(dp * Math.PI) * 5;
          bx = lerp(53, 52, dp);
          by = lerp(68, 78, dp);
          if (dp > 0.85) {
            const b = (dp - 0.85) / 0.15;
            bsx = 1 + Math.sin(b * Math.PI) * 0.06;
            bsy = 1 - Math.sin(b * Math.PI) * 0.06;
          }
        }
        shadowX = 46;
        say = 'Odkładam koszyk...';
      } else if (t < 6.3) {
        const p = (t - 4.4) / 1.9;
        bx = 52;
        by = 78;
        handleUp = false;
        sprite = Math.floor(t * 10.5) % 2 === 0 ? 'basket_flap_up' : 'basket_flap_dn';
        if (p < 0.56) {
          const up = easeInOut(p / 0.56);
          dx = lerp(38, 52, up) + Math.sin(p * 18) * 1.6;
          dy = lerp(56, 25, easeOut(p / 0.56)) + Math.sin(p * 24) * 1.4;
          drot = Math.sin(p * 20) * 8.5;
          dscale = lerp(1, 0.94, up);
          shadowX = dx;
          shadowScale = lerp(1, 0.58, up);
        } else {
          const dn = easeInOut((p - 0.56) / 0.44);
          dx = 52 + Math.sin(dn * Math.PI * 2) * (1 - dn) * 1.8;
          dy = lerp(25, 62, dn);
          drot = Math.sin(dn * Math.PI * 3) * (1 - dn) * 6;
          dscale = lerp(0.94, 0.88, dn);
          clipBottom = dn > 0.3 ? lerp(0, 35, clamp((dn - 0.3) / 0.7, 0, 1)) : 0;
          if (dn > 0.82) {
            const sq = (dn - 0.82) / 0.18;
            bsx = 1 + Math.sin(sq * Math.PI) * 0.08;
            bsy = 1 - Math.sin(sq * Math.PI) * 0.08;
          }
          shadowX = 52;
          shadowScale = lerp(0.58, 1.05, dn);
        }
        say = 'Hoop do koszyka!';
      } else if (t < 9.2) {
        const p = t - 6.3;
        bx = 52;
        by = 78;
        handleUp = false;
        dx = 52;
        dscale = 0.88;
        clipBottom = 35;
        shadowX = 52;
        const quackCycle = p % 0.88;
        const isQuacking = quackCycle > 0.14 && quackCycle < 0.44;
        sprite = isQuacking ? 'basket_sit_quack' : 'basket_sit_closed';
        dy = 62 - (isQuacking ? 2.2 : 0) + Math.sin(p * 3.5) * 0.7;
        drot = isQuacking ? -3.5 : Math.sin(p * 2.2) * 1.8;
        bsx = isQuacking ? 1.03 : 1;
        bsy = isQuacking ? 0.97 : 1;
        showQuack = isQuacking;
        quackText = p < 1.0 ? 'KWA!' : p < 1.9 ? 'KWA KWA!' : 'KWA!';
        say = 'Kwa! Wygodny koszyk na graty!';
      } else if (t < 11.0) {
        const p = (t - 9.2) / 1.8;
        bx = 52;
        by = 78;
        handleUp = false;
        sprite = Math.floor(t * 10.5) % 2 === 0 ? 'basket_flap_up' : 'basket_flap_dn';
        if (p < 0.52) {
          const up = easeOut(p / 0.52);
          dx = lerp(52, 42, up) + Math.sin(p * 18) * 1.6;
          dy = lerp(62, 24, up);
          drot = Math.sin(p * 22) * 8;
          dscale = lerp(0.88, 0.96, up);
          clipBottom = up < 0.48 ? lerp(35, 0, up / 0.48) : 0;
          shadowX = dx;
          shadowScale = lerp(1.0, 0.58, up);
        } else {
          const dn = easeInOut((p - 0.52) / 0.48);
          dx = lerp(42, 38, dn);
          dy = lerp(24, 56, dn);
          drot = Math.sin(dn * Math.PI * 2) * (1 - dn) * 5;
          dscale = lerp(0.96, 1.0, dn);
          shadowX = dx;
          shadowScale = lerp(0.58, 1.0, dn);
        }
        say = 'Wychodzę z koszyka!';
      } else if (t < 11.9) {
        const p = easeInOut((t - 11.0) / 0.9);
        sprite = 'basket_set_down';
        dx = lerp(38, 42, p);
        dy = 56 + Math.sin(p * Math.PI) * 3.2;
        drot = Math.sin(p * Math.PI) * 5;
        bx = lerp(52, 59, p);
        by = lerp(78, 68, p);
        shadowX = 46;
        say = 'Biorę koszyk...';
      } else if (t < 15.3) {
        const p = easeInOut((t - 11.9) / 3.4);
        dx = lerp(42, 128, p);
        const stepPhase = t * 5.2;
        dy = 56 - Math.abs(Math.sin(stepPhase)) * 3.2;
        drot = Math.sin(stepPhase) * 3.8;
        const seq: ShowSpriteKey[] = ['basket_stroll_0', 'basket_stroll_1', 'basket_stroll_2', 'basket_stroll_3'];
        sprite = seq[Math.floor(t * 3.6) % 4];
        bx = dx + 17;
        by = 68 - Math.abs(Math.sin(stepPhase)) * 2.6;
        brot = Math.sin(stepPhase) * 4.5;
        shadowX = dx + 6;
        say = 'Idę szukać okazji!';
      } else {
        dx = -35;
        bx = -25;
        shadowScale = 0;
      }

      // Klipuj ściśle do czystego wnętrza sceny między nagłówkiem a dolnym paskiem wypowiedzi!
      ctx.save();
      ctx.beginPath();
      ctx.rect(stage.left + 1, stage.top, stage.width - 2, stage.height);
      ctx.clip();

      // Cień podłogowy (identyczne proporcje jak w basket_demo.html)
      if (shadowScale > 0.05) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
        ctx.beginPath();
        ctx.ellipse(
          stage.left + (shadowX / 100) * sw,
          stage.top + sh * 0.92,
          sw * 0.24 * shadowScale,
          sh * 0.045 * shadowScale,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }

      // Zachowaj dokładne proporcje SVG koszyka (120:92) i kaczki (64% szer. × 74% wys. sceny, object-fit: contain)!
      const basketW = sw * 0.44;
      const basketH = basketW * (92 / 120);
      const basketCx = stage.left + (bx / 100) * sw;
      const basketCy = stage.top + (by / 100) * sh;

      // 1. Tylna warstwa koszyka
      drawBasketBack(ctx, basketCx, basketCy, basketW, basketH, (brot * Math.PI) / 180, bsx, bsy);

      // 2. Kaczka (z miękkim przycięciem nóg w środku koszyka!)
      const img = getShowSprite(sprite);
      if (img) {
        const duckSize = Math.min(sw * 0.64, sh * 0.74) * dscale;
        const duckCx = stage.left + (dx / 100) * sw;
        const duckCy = stage.top + (dy / 100) * sh;
        ctx.save();
        ctx.translate(duckCx, duckCy);
        ctx.rotate((drot * Math.PI) / 180);
        if (clipBottom > 0.2) {
          const visH = duckSize * (1 - clipBottom / 100);
          ctx.beginPath();
          ctx.rect(-duckSize / 2, -duckSize / 2, duckSize, visH);
          ctx.clip();
        }
        ctx.drawImage(img, -duckSize / 2, -duckSize / 2, duckSize, duckSize);
        ctx.restore();
      }

      // 3. Przednia warstwa koszyka (przykrywa nogi kaczki!)
      drawBasketFront(ctx, basketCx, basketCy, basketW, basketH, (brot * Math.PI) / 180, bsx, bsy, handleUp);

      // 4. Dymek KWA!
      if (showQuack) {
        const qx = stage.left + sw * 0.56;
        const qy = stage.top + sh * 0.14;
        ctx.font = '700 12px "Space Mono", monospace';
        const tw = ctx.measureText(quackText).width + 14;
        ctx.fillStyle = '#1b1927';
        ctx.strokeStyle = '#d97a32';
        ctx.lineWidth = 1.3;
        ctx.fillRect(qx - tw / 2, qy - 10, tw, 20);
        ctx.strokeRect(qx - tw / 2, qy - 10, tw, 20);
        ctx.fillStyle = '#ffad5c';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(quackText, qx, qy);
      }

      ctx.restore();

      return {
        done: false,
        hud: {
          hideIdleDuck: true,
          say,
          statusText: 'online',
          statusTone: 'normal',
        },
      };
    },
  };
}
