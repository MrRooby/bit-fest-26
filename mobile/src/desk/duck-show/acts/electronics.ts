/**
 * Nowe akty #2–#4 (diagnostyka warsztatowa):
 *   - multimeter: pomiar napięcia na baterii/płytce żółtym multimetrem (wiszące przewody krzywej łańcuchowej + LCD + iskierka + BEEP!)
 *   - magnifier: inspekcja PCB mosiężną lupą z prawdziwym powiększeniem 2.2× wewnątrz soczewki!
 *   - oscilloscope: strojenie oscyloskopu CRT z zielonym fosforem i figurą Lissajous!
 */
import type { ShowSpriteKey } from '../sprites';
import {
  BOX_CW,
  BOX_DUCK_Y,
  BOX_FLOOR_Y,
  beginBoxStage,
  drawBoxBubble,
  drawBoxDuck,
  drawBoxShadow,
} from '../stageUtil';
import { clamp, easeInOut, easeOut, lerp, type ActStepResult, type DuckAct, type SceneLayout } from '../types';

const WALKS: ShowSpriteKey[] = ['duck_walk_0', 'duck_walk_1', 'duck_walk_2', 'duck_walk_3'];
const STROLLS: ShowSpriteKey[] = ['basket_stroll_0', 'basket_stroll_1', 'basket_stroll_2', 'basket_stroll_3'];

