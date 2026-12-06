/** Akt 2: Kaczka steampunk spawa 4 miedziane pady między dwoma modułami PCB wewnątrz okienka Naczelnego Złomiarza. */
import { getShowSprite, type ShowSpriteKey } from '../sprites';
import { clamp, easeInOut, easeOut, lerp, type ActStepResult, type DuckAct, type SceneLayout } from '../types';

const TOTAL = 13.6;
const CW = 340;
const CH = 248;
const SEAM_X = 99;
const SEAM_Y_TOP = 148;
const SEAM_Y_BOT = 214;
const FLOOR_Y = 232;
const PAD_YS = [154, 171, 188, 205];

const SEAM_N = 64;
const FW = 96;
const FH = 70;
const FSIZE = FW * FH;
const FIX = (x: number, y: number) => x + y * FW;

type Bead = { x: number; y: number; rx: number; ry: number; angle: number; temp: number; shine: number };
type Spark = {
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  temp: number;
  life: number;
  size: number;
  bounces: number;
  canSplit: boolean;
};

function kelvinToRGB(K: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, (K - 550) / 3600));
  const r = Math.min(255, Math.round(255 * Math.pow(Math.min(1, t * 2.2), 0.55)));
  const g = Math.min(255, Math.round(255 * Math.pow(Math.max(0, (t - 0.12) * 1.28), 1.15)));
  const b = Math.min(255, Math.round(255 * Math.pow(Math.max(0, (t - 0.44) * 1.85), 1.45)));
  return [r, g, b];
}

