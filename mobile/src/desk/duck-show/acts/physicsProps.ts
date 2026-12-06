/**
 * Nowe akty #5–#7 (akty z fizyką rekwizytów):
 *   - magnet: elektromagnes/magnes podkowiasty przyciągający żelazny złom prawem 1/r² (miedź zostaje na podłodze!)
 *   - fan: test wentylatora PC 120mm (bezwładność łopatek, strugi wiatru, wiatr odpycha kaczkę!)
 *   - capacitor: ładowanie wielkiego kondensatora 4700µF + zabawny statyczny mikro-strzał przy dotknięciu śrubokrętem!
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
  drawDuckWing,
} from '../stageUtil';
import { clamp, easeInOut, easeOut, lerp, type ActStepResult, type DuckAct, type SceneLayout } from '../types';

const WALKS: ShowSpriteKey[] = ['duck_walk_0', 'duck_walk_1', 'duck_walk_2', 'duck_walk_3'];
const STROLLS: ShowSpriteKey[] = ['basket_stroll_0', 'basket_stroll_1', 'basket_stroll_2', 'basket_stroll_3'];

// ─────────────────────────────────────────────────────────────────────────────
// AKT #5: MAGNES I SORTOWANIE ZŁOMU (prawdziwe przyciąganie F ~ 1/r²!)
// ─────────────────────────────────────────────────────────────────────────────
type ScrapPiece = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  ferrous: boolean;
  stuck: boolean;
  offX: number;
  offY: number;
  kind: 'nut' | 'screw' | 'washer' | 'copper';
};

export function createMagnetAct(): DuckAct {
  const TOTAL = 11.4;
  let t = 0;
  let scraps: ScrapPiece[] = [];

  function resetAll() {
    t = 0;
    scraps = [
      { x: 64, y: BOX_FLOOR_Y - 5, vx: 0, vy: 0, rot: 0.2, ferrous: true, stuck: false, offX: -12, offY: 6, kind: 'nut' },
      { x: 84, y: BOX_FLOOR_Y - 4, vx: 0, vy: 0, rot: 0.6, ferrous: true, stuck: false, offX: 11, offY: 5, kind: 'screw' },
      { x: 102, y: BOX_FLOOR_Y - 5, vx: 0, vy: 0, rot: 0, ferrous: false, stuck: false, offX: 0, offY: 0, kind: 'copper' },
      { x: 120, y: BOX_FLOOR_Y - 4, vx: 0, vy: 0, rot: -0.3, ferrous: true, stuck: false, offX: -4, offY: 12, kind: 'washer' },
      { x: 138, y: BOX_FLOOR_Y - 5, vx: 0, vy: 0, rot: 0.9, ferrous: true, stuck: false, offX: 7, offY: 13, kind: 'nut' },
      { x: 74, y: BOX_FLOOR_Y - 10, vx: 0, vy: 0, rot: -0.5, ferrous: true, stuck: false, offX: 2, offY: 6, kind: 'screw' },
    ];
  }
  resetAll();

  return {
    id: 'magnet',
    reset() {
      resetAll();
    },
    step(dt: number, ctx: CanvasRenderingContext2D, layout: SceneLayout): ActStepResult {
      t += dt;
      if (t >= TOTAL) return { done: true, hud: { hideIdleDuck: true } };

      let duckX = BOX_CW + 70;
      let duckY = BOX_DUCK_Y;
      let duckRot = 0;
      let sprite: ShowSpriteKey = 'duck_walk_0';
      let magX = duckX - 58;
      let magY = 166;
      let magRot = 0.25;
      let magActive = false;
      let bubble = '';
      let say = 'Sortujemy złom magnesem neodymowym!';

      if (t < 2.0) {
        const p = easeOut(t / 2.0);
        duckX = lerp(BOX_CW + 70, 212, p);
        const stp = t * 9;
        duckY = BOX_DUCK_Y - Math.abs(Math.sin(stp)) * 5;
        duckRot = Math.sin(stp) * 3;
        sprite = WALKS[Math.floor(t * 9) % 4];
        magX = duckX - 58;
        magY = 164 - Math.abs(Math.sin(stp)) * 3;
      } else if (t < 7.2) {
        const st = t - 2.0;
        duckX = 212;
        magActive = true;
        if (st < 3.4) {
          const sweep = Math.sin((st / 3.4) * Math.PI * 1.6);
          magX = 114 - sweep * 36;
          magY = 196 + Math.sin(st * 4) * 5;
          magRot = 0.1 + sweep * 0.2;
          sprite = 'duck_push';
          duckRot = -6;
          say = 'Stal łapie! Miedź zostaje na stole...';
        } else {
          const lift = easeOut(clamp((st - 3.4) / 1.0, 0, 1));
          magX = lerp(114, 146, lift);
          magY = lerp(196, 148, lift);
          magRot = -0.15;
          const talk = st > 4.2 && Math.floor(st * 6) % 2 === 0;
          sprite = talk ? 'duck_talk' : 'coffee_happy_0';
          bubble = 'ZŁOM ZEBRANY!';
          say = '5 stalowych śrubek złapanych! Miedź osobno.';
        }
      } else {
        const p = easeInOut(clamp((t - 7.2) / 3.8, 0, 1));
        duckX = lerp(212, -74, p);
        const stp = t * 9;
        duckY = BOX_DUCK_Y - Math.abs(Math.sin(stp)) * 5;
        duckRot = -3 + Math.sin(stp) * 3;
        sprite = WALKS[Math.floor(t * 9) % 4];
        magX = duckX - 58;
        magY = 152 - Math.abs(Math.sin(stp)) * 3;
        magRot = -0.1;
        say = 'Niosę złom do pojemnika na stal!';
      }

      // Fizyka przyciągania magnetycznego F ~ 1 / r^2
      const poleX = magX;
      const poleY = magY + 14;
      for (const s of scraps) {
        if (s.stuck) {
          s.x = poleX + s.offX;
          s.y = poleY + s.offY;
          continue;
        }
        if (magActive && s.ferrous) {
          const dx = poleX - s.x;
          const dy = poleY - s.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 18 * 18) {
            s.stuck = true;
            s.vx = 0;
            s.vy = 0;
          } else if (d2 < 95 * 95) {
            const d = Math.sqrt(d2);
            const force = 520000 / (d2 + 120);
            s.vx += (dx / d) * force * dt;
            s.vy += (dy / d) * force * dt;
            s.rot += 6 * dt;
          }
        }
        s.vy += 420 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (s.y > BOX_FLOOR_Y - 4) {
          s.y = BOX_FLOOR_Y - 4;
          s.vy = 0;
          s.vx *= 0.78;
        }
      }

      beginBoxStage(ctx, layout);

      drawBoxShadow(ctx, duckX, 54, 0.34);
      drawBoxDuck(ctx, sprite, duckX, duckY, duckRot);
      drawDuckWing(ctx, duckX - 20, duckY + 14, magX + 10, magY - 6, true);

      // Linie pola magnetycznego
      if (magActive) {
        ctx.save();
        for (let r = 0; r < 3; r++) {
          const u = (t * 1.8 + r * 0.33) % 1;
          ctx.strokeStyle = `rgba(110, 225, 255, ${(1 - u) * 0.52})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(poleX, poleY, 12 + u * 36, 0.1 * Math.PI, 0.9 * Math.PI);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Magnes podkowiasty
      ctx.save();
      ctx.translate(magX, magY);
      ctx.rotate(magRot);
      ctx.strokeStyle = '#d93232';
      ctx.lineWidth = 9;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.arc(0, 0, 16, Math.PI, 0, false);
      ctx.lineTo(16, 14);
      ctx.moveTo(-16, 0);
      ctx.lineTo(-16, 14);
      ctx.stroke();
      // Srebrne bieguny N/S
      ctx.fillStyle = '#dce5f2';
      ctx.fillRect(-20.5, 9, 9, 8);
      ctx.fillRect(11.5, 9, 9, 8);
      ctx.restore();

      // Elementy złomu
      for (const s of scraps) {
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rot);
        if (s.kind === 'copper') {
          ctx.fillStyle = '#d97a32';
          ctx.strokeStyle = '#5c2d0b';
          ctx.lineWidth = 1.2;
          ctx.fillRect(-7, -4, 14, 8);
          ctx.strokeRect(-7, -4, 14, 8);
        } else if (s.kind === 'screw') {
          ctx.fillStyle = '#a8b5cc';
          ctx.fillRect(-7, -2, 11, 4);
          ctx.fillRect(3, -4.5, 4, 9);
        } else if (s.kind === 'washer') {
          ctx.strokeStyle = '#c0cce0';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = '#9aa8bf';
          ctx.strokeStyle = '#333b4a';
          ctx.lineWidth = 1.2;
          ctx.fillRect(-4.5, -4.5, 9, 9);
          ctx.strokeRect(-4.5, -4.5, 9, 9);
        }
        ctx.restore();
      }

      if (bubble) drawBoxBubble(ctx, bubble, duckX - 10, 26, '#78d2ff');
      ctx.restore();

      return { done: false, hud: { hideIdleDuck: true, say } };
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// AKT #6: WENTYLATOR PC 120mm (tunel aerodynamiczny + bezwładność śmigła!)
// ─────────────────────────────────────────────────────────────────────────────
type WindMote = { x: number; y: number; vx: number; vy: number; len: number; alpha: number };

export function createFanAct(): DuckAct {
  const TOTAL = 11.8;
  let t = 0;
  let bladeAngle = 0;
  let bladeVel = 0;
  const motes: WindMote[] = [];

  return {
    id: 'fan',
    reset() {
      t = 0;
      bladeAngle = 0;
      bladeVel = 0;
      motes.length = 0;
    },
    step(dt: number, ctx: CanvasRenderingContext2D, layout: SceneLayout): ActStepResult {
      t += dt;
      if (t >= TOTAL) return { done: true, hud: { hideIdleDuck: true } };

      let duckX = -68;
      let duckY = BOX_DUCK_Y;
      let duckRot = 0;
      let sprite: ShowSpriteKey = 'basket_stroll_0';
      let fanX = duckX + 64;
      let fanY = BOX_FLOOR_Y - 38;
      let powerOn = false;
      let bubble = '';
      let say = 'Testujemy wentylator 120mm ze starego PC!';

      if (t < 2.1) {
        const p = easeOut(t / 2.1);
        duckX = lerp(-68, 174, p);
        fanX = lerp(-4, 72, p);
        const stp = t * 8.5;
        duckY = BOX_DUCK_Y - Math.abs(Math.sin(stp)) * 4;
        duckRot = Math.sin(stp) * 3;
        sprite = STROLLS[Math.floor(t * 5) % 4];
      } else if (t < 8.4) {
        const ft = t - 2.1;
        fanX = 72;
        if (ft < 4.2) {
          powerOn = true;
          const windForce = clamp(bladeVel / 42, 0, 1);
          // Realny opór aerodynamiczny lekko cofa kaczkę i pochyla ją pod wiatr!
          duckX = 174 + windForce * 42 + Math.sin(t * 28) * 1.8 * windForce;
          duckY = BOX_DUCK_Y + windForce * 3;
          duckRot = -10 * windForce + Math.sin(t * 22) * 2.5 * windForce;
          sprite = windForce > 0.35 ? 'duck_push' : 'duck_idle';
          if (windForce > 0.65) {
            bubble = 'HURAGAN!!';
            say = 'Łożyska zdrowe — wieje jak 4000 RPM!!';
          } else {
            say = 'Rozkręcam obroty wentylatora...';
          }
        } else {
          powerOn = false;
          const windForce = clamp(bladeVel / 42, 0, 1);
          duckX = 174 + windForce * 42;
          duckRot = -6 * windForce;
          sprite = ft > 5.0 ? 'coffee_happy_0' : 'duck_idle';
          bubble = ft > 5.2 ? 'CHŁODZI!' : '';
          say = 'Wyłączam! Łopatki gładko wyhamowują.';
        }
      } else {
        const p = easeInOut(clamp((t - 8.4) / 3.2, 0, 1));
        duckX = lerp(174, BOX_CW + 72, p);
        fanX = lerp(72, BOX_CW + 120, p);
        const stp = t * 8.5;
        duckY = BOX_DUCK_Y - Math.abs(Math.sin(stp)) * 4;
        duckRot = 3 + Math.sin(stp) * 3;
        sprite = STROLLS[Math.floor(t * 5) % 4];
        say = 'Wentylator trafia na Market!';
      }

      // Fizyka bezwładności wirnika
      const targetVel = powerOn ? 44 : 0;
      bladeVel += (targetVel - bladeVel) * (powerOn ? 2.4 : 1.7) * dt;
      bladeAngle += bladeVel * dt;

      if (bladeVel > 12 && Math.random() < clamp(bladeVel / 32, 0, 1)) {
        motes.push({
          x: fanX + 26,
          y: fanY + (Math.random() - 0.5) * 56,
          vx: 160 + bladeVel * 7.5 + Math.random() * 90,
          vy: (Math.random() - 0.5) * 26,
          len: 14 + Math.random() * 24,
          alpha: 0.45 + Math.random() * 0.4,
        });
      }
      for (let i = motes.length - 1; i >= 0; i--) {
        const m = motes[i];
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.alpha -= 0.9 * dt;
        if (m.alpha <= 0 || m.x > BOX_CW + 20) motes.splice(i, 1);
      }

      beginBoxStage(ctx, layout);

      // 1. Kaczka opierająca się podmuchowi
      drawBoxShadow(ctx, duckX, 54, 0.34);
      drawBoxDuck(ctx, sprite, duckX, duckY, duckRot);

      // 2. Strugi powietrza
      ctx.save();
      ctx.lineCap = 'round';
      for (const m of motes) {
        ctx.strokeStyle = `rgba(185, 232, 255, ${m.alpha})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(m.x - m.len, m.y - m.vy * 0.04);
        ctx.stroke();
      }
      ctx.restore();

      // 3. Wentylator PC 120mm (widok z przodu/boku z obracającymi się łopatkami i rozmyciem)
      ctx.save();
      ctx.translate(fanX, fanY);
      ctx.fillStyle = '#1e202d';
      ctx.strokeStyle = '#5a627d';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-34, -34, 68, 68, 6);
      ctx.fill();
      ctx.stroke();

      // Wnętrze obudowy + pierścień LED
      ctx.fillStyle = '#10121a';
      ctx.beginPath();
      ctx.arc(0, 0, 29, 0, Math.PI * 2);
      ctx.fill();
      if (bladeVel > 8) {
        ctx.strokeStyle = `rgba(80, 215, 255, ${clamp(bladeVel / 42, 0, 0.75)})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, 28, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 7 łopatek wirnika
      ctx.save();
      ctx.rotate(bladeAngle);
      for (let b = 0; b < 7; b++) {
        ctx.rotate((Math.PI * 2) / 7);
        ctx.fillStyle = bladeVel > 24 ? 'rgba(130, 145, 175, 0.55)' : '#5d667e';
        ctx.beginPath();
        ctx.ellipse(14, 0, 12, 4.2, 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Piasta
      ctx.fillStyle = '#2d3245';
      ctx.strokeStyle = '#7c86a6';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      if (bubble) drawBoxBubble(ctx, bubble, duckX, 26, '#78d2ff');
      ctx.restore();

      return { done: false, hud: { hideIdleDuck: true, say } };
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// AKT #7: KONDENSATOR 4700µF (ładowanie + statyczny POP! i śmieszny podskok!)
// ─────────────────────────────────────────────────────────────────────────────
type Puff = { x: number; y: number; vx: number; vy: number; r: number; a: number };

export function createCapacitorAct(): DuckAct {
  const TOTAL = 11.4;
  let t = 0;
  let popped = false;
  let flash = 0;
  const puffs: Puff[] = [];

  function resetAll() {
    t = 0;
    popped = false;
    flash = 0;
    puffs.length = 0;
  }

  return {
    id: 'capacitor',
    reset() {
      resetAll();
    },
    step(dt: number, ctx: CanvasRenderingContext2D, layout: SceneLayout): ActStepResult {
      t += dt;
      if (t >= TOTAL) return { done: true, hud: { hideIdleDuck: true } };

      let duckX = -68;
      let duckY = BOX_DUCK_Y;
      let duckRot = 0;
      let sprite: ShowSpriteKey = 'basket_stroll_0';
      let capX = duckX + 68;
      let capY = BOX_FLOOR_Y - 34;
      let charge = 0;
      let poke = false;
      let bubble = '';
      let say = 'Sprawdźmy ten wielki kondensator 4700µF...';

      if (t < 2.0) {
        const p = easeOut(t / 2.0);
        duckX = lerp(-68, 120, p);
        capX = lerp(0, 232, p);
        const stp = t * 8.5;
        duckY = BOX_DUCK_Y - Math.abs(Math.sin(stp)) * 5;
        duckRot = Math.sin(stp) * 3;
        sprite = STROLLS[Math.floor(t * 5) % 4];
      } else if (t < 5.2) {
        const ct = t - 2.0;
        duckX = 120;
        capX = 232;
        charge = clamp(ct / 2.8, 0, 1);
        sprite = ct > 2.2 ? 'basket_look_r' : 'duck_idle';
        duckRot = Math.sin(ct * 3) * 2;
        say = `Ładuje się... ${Math.round(charge * 100)}% (63V!)`;
      } else if (t < 6.4) {
        const pt = t - 5.2;
        duckX = 120;
        capX = 232;
        if (pt < 0.35) {
          charge = 1;
          poke = true;
          sprite = 'duck_push';
          duckRot = 5;
          say = 'Dotknę śrubokrętem nóżek...';
        } else {
          charge = 0;
          if (!popped) {
            popped = true;
            flash = 1.0;
            for (let k = 0; k < 10; k++) {
              puffs.push({
                x: capX + (Math.random() - 0.5) * 14,
                y: capY - 38,
                vx: (Math.random() - 0.5) * 45,
                vy: -35 - Math.random() * 55,
                r: 5 + Math.random() * 6,
                a: 0.72,
              });
            }
          }
          const hop = clamp((pt - 0.35) / 0.6, 0, 1);
          duckX = 120 - Math.sin(hop * Math.PI) * 18;
          duckY = BOX_DUCK_Y - Math.sin(hop * Math.PI) * 34;
          duckRot = -Math.sin(hop * Math.PI) * 22;
          sprite = hop < 0.75 ? 'coffee_slip' : 'duck_idle';
          bubble = 'PSTRYK!! KWA!!';
          say = 'AŁA! Ten kondensator jeszcze trzymał!';
        }
      } else if (t < 8.6) {
        duckX = 120;
        capX = 232;
        const talk = Math.floor(t * 5) % 2 === 0;
        sprite = talk ? 'duck_talk' : 'duck_idle';
        bubble = 'JUŻ BEZPIECZNY!';
        say = 'Rozładowany do 0V — można lutować!';
      } else {
        const p = easeInOut(clamp((t - 8.6) / 2.7, 0, 1));
        duckX = lerp(120, BOX_CW + 72, p);
        capX = lerp(232, BOX_CW + 124, p);
        const stp = t * 8.5;
        duckY = BOX_DUCK_Y - Math.abs(Math.sin(stp)) * 5;
        duckRot = 3 + Math.sin(stp) * 3;
        sprite = STROLLS[Math.floor(t * 5) % 4];
        say = 'Wracam po rezystor rozładowczy...';
      }

      flash = Math.max(0, flash - dt * 4.5);
      for (let i = puffs.length - 1; i >= 0; i--) {
        const pf = puffs[i];
        pf.x += pf.vx * dt;
        pf.y += pf.vy * dt;
        pf.r += 14 * dt;
        pf.a -= 0.85 * dt;
        if (pf.a <= 0) puffs.splice(i, 1);
      }

      beginBoxStage(ctx, layout);

      drawBoxShadow(ctx, duckX, 52, 0.34);
      drawBoxDuck(ctx, sprite, duckX, duckY, duckRot);

      // Wielki niebieski kondensator elektrolityczny 4700µF
      const vib = charge > 0.6 ? (Math.random() - 0.5) * 1.8 * charge : 0;
      ctx.save();
      ctx.translate(capX + vib, capY);
      // Dwie nóżki u góry
      ctx.strokeStyle = '#cfd8e8';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-10, -28);
      ctx.lineTo(-10, -44);
      ctx.moveTo(10, -28);
      ctx.lineTo(10, -44);
      ctx.stroke();

      // Cylinder
      ctx.fillStyle = '#1b4f9c';
      ctx.strokeStyle = '#0d264d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-24, -30, 48, 64, 6);
      ctx.fill();
      ctx.stroke();
      // Jasny pasek minusa (-)
      ctx.fillStyle = '#c9daf5';
      ctx.fillRect(10, -28, 9, 60);
      ctx.fillStyle = '#0f2d5c';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('-', 14.5, -12);
      ctx.fillText('-', 14.5, 6);
      ctx.fillText('-', 14.5, 22);
      // Napis 4700uF
      ctx.fillStyle = '#e8f1ff';
      ctx.font = 'bold 7.5px "Space Mono", monospace';
      ctx.fillText('4700uF', -5, -2);
      ctx.fillText('63V', -5, 10);

      // Pasek naładowania
      if (charge > 0.02) {
        ctx.fillStyle = '#111622';
        ctx.fillRect(-19, 21, 26, 6);
        ctx.fillStyle = charge > 0.8 ? '#ff6b4a' : '#53c978';
        ctx.fillRect(-18, 22, 24 * charge, 4);
      }
      ctx.restore();

      // Śrubokręt w skrzydełku przy zwieraniu
      if (poke) {
        drawDuckWing(ctx, duckX + 20, duckY + 12, capX - 42, capY - 38, false);
        ctx.strokeStyle = '#d4dce8';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(capX - 44, capY - 38);
        ctx.lineTo(capX + 10, capY - 40);
        ctx.stroke();
        ctx.fillStyle = '#e07b28';
        ctx.fillRect(capX - 64, capY - 43, 22, 10);
      }

      // Obłoczek ozonu po strzale
      for (const pf of puffs) {
        ctx.fillStyle = `rgba(195, 215, 235, ${pf.a})`;
        ctx.beginPath();
        ctx.arc(pf.x, pf.y, pf.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Błysk statyczny między nóżkami
      if (flash > 0.04) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(capX, capY - 40, 2, capX, capY - 40, 56 * flash);
        g.addColorStop(0, `rgba(255,255,255,${flash})`);
        g.addColorStop(0.35, `rgba(110,225,255,${0.7 * flash})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(capX, capY - 40, 56 * flash, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (bubble) drawBoxBubble(ctx, bubble, duckX + 12, 26, '#78d2ff');
      ctx.restore();

      return { done: false, hud: { hideIdleDuck: true, say } };
    },
  };
}