// ─────────────────────────────────────────────────────────────────────────────
// AKT #2: MULTIMETR (pomiar napięcia + wiszące przewody + LCD + BEEP)
// ─────────────────────────────────────────────────────────────────────────────
export function createMultimeterAct(): DuckAct {
  const TOTAL = 11.8;
  let t = 0;

  return {
    id: 'multimeter',
    reset() {
      t = 0;
    },
    step(dt: number, ctx: CanvasRenderingContext2D, layout: SceneLayout): ActStepResult {
      t += dt;
      if (t >= TOTAL) return { done: true, hud: { hideIdleDuck: true } };

      let duckX = BOX_CW + 68;
      let duckY = BOX_DUCK_Y;
      let duckRot = 0;
      let sprite: ShowSpriteKey = 'duck_walk_0';
      let meterX = duckX - 58;
      let meterY = 188;
      let probing = false;
      let probeP = 0;
      let voltage = 0;
      let beepWave = 0;
      let bubble = '';
      let say = 'Sprawdźmy napięcie na tym ogniwie...';

      const battX = 56;
      const battY = BOX_FLOOR_Y - 22;

      if (t < 2.0) {
        const p = easeOut(t / 2.0);
        duckX = lerp(BOX_CW + 68, 224, p);
        const stp = t * 9.5;
        duckY = BOX_DUCK_Y - Math.abs(Math.sin(stp)) * 5;
        duckRot = Math.sin(stp) * 3;
        sprite = WALKS[Math.floor(t * 9) % 4];
        meterX = duckX - 56;
        meterY = 176 - Math.abs(Math.sin(stp)) * 3;
      } else if (t < 7.8) {
        const pt = t - 2.0;
        duckX = 224;
        meterX = 148;
        meterY = BOX_FLOOR_Y - 29;
        if (pt < 1.1) {
          probeP = easeInOut(pt / 1.1);
          sprite = 'basket_set_down';
          duckRot = -4 * probeP;
          say = 'Przykładam sondy do biegunów...';
        } else if (pt < 4.8) {
          probing = true;
          probeP = 1;
          const mt = pt - 1.1;
          sprite = mt > 2.4 ? 'duck_talk' : 'duck_push';
          duckRot = -5 + Math.sin(mt * 5) * 1.2;
          if (mt < 1.1) {
            voltage = lerp(0.12, 3.84, easeOut(mt / 1.1)) + (Math.random() - 0.5) * 0.08;
            say = `Mierzę... ${voltage.toFixed(2)}V`;
          } else if (mt < 2.5) {
            voltage = lerp(3.84, 12.42, easeInOut((mt - 1.1) / 1.4)) + (Math.random() - 0.5) * 0.06;
            say = `Rośnie! ${voltage.toFixed(2)}V!`;
          } else {
            voltage = 12.42 + (Math.random() - 0.5) * 0.02;
            beepWave = (mt - 2.5) % 0.75;
            bubble = 'BEEP! 12.4V!';
            say = 'Ogniwo sprawne! Trzyma 12.42V!';
          }
        } else {
          probeP = 1 - easeInOut((pt - 4.8) / 1.0);
          sprite = 'coffee_happy_0';
          voltage = 0;
          bubble = 'IGŁA!';
          say = 'Biorę miernik, dobry towar!';
        }
      } else if (t < 9.5) {
        const pt = t - 7.8;
        duckX = 224;
        meterX = lerp(148, 168, easeInOut(clamp(pt / 0.8, 0, 1)));
        meterY = lerp(BOX_FLOOR_Y - 29, 176, easeInOut(clamp(pt / 0.8, 0, 1)));
        sprite = pt < 0.7 ? 'basket_set_down' : 'duck_idle';
        say = 'Zwijam przewody...';
      } else {
        const p = easeInOut(clamp((t - 9.5) / 2.2, 0, 1));
        duckX = lerp(224, -76, p);
        const stp = t * 9.5;
        duckY = BOX_DUCK_Y - Math.abs(Math.sin(stp)) * 5;
        duckRot = -3 + Math.sin(stp) * 3;
        sprite = WALKS[Math.floor(t * 9) % 4];
        meterX = duckX - 54;
        meterY = 176 - Math.abs(Math.sin(stp)) * 3;
        say = 'Idę sprawdzić kolejne ogniwa...';
      }

      beginBoxStage(ctx, layout);

      // 1. Akumulator / pakiet ogniw na podłodze po lewej
      ctx.save();
      ctx.fillStyle = '#243045';
      ctx.strokeStyle = '#5c7299';
      ctx.lineWidth = 2;
      ctx.fillRect(battX - 28, battY - 20, 56, 42);
      ctx.strokeRect(battX - 28, battY - 20, 56, 42);
      // Bieguny (+) czerwony i (-) czarny
      ctx.fillStyle = '#d93838';
      ctx.fillRect(battX - 18, battY - 26, 10, 6);
      ctx.fillStyle = '#383d4f';
      ctx.fillRect(battX + 8, battY - 26, 10, 6);
      ctx.fillStyle = '#a7c0eb';
      ctx.font = 'bold 8px "Space Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('12V LiFe', battX, battY + 3);
      ctx.restore();

      drawBoxShadow(ctx, duckX, 54, 0.34);
      drawBoxDuck(ctx, sprite, duckX, duckY, duckRot);

      // 2. Żółty multimetr cyfrowy
      ctx.save();
      ctx.translate(meterX, meterY);
      ctx.fillStyle = '#e5a928';
      ctx.strokeStyle = '#4f3506';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-22, -30, 44, 58, 5);
      ctx.fill();
      ctx.stroke();
      // Ekran LCD
      ctx.fillStyle = '#7ea37a';
      ctx.strokeStyle = '#263325';
      ctx.lineWidth = 1.2;
      ctx.fillRect(-17, -25, 34, 15);
      ctx.strokeRect(-17, -25, 34, 15);
      ctx.fillStyle = '#121d12';
      ctx.font = 'bold 8.5px "Space Mono", monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${voltage.toFixed(2)}V`, 15, -17.5);
      // Pokrętło
      ctx.fillStyle = '#2a2c38';
      ctx.beginPath();
      ctx.arc(0, 4, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f0c458';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.lineTo(-6, -3);
      ctx.stroke();
      // Gniazda COM / V
      ctx.fillStyle = '#d93838';
      ctx.beginPath();
      ctx.arc(-8, 21, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1c1d26';
      ctx.beginPath();
      ctx.arc(8, 21, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 3. Wiszące przewody pomiarowe (fizyczna krzywa łańcuchowa!) + sondy
      const redTipX = lerp(meterX - 28, battX - 13, probeP);
      const redTipY = lerp(meterY + 14, battY - 26, probeP);
      const blkTipX = lerp(meterX - 16, battX + 13, probeP);
      const blkTipY = lerp(meterY + 18, battY - 26, probeP);

      ctx.save();
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      // Czerwony przewód
      ctx.strokeStyle = '#e03c3c';
      ctx.beginPath();
      ctx.moveTo(meterX - 8, meterY + 21);
      ctx.quadraticCurveTo((meterX - 8 + redTipX) * 0.5, Math.max(meterY + 34, redTipY + 34), redTipX, redTipY);
      ctx.stroke();
      // Czarny przewód
      ctx.strokeStyle = '#262936';
      ctx.beginPath();
      ctx.moveTo(meterX + 8, meterY + 21);
      ctx.quadraticCurveTo((meterX + 8 + blkTipX) * 0.5, Math.max(meterY + 38, blkTipY + 38), blkTipX, blkTipY);
      ctx.stroke();

      // Igły sond
      ctx.strokeStyle = '#dce6f5';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(redTipX, redTipY);
      ctx.lineTo(redTipX + 8, redTipY - 12);
      ctx.moveTo(blkTipX, blkTipY);
      ctx.lineTo(blkTipX + 8, blkTipY - 12);
      ctx.stroke();

      // Mikro-iskierka styku i fale BEEP
      if (probing && Math.random() < 0.35) {
        ctx.fillStyle = '#fff2a8';
        ctx.beginPath();
        ctx.arc(redTipX, redTipY, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
      if (beepWave > 0.01 && beepWave < 0.5) {
        const u = beepWave / 0.5;
        ctx.strokeStyle = `rgba(120, 235, 165, ${1 - u})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(meterX, meterY - 18, 12 + u * 28, -Math.PI * 0.85, -Math.PI * 0.15);
        ctx.stroke();
      }
      ctx.restore();

      if (bubble) drawBoxBubble(ctx, bubble, duckX - 18, 28, '#53c978');
      ctx.restore();

      return { done: false, hud: { hideIdleDuck: true, say } };
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// AKT #3: DETEKTYW Z LUPĄ (prawdziwe powiększenie 2.2× wewnątrz soczewki!)
// ─────────────────────────────────────────────────────────────────────────────
export function createMagnifierAct(): DuckAct {
  const TOTAL = 11.4;
  let t = 0;

  function drawBoard(ctx: CanvasRenderingContext2D) {
    // Płytka PCB leżąca na stole
    ctx.fillStyle = '#143326';
    ctx.strokeStyle = '#3f785c';
    ctx.lineWidth = 2;
    ctx.fillRect(154, 186, 134, 46);
    ctx.strokeRect(154, 186, 134, 46);
    // Ścieżki
    ctx.strokeStyle = '#2d825a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(164, 198);
    ctx.lineTo(205, 198);
    ctx.lineTo(215, 208);
    ctx.lineTo(276, 208);
    ctx.moveTo(164, 220);
    ctx.lineTo(232, 220);
    ctx.lineTo(242, 212);
    ctx.stroke();
    // Układ scalony ATMEGA328P ze złotymi nóżkami!
    ctx.fillStyle = '#151721';
    ctx.strokeStyle = '#5a627a';
    ctx.lineWidth = 1.2;
    ctx.fillRect(206, 196, 34, 24);
    ctx.strokeRect(206, 196, 34, 24);
    ctx.fillStyle = '#f2be42';
    for (let p = 0; p < 6; p++) {
      ctx.fillRect(209 + p * 5, 192, 2.5, 4);
      ctx.fillRect(209 + p * 5, 220, 2.5, 4);
    }
    ctx.fillStyle = '#d4dce8';
    ctx.font = 'bold 4.4px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ATMEGA328', 223, 210);
  }

  return {
    id: 'magnifier',
    reset() {
      t = 0;
    },
    step(dt: number, ctx: CanvasRenderingContext2D, layout: SceneLayout): ActStepResult {
      t += dt;
      if (t >= TOTAL) return { done: true, hud: { hideIdleDuck: true } };

      const lensR = 23;
      const RIGID_REACH = 52; // stała sztywna odległość od uchwytu w skrzydle do środka soczewki (trzonek = 29px, zero rozciągania!)
      let duckX = -68;
      let duckY = BOX_DUCK_Y;
      let duckRot = 0;
      let sprite: ShowSpriteKey = 'basket_stroll_0';
      let handleAng = 0.25; // kąt sztywnej lupy względem uchwytu w skrzydełku
      let sparkle = 0;
      let bubble = '';
      let say = 'Obejrzyjmy luty pod lupą...';

      if (t < 2.0) {
        const p = easeOut(t / 2.0);
        duckX = lerp(-68, 134, p);
        const stp = t * 8.5;
        duckY = BOX_DUCK_Y - Math.abs(Math.sin(stp)) * 5;
        duckRot = Math.sin(stp) * 3;
        sprite = STROLLS[Math.floor(t * 5) % 4];
        handleAng = -0.15 + Math.sin(stp) * 0.08;
      } else if (t < 7.6) {
        const it = t - 2.0;
        const sweep = Math.sin(it * 1.45);
        // Kaczka płynnie przestępuje i przechyla się razem ze sztywną lupą (stała długość trzonka!)
        duckX = 138 + sweep * 30;
        duckY = BOX_DUCK_Y + 3 - Math.abs(Math.sin(it * 2.9)) * 2.5;
        duckRot = 5 + sweep * 4;
        handleAng = 0.56 + Math.cos(it * 2.1) * 0.14;
        sprite = 'ws_reach_right';
        const lx = duckX + 34 + Math.cos(handleAng) * RIGID_REACH;
        if (Math.abs(lx - 223) < 18) {
          sparkle = 1;
          bubble = 'ATMEGA328P!';
          say = 'O! Złote styki i oryginalny ATMEGA328P!';
        } else {
          say = 'Skanuję ścieżki i luty na płytce...';
        }
      } else if (t < 9.2) {
        const ct = t - 7.6;
        duckX = 148;
        handleAng = 0.54;
        sparkle = 0.6 + 0.4 * Math.sin(ct * 14);
        sprite = Math.floor(ct * 5) % 2 === 0 ? 'coffee_happy_0' : 'coffee_happy_1';
        bubble = 'ZŁOTO! KWA!';
        say = 'Stan kolekcjonerski — zero zimnych lutów!';
      } else {
        const p = easeInOut(clamp((t - 9.2) / 2.1, 0, 1));
        duckX = lerp(148, BOX_CW + 72, p);
        const stp = t * 8.5;
        duckY = BOX_DUCK_Y - Math.abs(Math.sin(stp)) * 5;
        duckRot = 3 + Math.sin(stp) * 3;
        sprite = STROLLS[Math.floor(t * 5) % 4];
        handleAng = -0.1 + Math.sin(stp) * 0.08;
        say = 'Wracam po kolejną płytkę...';
      }

      const gripX = duckX + 34;
      const gripY = duckY + 24;
      const ux = Math.cos(handleAng);
      const uy = Math.sin(handleAng);
      const lensX = gripX + ux * RIGID_REACH;
      const lensY = gripY + uy * RIGID_REACH;

      beginBoxStage(ctx, layout);

      // 1. Płytka PCB na stole
      drawBoard(ctx);

      // 2. Kaczka 3D (jej prawdziwe prawe 3D skrzydło trzyma sztywną rączkę lupy!)
      drawBoxShadow(ctx, duckX, 54, 0.34);
      drawBoxDuck(ctx, sprite, duckX, duckY, duckRot);

      // 3. Prawdziwe optyczne powiększenie 2.2× wewnątrz soczewki!
      ctx.save();
      ctx.beginPath();
      ctx.arc(lensX, lensY, lensR, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = '#0f131f';
      ctx.fillRect(lensX - lensR, lensY - lensR, lensR * 2, lensR * 2);
      ctx.translate(lensX, lensY);
      ctx.scale(2.2, 2.2);
      ctx.translate(-lensX, -lensY);
      drawBoard(ctx);
      ctx.restore();

      // 4. Sztywny trzonek o stałej długości (29px) + mosiężna oprawa i refleks na szkle
      ctx.save();
      ctx.strokeStyle = '#6e471a';
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(lensX - ux * lensR, lensY - uy * lensR);
      ctx.lineTo(gripX, gripY);
      ctx.stroke();
      ctx.strokeStyle = '#d9a441';
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.arc(lensX, lensY, lensR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(220, 245, 255, 0.52)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(lensX, lensY, lensR - 5, -Math.PI * 0.82, -Math.PI * 0.42);
      ctx.stroke();

      if (sparkle > 0.1) {
        ctx.fillStyle = `rgba(255, 240, 145, ${sparkle})`;
        ctx.beginPath();
        ctx.arc(lensX + 10, lensY - 10, 4 * sparkle, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (bubble) drawBoxBubble(ctx, bubble, duckX + 26, 26, '#f2be42');
      ctx.restore();

      return { done: false, hud: { hideIdleDuck: true, say } };
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// AKT #4: OSCYLOSKOP CRT (zielony fosfor + strojenie fali Lissajous)
// ─────────────────────────────────────────────────────────────────────────────
export function createOscilloscopeAct(): DuckAct {
  const TOTAL = 11.6;
  let t = 0;

  return {
    id: 'oscilloscope',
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
      let scopeX = duckX - 110;
      let mode: 'noise' | 'sine' | 'lissajous' = 'noise';
      let knobTurn = 0;
      let locked = false;
      let bubble = '';
      let say = 'Wytaczam oscyloskop CRT...';

      if (t < 2.2) {
        const p = easeOut(t / 2.2);
        duckX = lerp(BOX_CW + 72, 236, p);
        scopeX = duckX - 120;
        const stp = t * 9;
        duckY = BOX_DUCK_Y - Math.abs(Math.sin(stp)) * 4;
        duckRot = -4 + Math.sin(stp) * 2.5;
        sprite = WALKS[Math.floor(t * 9) % 4];
      } else if (t < 8.4) {
        const st = t - 2.2;
        duckX = 236;
        scopeX = 114;
        knobTurn = st * 2.6;
        if (st < 2.0) {
          mode = 'noise';
          sprite = 'ws_reach_left';
          duckRot = -3 + Math.sin(st * 8) * 1.5;
          say = 'Szum na linii... kręcę podstawą czasu...';
        } else if (st < 4.2) {
          mode = 'sine';
          sprite = 'ws_reach_left';
          duckRot = -2;
          say = 'O, wchodzi czysta sinusoida 1 kHz!';
        } else {
          mode = 'lissajous';
          locked = true;
          const talk = Math.floor(st * 5) % 2 === 0;
          sprite = talk ? 'duck_talk' : 'duck_idle';
          duckY = BOX_DUCK_Y - (talk ? 3 : 0);
          bubble = 'SYNC LOCK!';
          say = 'Idealna figura Lissajous — sprzęt klasa!';
        }
      } else {
        const p = easeInOut(clamp((t - 8.4) / 3.1, 0, 1));
        duckX = lerp(236, -68, p);
        scopeX = duckX - 120;
        const stp = t * 9;
        duckY = BOX_DUCK_Y - Math.abs(Math.sin(stp)) * 4;
        duckRot = -4 + Math.sin(stp) * 2.5;
        sprite = WALKS[Math.floor(t * 9) % 4];
        mode = 'lissajous';
        locked = true;
        say = 'Odstawiam oscyloskop na półkę...';
      }

      beginBoxStage(ctx, layout);

      drawBoxShadow(ctx, duckX, 52, 0.34);
      drawBoxDuck(ctx, sprite, duckX, duckY, duckRot);

      // Obudowa starego oscyloskopu CRT
      const sx = scopeX - 60;
      const sy = BOX_FLOOR_Y - 86;
      const sw = 120;
      const sh = 82;

      ctx.save();
      ctx.fillStyle = '#2a2d3a';
      ctx.strokeStyle = '#5c637d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(sx, sy, sw, sh, 5);
      ctx.fill();
      ctx.stroke();

      // Kółeczka pod obudową
      ctx.fillStyle = '#15161f';
      ctx.beginPath();
      ctx.arc(sx + 18, BOX_FLOOR_Y - 1, 5, 0, Math.PI * 2);
      ctx.arc(sx + sw - 18, BOX_FLOOR_Y - 1, 5, 0, Math.PI * 2);
      ctx.fill();

      // Ekran CRT z siatką i zieloną poświatą fosforu
      const ex = sx + 8;
      const ey = sy + 9;
      const ew = 72;
      const eh = 58;
      ctx.fillStyle = '#071c12';
      ctx.strokeStyle = '#1f4d36';
      ctx.lineWidth = 1.5;
      ctx.fillRect(ex, ey, ew, eh);
      ctx.strokeRect(ex, ey, ew, eh);

      // Podziałka graticule
      ctx.strokeStyle = 'rgba(65, 195, 120, 0.18)';
      ctx.lineWidth = 0.8;
      for (let g = 1; g < 4; g++) {
        ctx.beginPath();
        ctx.moveTo(ex + (ew / 4) * g, ey);
        ctx.lineTo(ex + (ew / 4) * g, ey + eh);
        ctx.moveTo(ex, ey + (eh / 4) * g);
        ctx.lineTo(ex + ew, ey + (eh / 4) * g);
        ctx.stroke();
      }

      // Krzywa fosforowa na żywo
      ctx.save();
      ctx.beginPath();
      ctx.rect(ex + 1, ey + 1, ew - 2, eh - 2);
      ctx.clip();
      ctx.strokeStyle = '#4bff9e';
      ctx.shadowColor = '#28ff86';
      ctx.shadowBlur = 7;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      if (mode === 'lissajous') {
        for (let k = 0; k <= 80; k++) {
          const a = (k / 80) * Math.PI * 2;
          const px = ex + ew * 0.5 + Math.sin(3 * a + t * 2.2) * (ew * 0.36);
          const py = ey + eh * 0.5 + Math.sin(2 * a) * (eh * 0.36);
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
      } else {
        for (let k = 0; k <= 48; k++) {
          const u = k / 48;
          const px = ex + 2 + u * (ew - 4);
          const raw =
            mode === 'noise'
              ? Math.sin(u * 26 + t * 14) * 10 + Math.sin(u * 61 - t * 21) * 7
              : Math.sin(u * Math.PI * 4 + t * 7) * 18;
          const py = ey + eh * 0.5 + raw;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
      ctx.restore();

      // Panel pokręteł + dioda SYNC
      const kx = sx + 98;
      ctx.fillStyle = locked ? '#4bff9e' : '#ff6b4a';
      ctx.beginPath();
      ctx.arc(kx, sy + 16, 4, 0, Math.PI * 2);
      ctx.fill();

      for (let k = 0; k < 2; k++) {
        const ky = sy + 36 + k * 24;
        ctx.fillStyle = '#1b1d28';
        ctx.strokeStyle = '#8b95b3';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(kx, ky, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        const ang = knobTurn * (k === 0 ? 1 : -0.7);
        ctx.strokeStyle = '#ffad5c';
        ctx.beginPath();
        ctx.moveTo(kx, ky);
        ctx.lineTo(kx + Math.cos(ang) * 7, ky + Math.sin(ang) * 7);
        ctx.stroke();
      }
      ctx.restore();

      if (bubble) drawBoxBubble(ctx, bubble, duckX - 24, 26, '#4bff9e');
      ctx.restore();

      return { done: false, hud: { hideIdleDuck: true, say } };
    },
  };
}
