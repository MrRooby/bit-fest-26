/**
 * Nowe akty #8–#10 (ekspresyjne, komediowe i spójne ruchowo):
 *   - radar: przeszukiwanie pasma anteną paraboliczną z żywym miernikiem dBm i falami sonaru!
 *   - juggle: prawdziwa 3-obiektowa żonglerka paraboliczna (rezystor, koło zębate, dioda LED)!
 *   - blueprint: rozwijanie schematu PCB, zakłopotane kręcenie głową, obrót o 180° do góry nogami + żarówka AHA!
 */
import type { ShowSpriteKey } from '../sprites';
import {
  BOX_CW,
  BOX_DUCK_Y,
  beginBoxStage,
  drawBoxBubble,
  drawBoxDuck,
  drawBoxShadow,
  drawDuckWing,
} from '../stageUtil';
import { clamp, easeInOut, easeOut, lerp, type ActStepResult, type DuckAct, type SceneLayout } from '../types';

const WALKS: ShowSpriteKey[] = ['duck_walk_0', 'duck_walk_1', 'duck_walk_2', 'duck_walk_3'];
const STROLLS: ShowSpriteKey[] = ['basket_stroll_0', 'basket_stroll_1', 'basket_stroll_2', 'basket_stroll_3'];

// ─────────────────────────────────────────────────────────────────────────────
// AKT #8: ANTENA RADAROWA / WYKRYWACZ SYGNAŁU
// ─────────────────────────────────────────────────────────────────────────────
export function createRadarAct(): DuckAct {
  const TOTAL = 11.2;
  let t = 0;

  return {
    id: 'radar',
    reset() {
      t = 0;
    },
    step(dt: number, ctx: CanvasRenderingContext2D, layout: SceneLayout): ActStepResult {
      t += dt;
      if (t >= TOTAL) return { done: true, hud: { hideIdleDuck: true } };

      let duckX = BOX_CW + 72;
      let duckY = BOX_DUCK_Y;
      let duckRot = 0;
      let sprite: ShowSpriteKey = 'duck_walk_0';
      let dishAngle = -2.6; // rad (w lewo)
      let signal = 0.15;
      let locked = false;
      let bubble = '';
      let say = 'Skanuję pasmo w poszukiwaniu sprzętu...';

      if (t < 2.0) {
        const p = easeOut(t / 2.0);
        duckX = lerp(BOX_CW + 72, 184, p);
        const stp = t * 9;
        duckY = BOX_DUCK_Y - Math.abs(Math.sin(stp)) * 5;
        duckRot = Math.sin(stp) * 3;
        sprite = WALKS[Math.floor(t * 9) % 4];
        dishAngle = -2.7;
      } else if (t < 7.6) {
        const st = t - 2.0;
        duckX = 184;
        if (st < 3.6) {
          const sweep = Math.sin(st * 1.9);
          dishAngle = -Math.PI * 0.65 + sweep * 0.65;
          signal = clamp(0.2 + 0.78 * Math.exp(-Math.pow(dishAngle + 2.55, 2) * 4), 0.12, 0.98);
          sprite = sweep > 0 ? 'basket_look_r' : 'basket_look_l';
          duckRot = sweep * 4;
          const dbm = Math.round(lerp(-88, -36, signal));
          say = `Skanuję pasmo... ${dbm} dBm`;
        } else {
          dishAngle = -2.55;
          signal = 0.98;
          locked = true;
          const flap = st < 4.5;
          sprite = flap ? (Math.floor(t * 11) % 2 === 0 ? 'basket_flap_up' : 'basket_flap_dn') : 'duck_talk';
          duckY = BOX_DUCK_Y - (flap ? Math.abs(Math.sin(st * 10)) * 12 : 0);
          bubble = 'SYGNAŁ 5/5!';
          say = 'Namierzyłem ukryty magazyn elektroniki!';
        }
      } else {
        const p = easeInOut(clamp((t - 7.6) / 3.4, 0, 1));
        duckX = lerp(184, -74, p);
        const stp = t * 9.5;
        duckY = BOX_DUCK_Y - Math.abs(Math.sin(stp)) * 5;
        duckRot = -4 + Math.sin(stp) * 3;
        sprite = WALKS[Math.floor(t * 9) % 4];
        dishAngle = -2.75;
        signal = 0.95;
        locked = true;
        say = 'Ruszam w stronę sygnału!';
      }

      beginBoxStage(ctx, layout);

      drawBoxShadow(ctx, duckX, 54, 0.34);
      drawBoxDuck(ctx, sprite, duckX, duckY, duckRot);

      const dishX = duckX - 52;
      const dishY = duckY - 6;
      drawDuckWing(ctx, duckX - 18, duckY + 14, dishX + 12, dishY + 12, true);

      // Fale radarowe wychodzące z talerza
      ctx.save();
      ctx.translate(dishX, dishY);
      ctx.rotate(dishAngle);
      for (let w = 0; w < 3; w++) {
        const u = (t * (locked ? 2.4 : 1.5) + w * 0.33) % 1;
        ctx.strokeStyle = locked
          ? `rgba(83, 201, 120, ${(1 - u) * 0.78})`
          : `rgba(110, 215, 255, ${(1 - u) * 0.55})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(10, 0, 14 + u * 54, -0.55, 0.55);
        ctx.stroke();
      }
      // Talerz paraboliczny
      ctx.strokeStyle = '#cfd8e8';
      ctx.fillStyle = '#31374a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(12, 0, 24, Math.PI * 0.65, Math.PI * 1.35);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Promiennik + migająca dioda
      ctx.strokeStyle = '#8b95b3';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(14, 0);
      ctx.stroke();
      ctx.fillStyle = locked ? '#53c978' : '#ff963f';
      ctx.beginPath();
      ctx.arc(15, 0, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Pasek siły sygnału w rogu
      const bars = 5;
      for (let b = 0; b < bars; b++) {
        const on = signal >= (b + 1) / bars - 0.08;
        ctx.fillStyle = on ? (locked ? '#53c978' : '#ffad5c') : '#282a3b';
        ctx.fillRect(14 + b * 8, 36 - (b + 1) * 4, 5, (b + 1) * 4);
      }

      if (bubble) drawBoxBubble(ctx, bubble, duckX - 10, 26, '#53c978');
      ctx.restore();

      return { done: false, hud: { hideIdleDuck: true, say } };
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// AKT #9: ŻONGLERKA CZĘŚCIAMI (prawdziwa 3-obiektowa kaskada paraboliczna!)
// ─────────────────────────────────────────────────────────────────────────────
export function createJuggleAct(): DuckAct {
  const TOTAL = 11.6;
  let t = 0;

  function drawProp(ctx: CanvasRenderingContext2D, kind: 0 | 1 | 2, x: number, y: number, rot: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    if (kind === 0) {
      // Rezystor z kolorowymi paskami
      ctx.strokeStyle = '#cfd8e8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-14, 0);
      ctx.lineTo(14, 0);
      ctx.stroke();
      ctx.fillStyle = '#d9b57e';
      ctx.strokeStyle = '#5c4119';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-8, -4.5, 16, 9, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#d93838';
      ctx.fillRect(-5, -4, 2, 8);
      ctx.fillStyle = '#38a169';
      ctx.fillRect(-1, -4, 2, 8);
      ctx.fillStyle = '#d97a32';
      ctx.fillRect(3, -4, 2, 8);
    } else if (kind === 1) {
      // Mosiężne koło zębate
      ctx.fillStyle = '#e0a93b';
      ctx.strokeStyle = '#5c3c09';
      ctx.lineWidth = 1.4;
      for (let g = 0; g < 8; g++) {
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-2, -10.5, 4, 4);
      }
      ctx.beginPath();
      ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#151622';
      ctx.beginPath();
      ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Zielona dioda LED
      ctx.strokeStyle = '#cfd8e8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-2.5, 4);
      ctx.lineTo(-2.5, 12);
      ctx.moveTo(2.5, 4);
      ctx.lineTo(2.5, 14);
      ctx.stroke();
      ctx.fillStyle = '#4bff9e';
      ctx.strokeStyle = '#145935';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, -1, 6, Math.PI, 0);
      ctx.lineTo(6, 5);
      ctx.lineTo(-6, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  return {
    id: 'juggle',
    reset() {
      t = 0;
    },
    step(dt: number, ctx: CanvasRenderingContext2D, layout: SceneLayout): ActStepResult {
      t += dt;
      if (t >= TOTAL) return { done: true, hud: { hideIdleDuck: true } };

      let duckX = -68;
      let duckY = BOX_DUCK_Y;
      let duckRot = 0;
      let sprite: ShowSpriteKey = 'basket_stroll_0';
      let juggling = false;
      let jTime = 0;
      let bubble = '';
      let say = 'Czas rozprostować skrzydełka!';

      if (t < 2.0) {
        const p = easeOut(t / 2.0);
        duckX = lerp(-68, 170, p);
        const stp = t * 8.5;
        duckY = BOX_DUCK_Y - Math.abs(Math.sin(stp)) * 5;
        duckRot = Math.sin(stp) * 3;
        sprite = STROLLS[Math.floor(t * 5) % 4];
      } else if (t < 8.2) {
        juggling = true;
        jTime = t - 2.0;
        duckX = 170;
        // Kaczka śledzi wzrokiem lecące komponenty w rytm rzutów
        const sway = Math.sin(jTime * 4.4);
        duckRot = sway * 5;
        duckY = BOX_DUCK_Y - Math.abs(Math.cos(jTime * 4.4)) * 3;
        sprite = sway < -0.2 ? 'basket_look_l' : sway > 0.2 ? 'basket_look_r' : 'coffee_happy_0';
        say = 'Rezystor, zębatka, LED — wszystko pod kontrolą!';
      } else if (t < 9.4) {
        const bt = t - 8.2;
        duckX = 170;
        sprite = bt < 0.65 ? 'basket_set_down' : 'coffee_happy_1';
        duckRot = bt < 0.65 ? 8 * Math.sin((bt / 0.65) * Math.PI) : 0;
        bubble = 'TA-DAA!!';
        say = 'Zero upuszczonych części!';
      } else {
        const p = easeInOut(clamp((t - 9.4) / 2.1, 0, 1));
        duckX = lerp(170, BOX_CW + 72, p);
        const stp = t * 8.5;
        duckY = BOX_DUCK_Y - Math.abs(Math.sin(stp)) * 5;
        duckRot = 3 + Math.sin(stp) * 3;
        sprite = STROLLS[Math.floor(t * 5) % 4];
        say = 'Idę po następne graty...';
      }

      beginBoxStage(ctx, layout);

      drawBoxShadow(ctx, duckX, 54, 0.34);
      drawBoxDuck(ctx, sprite, duckX, duckY, duckRot);

      // Fizyczna 3-obiektowa kaskada paraboliczna (y = y0 - 4*H*u*(1-u), naprzemienne ręce lewo/prawo!)
      if (juggling) {
        const leftHandX = duckX - 46;
        const rightHandX = duckX + 46;
        const handY = duckY + 26;
        const tossCycle = 0.72; // czas jednego rzutu

        // Skrzydła podrzucające w rytm kaskady
        const lLift = Math.sin(jTime * (Math.PI / tossCycle)) * 10;
        const rLift = Math.sin(jTime * (Math.PI / tossCycle) + Math.PI) * 10;
        drawDuckWing(ctx, duckX - 24, duckY + 14, leftHandX, handY - Math.max(0, lLift), true);
        drawDuckWing(ctx, duckX + 24, duckY + 14, rightHandX, handY - Math.max(0, rLift), false);

        const fadeOut = jTime > 5.4 ? clamp(1 - (jTime - 5.4) / 0.8, 0, 1) : 1;
        const arcH = 112 * fadeOut;

        for (let i = 0; i < 3; i++) {
          const local = jTime + i * (tossCycle * 0.6667);
          const tossIdx = Math.floor(local / tossCycle);
          const u = (local % tossCycle) / tossCycle;
          const fromLeft = tossIdx % 2 === 0;
          const sx = fromLeft ? leftHandX : rightHandX;
          const ex = fromLeft ? rightHandX : leftHandX;
          const px = lerp(sx, ex, u);
          const py = handY - 4 * arcH * u * (1 - u);
          drawProp(ctx, i as 0 | 1 | 2, px, py, local * (fromLeft ? 8 : -8));
        }
      }

      if (bubble) drawBoxBubble(ctx, bubble, duckX, 26, '#ffad5c');
      ctx.restore();

      return { done: false, hud: { hideIdleDuck: true, say } };
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// AKT #10: SCHEMAT DO GÓRY NOGAMI + ŻARÓWKA AHA!
// ─────────────────────────────────────────────────────────────────────────────
export function createBlueprintAct(): DuckAct {
  const TOTAL = 11.6;
  let t = 0;

  return {
    id: 'blueprint',
    reset() {
      t = 0;
    },
    step(dt: number, ctx: CanvasRenderingContext2D, layout: SceneLayout): ActStepResult {
      t += dt;
      if (t >= TOTAL) return { done: true, hud: { hideIdleDuck: true } };

      let duckX = BOX_CW + 70;
      let duckY = BOX_DUCK_Y;
      let duckRot = 0;
      let sprite: ShowSpriteKey = 'duck_walk_0';
      let unroll = 0; // 0 = zwinięty rulon, 1 = pełny schemat
      let flipDeg = 180; // zaczyna do góry nogami (180°), potem obraca na 0°!
      let bulb = 0;
      let bubble = '';
      let say = 'Rozwijam schemat nowego projektu...';

      if (t < 2.0) {
        const p = easeOut(t / 2.0);
        duckX = lerp(BOX_CW + 70, 212, p);
        const stp = t * 9;
        duckY = BOX_DUCK_Y - Math.abs(Math.sin(stp)) * 5;
        duckRot = Math.sin(stp) * 3;
        sprite = WALKS[Math.floor(t * 9) % 4];
      } else if (t < 3.0) {
        duckX = 212;
        unroll = easeOut((t - 2.0) / 1.0);
        sprite = 'duck_idle';
        say = 'Zobaczmy ten schemat...';
      } else if (t < 5.6) {
        // Zakłopotane kręcenie głową lewo-prawo — trzyma schemat do góry nogami!
        const ct = t - 3.0;
        duckX = 212;
        unroll = 1;
        flipDeg = 180;
        const tilt = Math.sin(ct * 3.4);
        duckRot = tilt * 9;
        sprite = tilt < 0 ? 'basket_look_l' : 'basket_look_r';
        bubble = ct > 0.7 ? 'HMM...?' : '';
        say = 'Zaraz... dlaczego ten tranzystor wisi w dół?';
      } else if (t < 6.5) {
        // Płynny obrót schematu o 180°!
        const fp = easeInOut((t - 5.6) / 0.9);
        duckX = 212;
        unroll = 1;
        flipDeg = lerp(180, 0, fp);
        sprite = 'duck_idle';
        say = 'Chwileczkę... obróćmy kartkę...';
      } else if (t < 8.4) {
        // ŻARÓWKA AHA!
        const at = t - 6.5;
        duckX = 212;
        unroll = 1;
        flipDeg = 0;
        bulb = clamp(at / 0.25, 0, 1);
        const talk = Math.floor(at * 5) % 2 === 0;
        sprite = talk ? 'duck_talk' : 'coffee_happy_0';
        duckY = BOX_DUCK_Y - (talk ? 4 : 0);
        bubble = 'AHA! DO GÓRY NOGAMI!';
        say = 'Aaa! Trzymałem schemat do góry nogami!';
      } else if (t < 9.3) {
        duckX = 212;
        unroll = 1 - easeInOut((t - 8.4) / 0.9);
        flipDeg = 0;
        sprite = 'basket_set_down';
        say = 'Zwijam plan — teraz wszystko jasne!';
      } else {
        const p = easeInOut(clamp((t - 9.3) / 2.2, 0, 1));
        duckX = lerp(212, -72, p);
        const stp = t * 9;
        duckY = BOX_DUCK_Y - Math.abs(Math.sin(stp)) * 5;
        duckRot = -3 + Math.sin(stp) * 3;
        sprite = WALKS[Math.floor(t * 9) % 4];
        unroll = 0;
        say = 'Idę złożyć ten układ!';
      }

      beginBoxStage(ctx, layout);

      drawBoxShadow(ctx, duckX, 54, 0.34);
      drawBoxDuck(ctx, sprite, duckX, duckY, duckRot);

      // Schemat techniczny (rulon -> rozwinięty blueprint -> obrót 180°)
      const bpX = duckX - 96;
      const bpY = duckY + 12;
      const bw = lerp(16, 108, unroll);
      const bh = 74;

      drawDuckWing(ctx, duckX - 22, duckY + 16, bpX + bw * 0.48, bpY + 10, true);

      ctx.save();
      ctx.translate(bpX, bpY);
      ctx.rotate((flipDeg * Math.PI) / 180);

      ctx.fillStyle = '#123e7a';
      ctx.strokeStyle = '#7bb8ff';
      ctx.lineWidth = 1.8;
      ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
      ctx.strokeRect(-bw / 2, -bh / 2, bw, bh);

      if (unroll > 0.35) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(-bw / 2 + 3, -bh / 2 + 3, bw - 6, bh - 6);
        ctx.clip();
        ctx.strokeStyle = 'rgba(180, 224, 255, 0.85)';
        ctx.lineWidth = 1.2;
        // Siatka schematu
        ctx.beginPath();
        ctx.strokeRect(-42, -26, 84, 52);
        // Symbol wzmacniacza operacyjnego + rezystor + kaczko-bot!
        ctx.moveTo(-34, 0);
        ctx.lineTo(-14, 0);
        ctx.moveTo(-14, -14);
        ctx.lineTo(12, 0);
        ctx.lineTo(-14, 14);
        ctx.closePath();
        ctx.moveTo(12, 0);
        ctx.lineTo(34, 0);
        ctx.stroke();
        // Mała strzałka „GÓRA” żeby widać było, że był do góry nogami!
        ctx.fillStyle = '#a8dcff';
        ctx.font = 'bold 7px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('▲ TOP PCB ▲', 0, -16);
        ctx.restore();
      }
      ctx.restore();

      // Świecąca żółta żarówka „AHA!” nad głową kaczki
      if (bulb > 0.05) {
        const bx = duckX + 8;
        const by = 48;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(bx, by, 2, bx, by, 26 * bulb);
        g.addColorStop(0, `rgba(255, 245, 160, ${0.95 * bulb})`);
        g.addColorStop(0.5, `rgba(255, 200, 60, ${0.45 * bulb})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(bx, by, 26 * bulb, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = '#ffe566';
        ctx.strokeStyle = '#996b00';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(bx, by, 9 * bulb, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#8b95b3';
        ctx.fillRect(bx - 4, by + 8, 8, 5);
      }

      if (bubble) drawBoxBubble(ctx, bubble, duckX - 18, 22, '#ffe566');
      ctx.restore();

      return { done: false, hud: { hideIdleDuck: true, say } };
    },
  };
}