function drawWorkpiecePCB(ctx: CanvasRenderingContext2D) {
  // workpiece-group: left=6%, width=46%, bottom=6%, height=40% w przestrzeni 340×248
  const gx = CW * 0.06;
  const gy = CH * 0.54;
  const gw = CW * 0.46;
  const gh = CH * 0.4;
  ctx.save();
  ctx.translate(gx, gy);
  ctx.scale(gw / 180, gh / 110);

  // Podkładka / blat
  ctx.fillStyle = '#1d1b2b';
  ctx.strokeStyle = '#3c3952';
  ctx.lineWidth = 1.5;
  ctx.fillRect(2, 96, 176, 10);
  ctx.strokeRect(2, 96, 176, 10);

  // Element A (zielony PCB)
  ctx.fillStyle = '#162b22';
  ctx.strokeStyle = '#476659';
  ctx.lineWidth = 2;
  ctx.fillRect(8, 16, 76, 80);
  ctx.strokeRect(8, 16, 76, 80);
  ctx.fillStyle = '#14151e';
  ctx.strokeStyle = '#5d6475';
  ctx.lineWidth = 1.5;
  ctx.fillRect(20, 34, 28, 36);
  ctx.strokeRect(20, 34, 28, 36);
  ctx.strokeStyle = '#2f7a58';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(48, 42);
  ctx.lineTo(74, 42);
  ctx.moveTo(48, 54);
  ctx.lineTo(74, 54);
  ctx.moveTo(48, 66);
  ctx.lineTo(74, 66);
  ctx.stroke();

  // Element B (granatowy PCB)
  ctx.fillStyle = '#1a2133';
  ctx.strokeStyle = '#4c5775';
  ctx.lineWidth = 2;
  ctx.fillRect(96, 16, 76, 80);
  ctx.strokeRect(96, 16, 76, 80);
  ctx.fillStyle = '#171822';
  ctx.strokeStyle = '#6f7894';
  ctx.lineWidth = 1.5;
  ctx.fillRect(128, 28, 28, 24);
  ctx.strokeRect(128, 28, 28, 24);
  ctx.fillStyle = '#232c45';
  ctx.strokeStyle = '#7d8cb3';
  ctx.beginPath();
  ctx.arc(142, 72, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#445c8c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(108, 42);
  ctx.lineTo(128, 42);
  ctx.moveTo(108, 54);
  ctx.lineTo(132, 54);
  ctx.moveTo(108, 72);
  ctx.lineTo(129, 72);
  ctx.stroke();

  // Miedziane pady po obu stronach szwu
  ctx.fillStyle = '#d99748';
  ctx.strokeStyle = '#5e3b14';
  ctx.lineWidth = 1;
  for (const py of [25, 42, 59, 76]) {
    ctx.fillRect(72, py, 12, 10);
    ctx.strokeRect(72, py, 12, 10);
    ctx.fillRect(96, py, 12, 10);
    ctx.strokeRect(96, py, 12, 10);
  }
  ctx.restore();
}

function drawSolderingIron(ctx: CanvasRenderingContext2D, pivotX: number, pivotY: number, rotDeg: number, hotColor: string) {
  ctx.save();
  ctx.translate(pivotX, pivotY);
  ctx.rotate((rotDeg * Math.PI) / 180);
  // 160x76 SVG przeskalowane do kompaktowej lutownicy ~88×30 w 340×248, uchwyt przy (125, 38)
  ctx.scale(0.56, 0.44);
  ctx.translate(-122, -38);

  // Kabel
  ctx.strokeStyle = '#181822';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(138, 44);
  ctx.bezierCurveTo(154, 48, 156, 64, 146, 72);
  ctx.stroke();

  // Rączka
  ctx.fillStyle = '#2b2d3b';
  ctx.strokeStyle = '#5e627a';
  ctx.lineWidth = 1.8;
  ctx.fillRect(86, 30, 54, 18);
  ctx.strokeRect(86, 30, 54, 18);
  ctx.fillStyle = 'rgba(217, 122, 50, 0.88)';
  ctx.fillRect(94, 33, 26, 12);

  // Kołnierz miedziany
  ctx.fillStyle = '#b88a3e';
  ctx.strokeStyle = '#3b2b10';
  ctx.lineWidth = 1.6;
  ctx.fillRect(64, 31, 22, 16);
  ctx.strokeRect(64, 31, 22, 16);

  // Grzałka
  ctx.fillStyle = '#8b92a8';
  ctx.strokeStyle = '#2d3140';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(64, 34);
  ctx.lineTo(22, 36);
  ctx.lineTo(22, 42);
  ctx.lineTo(64, 44);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Rozgrzany grot
  ctx.fillStyle = hotColor;
  ctx.strokeStyle = '#422a10';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(22, 36);
  ctx.lineTo(3, 39);
  ctx.lineTo(22, 42);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

export function createWeldingAct(): DuckAct {
  const seamTemp = new Float32Array(SEAM_N);
  const seamTemp0 = new Float32Array(SEAM_N);
  const seamHaz = new Float32Array(SEAM_N);
  const beads: Bead[] = [];
  const sparks: Spark[] = [];

  // Jos Stam Stable Fluids + Vorticity Confinement dla lekkiego dymku kalafonii
  const fu = new Float32Array(FSIZE);
  const fu0 = new Float32Array(FSIZE);
  const fv = new Float32Array(FSIZE);
  const fv0 = new Float32Array(FSIZE);
  const fsmoke = new Float32Array(FSIZE);
  const fsmoke0 = new Float32Array(FSIZE);
  const fcurl = new Float32Array(FSIZE);
  const fdiv = new Float32Array(FSIZE);
  const fprs = new Float32Array(FSIZE);

  let smokeOff: HTMLCanvasElement | null = null;
  let smokeOffCtx: CanvasRenderingContext2D | null = null;
  let smokeImg: ImageData | null = null;

  function ensureSmokeCanvas() {
    if (smokeOff || typeof document === 'undefined') return;
    smokeOff = document.createElement('canvas');
    smokeOff.width = FW;
    smokeOff.height = FH;
    smokeOffCtx = smokeOff.getContext('2d');
    if (smokeOffCtx) smokeImg = smokeOffCtx.createImageData(FW, FH);
  }

  function fSetBnd(b: number, x: Float32Array) {
    for (let i = 1; i < FW - 1; i++) {
      x[FIX(i, 0)] = b === 2 ? -x[FIX(i, 1)] : x[FIX(i, 1)];
      x[FIX(i, FH - 1)] = b === 2 ? -x[FIX(i, FH - 2)] : x[FIX(i, FH - 2)];
    }
    for (let j = 1; j < FH - 1; j++) {
      x[FIX(0, j)] = b === 1 ? -x[FIX(1, j)] : x[FIX(1, j)];
      x[FIX(FW - 1, j)] = b === 1 ? -x[FIX(FW - 2, j)] : x[FIX(FW - 2, j)];
    }
  }

  function fAdvect(b: number, d: Float32Array, d0: Float32Array, vu: Float32Array, vv: Float32Array, dt: number) {
    const dtX = dt * (FW - 2);
    const dtY = dt * (FH - 2);
    for (let j = 1; j < FH - 1; j++) {
      const row = j * FW;
      for (let i = 1; i < FW - 1; i++) {
        const idx = row + i;
        let x = i - dtX * vu[idx];
        let y = j - dtY * vv[idx];
        if (x < 0.5) x = 0.5;
        else if (x > FW - 1.5) x = FW - 1.5;
        if (y < 0.5) y = 0.5;
        else if (y > FH - 1.5) y = FH - 1.5;
        const i0 = x | 0;
        const j0 = y | 0;
        const s1 = x - i0;
        const s0 = 1 - s1;
        const t1 = y - j0;
        const t0 = 1 - t1;
        const r0 = j0 * FW;
        const r1 = (j0 + 1) * FW;
        d[idx] = s0 * (t0 * d0[r0 + i0] + t1 * d0[r1 + i0]) + s1 * (t0 * d0[r0 + i0 + 1] + t1 * d0[r1 + i0 + 1]);
      }
    }
    fSetBnd(b, d);
  }

  function fProject(vu: Float32Array, vv: Float32Array) {
    const hx = 1 / FW;
    const hy = 1 / FH;
    for (let j = 1; j < FH - 1; j++) {
      const row = j * FW;
      for (let i = 1; i < FW - 1; i++) {
        const idx = row + i;
        fdiv[idx] = -0.5 * ((vu[idx + 1] - vu[idx - 1]) * hx + (vv[idx + FW] - vv[idx - FW]) * hy);
        fprs[idx] = 0;
      }
    }
    fSetBnd(0, fdiv);
    fSetBnd(0, fprs);
    for (let k = 0; k < 10; k++) {
      for (let j = 1; j < FH - 1; j++) {
        const row = j * FW;
        for (let i = 1; i < FW - 1; i++) {
          const idx = row + i;
          fprs[idx] = (fdiv[idx] + fprs[idx - 1] + fprs[idx + 1] + fprs[idx - FW] + fprs[idx + FW]) * 0.25;
        }
      }
      fSetBnd(0, fprs);
    }
    const ihx = 0.5 * FW;
    const ihy = 0.5 * FH;
    for (let j = 1; j < FH - 1; j++) {
      const row = j * FW;
      for (let i = 1; i < FW - 1; i++) {
        const idx = row + i;
        vu[idx] -= (fprs[idx + 1] - fprs[idx - 1]) * ihx;
        vv[idx] -= (fprs[idx + FW] - fprs[idx - FW]) * ihy;
      }
    }
    fSetBnd(1, vu);
    fSetBnd(2, vv);
  }

  function spawnFume(x: number, y: number, hot: boolean) {
    const gx = (x / CW) * FW;
    const gy = (y / CH) * FH;
    const rad = hot ? 2.6 : 2.1;
    const x0 = Math.max(1, Math.floor(gx - rad));
    const x1 = Math.min(FW - 2, Math.ceil(gx + rad));
    const y0 = Math.max(1, Math.floor(gy - rad));
    const y1 = Math.min(FH - 2, Math.ceil(gy + rad));
    const r2 = rad * rad;
    const amt = hot ? 0.42 : 0.24;
    const up = hot ? -1.05 : -0.68;
    for (let j = y0; j <= y1; j++) {
      const dy = j - gy;
      const row = j * FW;
      for (let i = x0; i <= x1; i++) {
        const dx = i - gx;
        const d2 = dx * dx + dy * dy;
        if (d2 < r2) {
          const w = (1 - d2 / r2) * (1 - d2 / r2);
          fsmoke[row + i] = Math.min(1.5, fsmoke[row + i] + amt * w);
          fv[row + i] += up * w;
          fu[row + i] += (Math.random() - 0.5) * 0.48 * w;
        }
      }
    }
  }

  function spawnSpark(x: number, y: number, intensity = 1, isSecondary = false) {
    const ang = isSecondary ? Math.random() * Math.PI * 2 : -Math.PI * (0.1 + Math.random() * 1.1);
    const spd = (isSecondary ? 40 + Math.random() * 80 : 95 + Math.random() * 185) * intensity;
    sparks.push({
      x,
      y,
      px: x,
      py: y,
      vx: Math.cos(ang) * spd + (Math.random() - 0.5) * 35,
      vy: Math.sin(ang) * spd - (isSecondary ? 15 : 40),
      temp: isSecondary ? 2200 + Math.random() * 700 : 3200 + Math.random() * 1100,
      life: isSecondary ? 0.16 + Math.random() * 0.2 : 0.34 + Math.random() * 0.45,
      size: isSecondary ? 1.0 + Math.random() * 0.7 : 1.3 + Math.random() * 1.2,
      bounces: 0,
      canSplit: !isSecondary && Math.random() < 0.26,
    });
  }

  function depositWeldBead(x: number, y: number, radius: number) {
    beads.push({
      x: x + (Math.random() - 0.5) * 1.4,
      y: y + (Math.random() - 0.5) * 0.8,
      rx: radius * (1.05 + Math.random() * 0.18),
      ry: radius * (0.72 + Math.random() * 0.14),
      angle: (Math.random() - 0.5) * 0.35,
      temp: 3200,
      shine: 0.5 + Math.random() * 0.5,
    });
    if (beads.length > 130) beads.shift();
  }

  function stepSmokeFluid(dt: number) {
    for (let j = 1; j < FH - 1; j++) {
      const row = j * FW;
      for (let i = 1; i < FW - 1; i++) {
        fv[row + i] -= 1.55 * fsmoke[row + i] * dt;
      }
    }
    for (let j = 1; j < FH - 1; j++) {
      const row = j * FW;
      for (let i = 1; i < FW - 1; i++) {
        const idx = row + i;
        fcurl[idx] = 0.5 * (fv[idx + 1] - fv[idx - 1] - (fu[idx + FW] - fu[idx - FW]));
      }
    }
    for (let j = 2; j < FH - 2; j++) {
      const row = j * FW;
      for (let i = 2; i < FW - 2; i++) {
        const idx = row + i;
        const dwx = Math.abs(fcurl[idx + 1]) - Math.abs(fcurl[idx - 1]);
        const dwy = Math.abs(fcurl[idx + FW]) - Math.abs(fcurl[idx - FW]);
        const len = Math.hypot(dwx, dwy) + 1e-5;
        fu[idx] += (dwy / len) * fcurl[idx] * 3.1 * dt;
        fv[idx] -= (dwx / len) * fcurl[idx] * 3.1 * dt;
      }
    }
    fProject(fu, fv);
    fu0.set(fu);
    fv0.set(fv);
    fAdvect(1, fu, fu0, fu0, fv0, dt);
    fAdvect(2, fv, fv0, fu0, fv0, dt);
    fProject(fu, fv);
    const vd = Math.exp(-0.42 * dt);
    for (let i = 0; i < FSIZE; i++) {
      fu[i] *= vd;
      fv[i] *= vd;
    }
    fsmoke0.set(fsmoke);
    fAdvect(0, fsmoke, fsmoke0, fu, fv, dt);
    const dec = Math.exp(-1.45 * dt);
    for (let i = 0; i < FSIZE; i++) {
      const val = fsmoke[i] * dec;
      fsmoke[i] = val > 0.004 ? val : 0;
    }
  }

  let t = 0;
  let beadAccum = 0;

  function resetAll() {
    t = 0;
    beadAccum = 0;
    seamTemp.fill(300);
    seamTemp0.fill(300);
    seamHaz.fill(0);
    beads.length = 0;
    sparks.length = 0;
    fu.fill(0);
    fv.fill(0);
    fsmoke.fill(0);
  }

  resetAll();

  return {
    id: 'welding',
    reset() {
      resetAll();
    },
    step(dt: number, ctx: CanvasRenderingContext2D, layout: SceneLayout): ActStepResult {
      ensureSmokeCanvas();
      t += dt;
      if (t >= TOTAL) {
        return { done: true, hud: { hideIdleDuck: false } };
      }

      const FLOOR_DUCK_Y = 58;
      let dx = 124;
      let dy = FLOOR_DUCK_Y;
      let drot = 0;
      let torchRot = 0;
      let arcActive = false;
      let arcX = SEAM_X;
      let arcY = PAD_YS[0];
      let tipX = SEAM_X + 8;
      let tipY = PAD_YS[0];
      let showQuack = false;
      let quackText = 'KWA!';
      let sprite: ShowSpriteKey = 'duck_walk_0';
      let say = 'Rozgrzewam grot...';

      if (t < 1.8) {
        const p = easeOut(t / 1.8);
        dx = lerp(124, 65, p);
        const stepP = t * 10.5;
        dy = FLOOR_DUCK_Y - Math.abs(Math.sin(stepP)) * 2.2;
        drot = Math.sin(stepP) * 3.0;
        torchRot = -6 + Math.sin(stepP) * 3;
        const walks: ShowSpriteKey[] = ['duck_walk_0', 'duck_walk_1', 'duck_walk_2', 'duck_walk_3'];
        sprite = walks[Math.floor(t * 9) % 4];
      } else if (t < 8.8) {
        const wp = (t - 1.8) / 7.0;
        const segFloat = wp * 4;
        const segIdx = Math.min(3, Math.floor(segFloat));
        const segLocal = segFloat - segIdx;
        const padY = PAD_YS[segIdx];
        const nextPadY = PAD_YS[Math.min(3, segIdx + 1)];

        if (segLocal < 0.78) {
          arcActive = true;
          const localP = segLocal / 0.78;
          arcX = SEAM_X + Math.sin(localP * Math.PI * 5) * 2.8;
          arcY = padY - 4 + localP * 8;
          say = `Spawam styk ${segIdx + 1}/4 (${Math.round(wp * 100)}%)...`;
        } else {
          arcActive = false;
          const moveP = easeInOut((segLocal - 0.78) / 0.22);
          arcX = SEAM_X + 6;
          arcY = lerp(padY + 4, nextPadY - 4, moveP);
          say = `Przejście na styk ${Math.min(4, segIdx + 2)}/4...`;
        }

        dx = 64 + (arcActive ? (Math.random() - 0.5) * 0.35 : 0);
        dy = FLOOR_DUCK_Y + 0.5;
        drot = -2.0 + (arcActive ? Math.sin(t * 24) * 0.6 : 0);
        sprite = 'duck_push';

        const pivotX = (dx / 100) * CW - 28;
        const pivotY = (dy / 100) * CH + 4;
        const aimRad = Math.atan2(arcY - pivotY, arcX - pivotX);
        const relDeg = ((aimRad - Math.PI) * 180) / Math.PI;
        const normDeg = ((relDeg + 540) % 360) - 180;
        torchRot = normDeg + (arcActive ? Math.sin(t * 32) * 1.6 : 12);

        tipX = arcX + (arcActive ? 5 : 10);
        tipY = arcY - (arcActive ? 2 : 5);

        if (arcActive) {
          beadAccum += dt;
          if (beadAccum >= 0.06) {
            beadAccum = 0;
            depositWeldBead(arcX, arcY, 3.8 + Math.random() * 1.2);
          }
          const sparkCount = Math.random() < 0.85 ? 2 + ((Math.random() * 2) | 0) : 1;
          for (let s = 0; s < sparkCount; s++) spawnSpark(arcX, arcY, 1.0, false);
          if (Math.random() < 0.42) spawnFume(arcX, arcY, true);
        }
      } else if (t < 11.4) {
        dx = 66;
        const q = (t - 8.8) % 0.65;
        const talk = q > 0.14 && q < 0.38;
        dy = FLOOR_DUCK_Y - (talk ? 1.4 : 0);
        drot = 0;
        torchRot = 24;
        sprite = talk ? 'duck_talk' : 'duck_idle';
        showQuack = talk;
        quackText = 'KWA! TRZYMA!';
        say = 'Zespawano! Ciągłość 100%';
      } else {
        const p = easeInOut((t - 11.4) / 2.0);
        dx = lerp(66, 126, clamp(p, 0, 1));
        const stepP = t * 10.5;
        dy = FLOOR_DUCK_Y - Math.abs(Math.sin(stepP)) * 2.2;
        drot = 3 + Math.sin(stepP) * 3;
        torchRot = 14;
        const walks: ShowSpriteKey[] = ['duck_walk_0', 'duck_walk_1', 'duck_walk_2', 'duck_walk_3'];
        sprite = walks[Math.floor(t * 9) % 4];
        say = 'Odkładam lutownicę...';
      }

      // Fizyka 1D dyfuzji cieplnej + łusek + iskier + Stable Fluids dymu
      if (arcActive) {
        const seamFrac = clamp((arcY - SEAM_Y_TOP) / (SEAM_Y_BOT - SEAM_Y_TOP), 0, 1);
        const cIdx = Math.round(seamFrac * (SEAM_N - 1));
        for (let i = Math.max(1, cIdx - 4); i <= Math.min(SEAM_N - 2, cIdx + 4); i++) {
          const dist = Math.abs(i - cIdx);
          const w = Math.exp(-(dist * dist) / 4.2);
          seamTemp[i] = Math.min(4300, seamTemp[i] + 15500 * w * dt);
          seamHaz[i] = Math.min(1, seamHaz[i] + 1.65 * w * dt);
        }
      }
      seamTemp0.set(seamTemp);
      for (let i = 1; i < SEAM_N - 1; i++) {
        const lap = seamTemp0[i - 1] - 2 * seamTemp0[i] + seamTemp0[i + 1];
        const cool = (seamTemp0[i] - 300) * 1.15 * dt;
        seamTemp[i] = Math.max(300, seamTemp0[i] + 22 * lap * dt - cool);
      }
      for (let i = 0; i < beads.length; i++) {
        const b = beads[i];
        if (b.temp > 300) {
          b.temp = Math.max(300, b.temp - (b.temp - 300) * 1.42 * dt);
          if (b.temp > 820 && Math.random() < 0.04) spawnFume(b.x, b.y, false);
        }
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.px = sp.x;
        sp.py = sp.y;
        sp.vy += 470 * dt;
        sp.vx *= Math.exp(-1.2 * dt);
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.temp = Math.max(700, sp.temp - 2100 * dt);
        sp.life -= dt;
        if (sp.y >= FLOOR_Y && sp.vy > 0 && sp.bounces < 2) {
          sp.y = FLOOR_Y;
          sp.vy = -sp.vy * (0.36 + Math.random() * 0.22);
          sp.vx *= 0.7;
          sp.bounces++;
        }
        if (sp.canSplit && sp.life < 0.24 && sp.temp > 1500) {
          sp.canSplit = false;
          for (let s = 0; s < 3; s++) spawnSpark(sp.x, sp.y, 0.7, true);
        }
        if (sp.life <= 0 || sp.y > CH + 8 || sp.x < -10 || sp.x > CW + 10) sparks.splice(i, 1);
      }
      stepSmokeFluid(Math.min(0.022, dt));

      // Renderowanie w przestrzeni czystego wnętrza okienka DuckWindow z JEDNOLITYM skalowaniem (zero rozciągania!)
      const stage = layout.duckStage;
      const sc = Math.min(stage.width / CW, stage.height / CH);
      const ox = stage.left + (stage.width - CW * sc) * 0.5;
      const oy = stage.bottom - CH * sc;

      ctx.save();
      ctx.beginPath();
      ctx.rect(stage.left + 1, stage.top, stage.width - 2, stage.height);
      ctx.clip();
      ctx.translate(ox, oy);
      ctx.scale(sc, sc);

      // 1. Płytki PCB
      drawWorkpiecePCB(ctx);

      // 2. Kaczka steampunk + kompaktowa lutownica (identyczny rozmiar 74% wysokości co w welding_demo.html!)
      const duckImg = getShowSprite(sprite);
      const duckCx = (dx / 100) * CW;
      const duckCy = (dy / 100) * CH;
      if (duckImg) {
        const dSize = 184;
        ctx.save();
        ctx.translate(duckCx, duckCy);
        ctx.rotate((drot * Math.PI) / 180);
        ctx.drawImage(duckImg, -dSize / 2, -dSize / 2, dSize, dSize);
        ctx.restore();
      }
      const tipColor = arcActive ? '#ffffff' : t > 1.8 && t < 10.5 ? '#ff8b3d' : '#d8a25e';
      drawSolderingIron(ctx, duckCx - 28, duckCy + 4, torchRot, tipColor);

      // 3. Strefa wpływu ciepła (HAZ)
      for (let i = 1; i < SEAM_N - 1; i++) {
        const h = seamHaz[i];
        if (h < 0.04) continue;
        const y = SEAM_Y_TOP + (i / (SEAM_N - 1)) * (SEAM_Y_BOT - SEAM_Y_TOP);
        const grad = ctx.createRadialGradient(SEAM_X, y, 1, SEAM_X, y, 16);
        grad.addColorStop(0, `rgba(110, 82, 165, ${h * 0.28})`);
        grad.addColorStop(0.55, `rgba(185, 118, 52, ${h * 0.18})`);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(SEAM_X - 18, y - 2, 36, 4);
      }

      // 4. Łuski spoiny („stack of dimes”)
      for (let i = 0; i < beads.length; i++) {
        const b = beads[i];
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.angle);
        ctx.fillStyle = 'rgba(8, 8, 14, 0.72)';
        ctx.beginPath();
        ctx.ellipse(0, 1.2, b.rx + 1.2, b.ry + 1.0, 0, 0, Math.PI * 2);
        ctx.fill();
        const metGrad = ctx.createLinearGradient(-b.rx, -b.ry, b.rx, b.ry);
        metGrad.addColorStop(0, '#eef4ff');
        metGrad.addColorStop(0.35, '#a8b4c9');
        metGrad.addColorStop(0.7, '#646e82');
        metGrad.addColorStop(1, '#323847');
        ctx.fillStyle = metGrad;
        ctx.beginPath();
        ctx.ellipse(0, 0, b.rx, b.ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(245, 250, 255, ${0.58 * b.shine})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(-b.rx * 0.18, -b.ry * 0.15, b.ry * 0.72, -Math.PI * 0.85, -Math.PI * 0.15);
        ctx.stroke();
        if (b.temp > 620) {
          const [r, g, bl] = kelvinToRGB(b.temp);
          const alpha = Math.min(1, (b.temp - 620) / 1650);
          ctx.globalCompositeOperation = 'lighter';
          const heatGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, b.rx * 1.5);
          heatGrad.addColorStop(0, `rgba(${r}, ${g}, ${bl}, ${alpha})`);
          heatGrad.addColorStop(0.65, `rgba(${r}, ${Math.round(g * 0.5)}, 0, ${alpha * 0.55})`);
          heatGrad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = heatGrad;
          ctx.beginPath();
          ctx.ellipse(0, 0, b.rx * 1.5, b.ry * 1.5, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 5. Realistyczny dymek kalafonii (Stable Fluids + Vorticity)
      if (smokeOff && smokeOffCtx && smokeImg) {
        const spx = smokeImg.data;
        const ax = (arcX / CW) * FW;
        const ay = (arcY / CH) * FH;
        let hasSmoke = false;
        for (let j = 1; j < FH - 1; j++) {
          const row = j * FW;
          for (let i = 1; i < FW - 1; i++) {
            const idx = row + i;
            const pIdx = idx * 4;
            const d = fsmoke[idx];
            if (d < 0.012) {
              spx[pIdx] = 0;
              spx[pIdx + 1] = 0;
              spx[pIdx + 2] = 0;
              spx[pIdx + 3] = 0;
              continue;
            }
            hasSmoke = true;
            const alpha = Math.min(0.62, 1 - Math.exp(-d * 1.15));
            const gy = fsmoke[idx - FW] - fsmoke[idx + FW];
            const gx = fsmoke[idx - 1] - fsmoke[idx + 1];
            const lit = 0.5 + 0.5 * Math.max(-1, Math.min(1, gy * 2.2 + gx * 0.8));
            const blue = arcActive ? Math.exp(-((i - ax) * (i - ax) + (j - ay) * (j - ay)) / 240) : 0;
            spx[pIdx] = Math.min(255, (124 + lit * 92 + blue * 40) | 0);
            spx[pIdx + 1] = Math.min(255, (132 + lit * 92 + blue * 82) | 0);
            spx[pIdx + 2] = Math.min(255, (148 + lit * 94 + blue * 112) | 0);
            spx[pIdx + 3] = (alpha * 255) | 0;
          }
        }
        if (hasSmoke) {
          smokeOffCtx.putImageData(smokeImg, 0, 0);
          ctx.drawImage(smokeOff, 0, 0, CW, CH);
        }
      }

      // 6. Łuk plazmowy
      if (arcActive) {
        const flicker = 0.72 + 0.28 * Math.sin(t * 190) * Math.cos(t * 113) + Math.random() * 0.22;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const envGlow = ctx.createRadialGradient(arcX, arcY, 2, arcX, arcY, 155 * flicker);
        envGlow.addColorStop(0, `rgba(185, 240, 255, ${0.52 * flicker})`);
        envGlow.addColorStop(0.28, `rgba(72, 168, 255, ${0.26 * flicker})`);
        envGlow.addColorStop(0.7, `rgba(42, 102, 220, ${0.09 * flicker})`);
        envGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = envGlow;
        ctx.beginPath();
        ctx.arc(arcX, arcY, 155 * flicker, 0, Math.PI * 2);
        ctx.fill();

        const flareW = 95 * flicker;
        const flareGrad = ctx.createLinearGradient(arcX - flareW, arcY, arcX + flareW, arcY);
        flareGrad.addColorStop(0, 'rgba(70, 175, 255, 0)');
        flareGrad.addColorStop(0.42, `rgba(145, 225, 255, ${0.42 * flicker})`);
        flareGrad.addColorStop(0.5, `rgba(255, 255, 255, ${0.95 * flicker})`);
        flareGrad.addColorStop(0.58, `rgba(145, 225, 255, ${0.42 * flicker})`);
        flareGrad.addColorStop(1, 'rgba(70, 175, 255, 0)');
        ctx.fillStyle = flareGrad;
        ctx.fillRect(arcX - flareW, arcY - 1.8, flareW * 2, 3.6);

        for (let bolt = 0; bolt < 3; bolt++) {
          ctx.beginPath();
          ctx.moveTo(tipX, tipY);
          for (let s = 1; s < 4; s++) {
            const frac = s / 4;
            ctx.lineTo(
              tipX + (arcX - tipX) * frac + (Math.random() - 0.5) * 7,
              tipY + (arcY - tipY) * frac + (Math.random() - 0.5) * 7,
            );
          }
          ctx.lineTo(arcX + (Math.random() - 0.5) * 2.5, arcY + (Math.random() - 0.5) * 2.5);
          ctx.strokeStyle = bolt === 0 ? '#ffffff' : 'rgba(120, 220, 255, 0.85)';
          ctx.lineWidth = bolt === 0 ? 2.2 : 1.1;
          ctx.stroke();
        }

        const coreGrad = ctx.createRadialGradient(arcX, arcY, 1, arcX, arcY, 14 * flicker);
        coreGrad.addColorStop(0, '#ffffff');
        coreGrad.addColorStop(0.4, `rgba(210, 245, 255, ${0.9 * flicker})`);
        coreGrad.addColorStop(1, 'rgba(80, 170, 255, 0)');
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.arc(arcX, arcY, 14 * flicker, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 7. Balistyczne iskry
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (let i = 0; i < sparks.length; i++) {
        const sp = sparks[i];
        const [r, g, b] = kelvinToRGB(sp.temp);
        const a = Math.min(1, sp.life * 1.9);
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${a})`;
        ctx.lineWidth = sp.size;
        ctx.beginPath();
        ctx.moveTo(sp.px - sp.vx * 0.015, sp.py - sp.vy * 0.015);
        ctx.lineTo(sp.x, sp.y);
        ctx.stroke();
      }
      ctx.restore();

      // 8. Dymek KWA! TRZYMA!
      if (showQuack) {
        ctx.font = '700 13px "Space Mono", monospace';
        const tw = ctx.measureText(quackText).width + 14;
        ctx.fillStyle = '#1b1927';
        ctx.strokeStyle = '#d97a32';
        ctx.lineWidth = 1.5;
        ctx.fillRect(CW * 0.62 - tw / 2, 26, tw, 22);
        ctx.strokeRect(CW * 0.62 - tw / 2, 26, tw, 22);
        ctx.fillStyle = '#ffad5c';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(quackText, CW * 0.62, 37);
      }

      ctx.restore();

      return {
        done: false,
        hud: {
          hideIdleDuck: true,
          say,
          statusText: arcActive ? 'ŁUK 3800K' : 'online',
          statusTone: arcActive ? 'weld' : 'normal',
        },
      };
    },
  };
}
