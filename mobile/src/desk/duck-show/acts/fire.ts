/** Akt 3: Zapłon i wybuch pożaru na pierwszym ogłoszeniu Marketu + Agent Kaczka z gaśnicą CO2 (Stable Fluids + Vorticity + Blackbody). */
import { getShowSprite, type ShowSpriteKey } from '../sprites';
import { clamp, easeInOut, easeOut, lerp, type ActStepResult, type DuckAct, type SceneLayout } from '../types';

const TOTAL = 11.2;
const GW = 192;
const GH = 108;
const SIZE = GW * GH;
const IX = (x: number, y: number) => x + y * GW;

type Ember = { x: number; y: number; vx: number; vy: number; size: number; life: number };
type Mist = { x: number; y: number; vx: number; vy: number; r: number; life: number };

const BB_R = new Uint8Array(256);
const BB_G = new Uint8Array(256);
const BB_B = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const t = i / 255;
  BB_R[i] = Math.round(Math.min(1, Math.pow(Math.min(1, t * 2.35), 0.72)) * 255);
  BB_G[i] = Math.round(Math.min(1, Math.pow(Math.max(0, (t - 0.16) * 1.42), 1.35)) * 255);
  BB_B[i] = Math.round(Math.min(1, Math.pow(Math.max(0, (t - 0.56) * 2.25), 1.85)) * 255);
}

function drawExtinguisher(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number, rotDeg: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((rotDeg * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.translate(-84, -55);

  // Wąż + dysza w lewo
  ctx.strokeStyle = '#1c1c24';
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(70, 26);
  ctx.bezierCurveTo(52, 18, 38, 30, 24, 36);
  ctx.stroke();

  ctx.fillStyle = '#232430';
  ctx.strokeStyle = '#5b5e75';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(26, 31);
  ctx.lineTo(4, 24);
  ctx.lineTo(4, 48);
  ctx.lineTo(26, 41);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#101118';
  ctx.strokeStyle = '#7d819e';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(4, 36, 2.5, 11.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Zawór + dźwignia
  ctx.fillStyle = '#c9a84c';
  ctx.strokeStyle = '#2c2414';
  ctx.lineWidth = 1.5;
  ctx.fillRect(65, 18, 16, 10);
  ctx.strokeRect(65, 18, 16, 10);

  ctx.fillStyle = '#2c2e3b';
  ctx.strokeStyle = '#787c96';
  ctx.beginPath();
  ctx.moveTo(77, 19);
  ctx.lineTo(95, 12);
  ctx.lineTo(97, 16);
  ctx.lineTo(80, 24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Manometr
  ctx.fillStyle = '#e9eef5';
  ctx.strokeStyle = '#2a2d3a';
  ctx.beginPath();
  ctx.arc(64, 24, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#e03131';
  ctx.beginPath();
  ctx.moveTo(64, 24);
  ctx.lineTo(66.5, 21.5);
  ctx.stroke();

  // Czerwony zbiornik CO2
  ctx.fillStyle = '#d92b2b';
  ctx.strokeStyle = '#450c0c';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(57, 28, 32, 62, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 107, 107, 0.45)';
  ctx.fillRect(62, 34, 6, 48);

  // Etykieta CO2
  ctx.fillStyle = '#f3f0e8';
  ctx.strokeStyle = '#301818';
  ctx.lineWidth = 1.2;
  ctx.fillRect(60, 47, 26, 22);
  ctx.strokeRect(60, 47, 26, 22);
  ctx.fillStyle = '#b81d1d';
  ctx.font = 'bold 8px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CO2', 73, 56);
  ctx.fillStyle = '#1a1a24';
  ctx.font = 'bold 5.5px monospace';
  ctx.fillText('6 KG', 73, 64);

  // Podstawa
  ctx.fillStyle = '#252633';
  ctx.fillRect(56, 85, 34, 7);

  ctx.restore();
}

export function createFireAct(): DuckAct {
  const u = new Float32Array(SIZE);
  const u0 = new Float32Array(SIZE);
  const v = new Float32Array(SIZE);
  const v0 = new Float32Array(SIZE);
  const temp = new Float32Array(SIZE);
  const temp0 = new Float32Array(SIZE);
  const soot = new Float32Array(SIZE);
  const soot0 = new Float32Array(SIZE);
  const foam = new Float32Array(SIZE);
  const foam0 = new Float32Array(SIZE);
  const curl = new Float32Array(SIZE);
  const div = new Float32Array(SIZE);
  const prs = new Float32Array(SIZE);
  const sparks: Ember[] = [];
  const mistDrops: Mist[] = [];

  let offCanvas: HTMLCanvasElement | null = null;
  let offCtx: CanvasRenderingContext2D | null = null;
  let offImg: ImageData | null = null;

  function ensureOffCanvas() {
    if (offCanvas || typeof document === 'undefined') return;
    offCanvas = document.createElement('canvas');
    offCanvas.width = GW;
    offCanvas.height = GH;
    offCtx = offCanvas.getContext('2d');
    if (offCtx) offImg = offCtx.createImageData(GW, GH);
  }

  function setBnd(b: number, x: Float32Array) {
    for (let i = 1; i < GW - 1; i++) {
      x[IX(i, 0)] = b === 2 ? -x[IX(i, 1)] : x[IX(i, 1)];
      x[IX(i, GH - 1)] = b === 2 ? -x[IX(i, GH - 2)] : x[IX(i, GH - 2)];
    }
    for (let j = 1; j < GH - 1; j++) {
      x[IX(0, j)] = b === 1 ? -x[IX(1, j)] : x[IX(1, j)];
      x[IX(GW - 1, j)] = b === 1 ? -x[IX(GW - 2, j)] : x[IX(GW - 2, j)];
    }
  }

  function advect(b: number, d: Float32Array, d0: Float32Array, velU: Float32Array, velV: Float32Array, dt: number) {
    const dtX = dt * (GW - 2);
    const dtY = dt * (GH - 2);
    for (let j = 1; j < GH - 1; j++) {
      const row = j * GW;
      for (let i = 1; i < GW - 1; i++) {
        const idx = row + i;
        let x = i - dtX * velU[idx];
        let y = j - dtY * velV[idx];
        if (x < 0.5) x = 0.5;
        else if (x > GW - 1.5) x = GW - 1.5;
        if (y < 0.5) y = 0.5;
        else if (y > GH - 1.5) y = GH - 1.5;
        const i0 = x | 0;
        const j0 = y | 0;
        const s1 = x - i0;
        const s0 = 1 - s1;
        const t1 = y - j0;
        const t0 = 1 - t1;
        const r0 = j0 * GW;
        const r1 = (j0 + 1) * GW;
        d[idx] = s0 * (t0 * d0[r0 + i0] + t1 * d0[r1 + i0]) + s1 * (t0 * d0[r0 + i0 + 1] + t1 * d0[r1 + i0 + 1]);
      }
    }
    setBnd(b, d);
  }

  function project(velU: Float32Array, velV: Float32Array) {
    const hx = 1 / GW;
    const hy = 1 / GH;
    for (let j = 1; j < GH - 1; j++) {
      const row = j * GW;
      for (let i = 1; i < GW - 1; i++) {
        const idx = row + i;
        div[idx] = -0.5 * ((velU[idx + 1] - velU[idx - 1]) * hx + (velV[idx + GW] - velV[idx - GW]) * hy);
        prs[idx] = 0;
      }
    }
    setBnd(0, div);
    setBnd(0, prs);
    for (let k = 0; k < 10; k++) {
      for (let j = 1; j < GH - 1; j++) {
        const row = j * GW;
        for (let i = 1; i < GW - 1; i++) {
          const idx = row + i;
          prs[idx] = (div[idx] + prs[idx - 1] + prs[idx + 1] + prs[idx - GW] + prs[idx + GW]) * 0.25;
        }
      }
      setBnd(0, prs);
    }
    const ihx = 0.5 * GW;
    const ihy = 0.5 * GH;
    for (let j = 1; j < GH - 1; j++) {
      const row = j * GW;
      for (let i = 1; i < GW - 1; i++) {
        const idx = row + i;
        velU[idx] -= (prs[idx + 1] - prs[idx - 1]) * ihx;
        velV[idx] -= (prs[idx + GW] - prs[idx - GW]) * ihy;
      }
    }
    setBnd(1, velU);
    setBnd(2, velV);
  }

  function addBlob(field: Float32Array, cx: number, cy: number, rad: number, amount: number) {
    const x0 = Math.max(1, Math.floor(cx - rad));
    const x1 = Math.min(GW - 2, Math.ceil(cx + rad));
    const y0 = Math.max(1, Math.floor(cy - rad));
    const y1 = Math.min(GH - 2, Math.ceil(cy + rad));
    const r2 = rad * rad;
    for (let j = y0; j <= y1; j++) {
      const dy = j - cy;
      const row = j * GW;
      for (let i = x0; i <= x1; i++) {
        const dx = i - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 < r2) {
          const f = 1 - d2 / r2;
          field[row + i] += amount * f * f;
        }
      }
    }
  }

  function stepFluid(dt: number) {
    for (let j = 1; j < GH - 1; j++) {
      const row = j * GW;
      for (let i = 1; i < GW - 1; i++) {
        const idx = row + i;
        v[idx] += (-1.95 * temp[idx] - 0.16 * soot[idx] + 0.08 * foam[idx] * (1 - Math.min(1, temp[idx] * 2))) * dt;
      }
    }
    for (let j = 1; j < GH - 1; j++) {
      const row = j * GW;
      for (let i = 1; i < GW - 1; i++) {
        const idx = row + i;
        curl[idx] = 0.5 * (v[idx + 1] - v[idx - 1] - (u[idx + GW] - u[idx - GW]));
      }
    }
    for (let j = 2; j < GH - 2; j++) {
      const row = j * GW;
      for (let i = 2; i < GW - 2; i++) {
        const idx = row + i;
        const dwx = Math.abs(curl[idx + 1]) - Math.abs(curl[idx - 1]);
        const dwy = Math.abs(curl[idx + GW]) - Math.abs(curl[idx - GW]);
        const len = Math.hypot(dwx, dwy) + 1e-5;
        u[idx] += (dwy / len) * curl[idx] * 2.6 * dt;
        v[idx] -= (dwx / len) * curl[idx] * 2.6 * dt;
      }
    }
    project(u, v);
    u0.set(u);
    v0.set(v);
    advect(1, u, u0, u0, v0, dt);
    advect(2, v, v0, u0, v0, dt);
    project(u, v);

    const velDamp = Math.exp(-0.22 * dt);
    for (let i = 0; i < SIZE; i++) {
      u[i] *= velDamp;
      v[i] *= velDamp;
    }

    temp0.set(temp);
    soot0.set(soot);
    foam0.set(foam);
    advect(0, temp, temp0, u, v, dt);
    advect(0, soot, soot0, u, v, dt);
    advect(0, foam, foam0, u, v, dt);

    const tempDecay = Math.exp(-1.55 * dt);
    const sootDecay = Math.exp(-0.62 * dt);
    const foamDecay = Math.exp(-0.48 * dt);

    for (let i = 0; i < SIZE; i++) {
      let T = temp[i];
      let S = soot[i];
      let F = foam[i];
      if (T > 0.12 && T < 0.72) S += (0.72 - T) * 0.36 * dt;
      if (F > 0.03 && T > 0.03) {
        const react = Math.min(T, F) * 7.5 * dt;
        T = Math.max(0, T - react * 2.5);
        F = Math.min(2.6, F + react * 4.2);
        S = Math.max(0, S - react * 1.4);
      }
      T *= tempDecay;
      if (T > 0.01) T = Math.max(0, T - 0.18 * T * T * dt);
      temp[i] = T > 0.002 ? T : 0;
      soot[i] = Math.min(1.8, S * sootDecay);
      foam[i] = Math.min(2.5, F * foamDecay);
    }
  }

  let t = 0;
  let flashoverDone = false;

  function resetAll() {
    t = 0;
    flashoverDone = false;
    u.fill(0);
    v.fill(0);
    temp.fill(0);
    soot.fill(0);
    foam.fill(0);
    sparks.length = 0;
    mistDrops.length = 0;
  }

  return {
    id: 'fire',
    reset() {
      resetAll();
    },
    step(dt: number, ctx: CanvasRenderingContext2D, layout: SceneLayout): ActStepResult {
      ensureOffCanvas();
      t += dt;
      if (t >= TOTAL) {
        return { done: true, hud: { hideIdleDuck: true } };
      }

      const vh = layout.vh;
      const main = layout.mainPane;

      // Wyznacz rzeczywisty obszar zdjęcia i wiersza pierwszego widocznego ogłoszenia na Markecie!
      const photo = layout.topPhoto ?? {
        left: main.left + 32,
        top: main.top + 135,
        width: Math.min(280, main.width * 0.25),
        height: 180,
        right: main.left + 32 + Math.min(280, main.width * 0.25),
        bottom: main.top + 315,
      };
      const row = layout.topRow ?? {
        left: photo.left,
        top: photo.top,
        width: main.width - 64,
        height: photo.height,
        right: main.right - 32,
        bottom: photo.bottom,
      };

      // Lokalna siatka Stable Fluids 16:9 zakotwiczona 1:1 względem karty ogłoszenia (identyczne proporcje jak w fire_extinguisher_demo.html!)
      const U = clamp(row.height / 120, 0.85, 1.85);
      const boxW = 768 * U;
      const boxH = 432 * U;
      const boxLeft = photo.left - 24 * U;
      const boxTop = photo.top - 110 * U;

      const fireBaseY = photo.top + photo.height * 0.74;
      const fireGridX0 = clamp(((photo.left - boxLeft) / boxW) * GW, 4, GW - 32);
      const fireGridX1 = clamp(((photo.right - boxLeft) / boxW) * GW, fireGridX0 + 12, GW - 12);
      const fireGridMidX = (fireGridX0 + fireGridX1) * 0.5;
      const fireGridY = clamp(((fireBaseY - boxTop) / boxH) * GH, 16, GH - 8);

      // 1. Krzywa pożaru: delikatny zapłon -> nagły flashover -> szybkie gaszenie CO2
      let fireStrength = 0;
      let isDelicate = false;

      if (t < 2.6) {
        isDelicate = true;
        fireStrength = lerp(0.06, 0.24, Math.pow(t / 2.6, 1.35));
      } else if (t < 3.0) {
        const ep = easeOut((t - 2.6) / 0.4);
        fireStrength = lerp(0.24, 1.48, ep);
        if (!flashoverDone) {
          flashoverDone = true;
          for (let k = 0; k < 6; k++) {
            const fx = lerp(fireGridX0 + 1.5, fireGridX1 - 1.5, k / 5);
            addBlob(temp, fx, fireGridY, 4.6, 4.8);
            addBlob(v, fx, fireGridY, 4.6, -1.65);
            addBlob(soot, fx, fireGridY - 2.0, 4.2, 1.2);
          }
          for (let s = 0; s < 26; s++) {
            sparks.push({
              x: photo.left + Math.random() * photo.width,
              y: photo.top + photo.height * (0.4 + Math.random() * 0.45),
              vx: (Math.random() - 0.5) * 140 * U,
              vy: (-80 - Math.random() * 140) * U,
              size: (1.8 + Math.random() * 2.6) * U,
              life: 0.9 + Math.random() * 0.5,
            });
          }
        }
      } else if (t < 4.95) {
        fireStrength = 1.42;
      } else if (t < 6.35) {
        fireStrength = lerp(1.42, 0.0, easeInOut((t - 4.95) / 1.4));
      }

      if (fireStrength > 0.02) {
        if (isDelicate) {
          const fx = fireGridMidX + Math.sin(t * 7.5) * 0.7;
          const pulse = 0.72 + 0.35 * Math.sin(t * 13);
          addBlob(temp, fx, fireGridY, 2.2, 1.45 * fireStrength * pulse);
          addBlob(soot, fx, fireGridY - 1.2, 2.0, 0.45 * fireStrength);
          addBlob(v, fx, fireGridY, 2.2, -0.32 * fireStrength * pulse);
          if (Math.random() < 0.14 * fireStrength) {
            sparks.push({
              x: photo.left + photo.width * 0.5 + (Math.random() - 0.5) * 26 * U,
              y: fireBaseY - Math.random() * 14 * U,
              vx: (Math.random() - 0.5) * 20 * U,
              vy: (-24 - Math.random() * 28) * U,
              size: (1.3 + Math.random() * 1.2) * U,
              life: 0.45 + Math.random() * 0.3,
            });
          }
        } else {
          for (let k = 0; k < 6; k++) {
            const fx = lerp(fireGridX0 + 1.2, fireGridX1 - 1.2, k / 5) + Math.sin(t * 16 + k * 2.1) * 1.2;
            const fy = fireGridY + Math.cos(t * 12 + k) * 0.8;
            const pulse = 0.82 + 0.45 * Math.sin(t * 21 + k * 1.7);
            addBlob(temp, fx, fy, 4.1, 2.55 * fireStrength * pulse);
            addBlob(soot, fx, fy - 1.6, 3.6, 0.62 * fireStrength);
            addBlob(v, fx, fy, 3.8, -0.78 * fireStrength * pulse);
            addBlob(u, fx, fy, 3.4, Math.sin(t * 19 + k * 3) * 0.28 * fireStrength);
          }
          if (Math.random() < 0.92 * Math.min(1, fireStrength)) {
            sparks.push({
              x: photo.left + Math.random() * photo.width,
              y: photo.top + photo.height * (0.45 + Math.random() * 0.4),
              vx: (Math.random() - 0.5) * 65 * U,
              vy: (-55 - Math.random() * 95) * U,
              size: (1.6 + Math.random() * 2.4) * U,
              life: 0.78 + Math.random() * 0.55,
            });
          }
        }
      } else if (t >= 6.35 && t < 10.2) {
        const coolFade = clamp(1 - (t - 6.35) / 3.85, 0, 1);
        const wx = fireGridMidX + Math.sin(t * 3.5) * 3.5;
        addBlob(foam, wx, fireGridY, 2.6, 0.22 * coolFade);
        addBlob(v, wx, fireGridY, 2.6, -0.14 * coolFade);
      }

      // 2. Choreografia Agenta Kaczki 1:1 proporcje z fire_extinguisher_demo.html (kaczka 1.38× wys. karty, gaśnica 56% kaczki!)
      const duckSize = clamp(row.height * 1.38, 165, Math.min(245, main.width * 0.28));
      const standX = Math.min(main.right - duckSize * 0.52, photo.right + duckSize * 0.6);
      const standY = row.top + row.height * 0.48;
      const offRightX = main.right + duckSize * 0.85;

      let duckX = offRightX;
      let duckY = standY;
      let drot = 0;
      let extRot = 0;
      let callout = '';
      let alertActive = false;
      let sprite: ShowSpriteKey = 'agent_walk_0';
      let say = 'Kwa! Coś się dymi w Craftingu...';

      const agentWalks: ShowSpriteKey[] = ['agent_walk_0', 'agent_walk_1', 'agent_walk_2', 'agent_walk_3'];

      if (t < 2.6) {
        say = 'Hmm, projekt w Craftingu się grzeje...';
      } else if (t < 3.6) {
        alertActive = true;
        say = 'ALARM TERMICZNY! Biorę gaśnicę!';
      } else if (t < 4.75) {
        alertActive = true;
        const p = easeOut((t - 3.6) / 1.15);
        duckX = lerp(offRightX, standX, p);
        const runP = t * 21;
        duckY = standY - Math.abs(Math.sin(runP)) * 16 * U;
        drot = -9 + Math.sin(runP) * 4.5;
        extRot = -6 + Math.sin(runP) * 5;
        sprite = agentWalks[Math.floor(t * 16) % 4];
        callout = 'KWA!! POŻAR!!';
        say = 'AGENT KACZKA W AKCJI!';
      } else if (t < 6.75) {
        alertActive = true;
        const sp = (t - 4.75) / 2.0;
        const sweep = Math.sin(sp * Math.PI * 4.2);
        duckX = standX + (Math.random() - 0.5) * 6 * U + Math.sin(sp * Math.PI) * 12 * U;
        duckY = standY + (Math.random() - 0.5) * 5 * U;
        drot = 5 + sweep * 2.5;
        extRot = sweep * 14;
        sprite = 'agent_push';
        callout = 'PSSSSSSHH!!';
        say = 'GASZĘ CO2! PSSSSSHH!!';

        const nozzleX = duckX - duckSize * 0.42;
        const nozzleY = duckY + duckSize * 0.1 + sweep * 14 * U;
        const nx = clamp(((nozzleX - boxLeft) / boxW) * GW, 2, GW - 3);
        const ny = clamp(((nozzleY - boxTop) / boxH) * GH, 2, GH - 3);
        const jetAngle = sweep * 0.24;

        addBlob(u, nx, ny, 3.6, -4.85);
        addBlob(v, nx, ny, 3.6, Math.sin(jetAngle) * 1.35);
        addBlob(foam, nx, ny, 3.8, 3.15);

        const hitX = clamp(lerp(fireGridMidX, nx, 0.35), 2, GW - 3);
        const hitY = clamp(ny + sweep * 2.6, 2, GH - 3);
        addBlob(u, hitX, hitY, 4.8, -2.4);
        addBlob(v, hitX, hitY, 4.8, (Math.random() - 0.5) * 1.9);
        addBlob(foam, hitX, hitY, 5.2, 2.35);

        for (let m = 0; m < 6; m++) {
          mistDrops.push({
            x: nozzleX + (Math.random() - 0.5) * 10 * U,
            y: nozzleY + (Math.random() - 0.5) * 10 * U,
            vx: (-520 - Math.random() * 260) * U,
            vy: (sweep * 120 + (Math.random() - 0.5) * 100) * U,
            r: (3.2 + Math.random() * 4.2) * U,
            life: 0.52 + Math.random() * 0.35,
          });
        }
      } else if (t < 9.0) {
        duckX = standX;
        const q = (t - 6.75) % 0.62;
        const talk = q > 0.12 && q < 0.38;
        duckY = standY - (talk ? 6 * U : 0);
        extRot = 24;
        sprite = talk ? 'agent_talk' : 'agent_idle';
        callout = 'KWA! UGASZONE!';
        say = 'Pożar ugaszony. Bezpiecznie!';
      } else {
        const p = easeInOut((t - 9.0) / 1.9);
        duckX = lerp(standX, offRightX, clamp(p, 0, 1));
        const runP = t * 12;
        duckY = standY - Math.abs(Math.sin(runP)) * 12 * U;
        drot = 6 + Math.sin(runP) * 3;
        extRot = 12;
        sprite = agentWalks[Math.floor(t * 10) % 4];
        say = 'Wracam na posterunek...';
      }

      stepFluid(Math.min(0.022, dt));

      // Renderowanie na głównym oknie Marketu (klipowane do mainPane!)
      ctx.save();
      ctx.beginPath();
      ctx.rect(main.left, 0, main.width, vh);
      ctx.clip();

      // 1. Poświata pożaru na karcie ogłoszenia
      if (fireStrength > 0.03) {
        const flicker = 0.85 + 0.15 * Math.sin(t * 27);
        const op = clamp(fireStrength * 0.55 * flicker, 0, 0.72);
        const gGlow = ctx.createRadialGradient(
          photo.left + photo.width * 0.5,
          fireBaseY,
          8,
          photo.left + photo.width * 0.5,
          photo.top + photo.height * 0.45,
          photo.width * 1.05,
        );
        gGlow.addColorStop(0, `rgba(255, 130, 32, ${op})`);
        gGlow.addColorStop(0.5, `rgba(255, 60, 12, ${op * 0.45})`);
        gGlow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gGlow;
        ctx.fillRect(row.left, row.top - 40, row.width, row.height + 60);
      }

      // 2. Agent Kaczka z czerwoną gaśnicą (dokładna proporcja 56% kaczki jak w fire_extinguisher_demo.html!)
      if (duckX < main.right + duckSize * 0.65) {
        const dImg = getShowSprite(sprite);
        if (dImg) {
          ctx.save();
          ctx.translate(duckX, duckY);
          ctx.rotate((drot * Math.PI) / 180);
          ctx.drawImage(dImg, -duckSize / 2, -duckSize / 2, duckSize, duckSize);
          ctx.restore();
        }
        drawExtinguisher(ctx, duckX - duckSize * 0.03, duckY + duckSize * 0.19, (duckSize * 0.56) / 120, extRot);

        if (callout) {
          ctx.font = '700 12px "Space Mono", monospace';
          const tw = ctx.measureText(callout).width + 16;
          const bx = duckX;
          const by = duckY - duckSize * 0.52;
          ctx.fillStyle = '#14131e';
          ctx.strokeStyle = '#ff963f';
          ctx.lineWidth = 1.4;
          ctx.fillRect(bx - tw / 2, by - 11, tw, 22);
          ctx.strokeRect(bx - tw / 2, by - 11, tw, 22);
          ctx.fillStyle = '#ffad5c';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(callout, bx, by);
        }
      }

      // 3. Stable Fluids ogień + sadza + kłęby CO2 rysowane w lokalnym boksie 16:9 nad zdjęciem ogłoszenia!
      if (offCanvas && offCtx && offImg) {
        const pxData = offImg.data;
        for (let i = 0; i < SIZE; i++) {
          const pIdx = i * 4;
          const T = temp[i];
          const S = soot[i];
          const F = foam[i];
          if (T < 0.02 && S < 0.015 && F < 0.015) {
            pxData[pIdx] = 0;
            pxData[pIdx + 1] = 0;
            pxData[pIdx + 2] = 0;
            pxData[pIdx + 3] = 0;
            continue;
          }
          const sootA = Math.min(0.76, S * 0.62);
          let r = 24 * sootA;
          let g = 22 * sootA;
          let b = 28 * sootA;
          let a = sootA;

          if (T > 0.025) {
            const lut = Math.min(255, (T * 215) | 0);
            const fireA = Math.min(0.98, Math.pow(Math.min(1, T * 1.45), 0.78));
            r = BB_R[lut] * fireA + r * (1 - fireA);
            g = BB_G[lut] * fireA + g * (1 - fireA);
            b = BB_B[lut] * fireA + b * (1 - fireA);
            a = Math.max(a, fireA);
          }

          if (F > 0.02) {
            const fA = Math.min(0.92, F * 0.68);
            const fr = 226 + Math.min(28, F * 18);
            const fg = 236 + Math.min(18, F * 14);
            const fb = 248;
            r = fr * fA + r * (1 - fA);
            g = fg * fA + g * (1 - fA);
            b = fb * fA + b * (1 - fA);
            a = Math.min(0.96, a + fA * (1 - a));
          }

          pxData[pIdx] = Math.min(255, r | 0);
          pxData[pIdx + 1] = Math.min(255, g | 0);
          pxData[pIdx + 2] = Math.min(255, b | 0);
          pxData[pIdx + 3] = Math.min(255, (a * 255) | 0);
        }
        offCtx.putImageData(offImg, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(offCanvas, boxLeft, boxTop, boxW, boxH);
      }

      // 4. Iskry żaru + smugi CO2
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        const gx = clamp((((sp.x - boxLeft) / boxW) * GW) | 0, 1, GW - 2);
        const gy = clamp((((sp.y - boxTop) / boxH) * GH) | 0, 1, GH - 2);
        const idx = IX(gx, gy);
        sp.vx += u[idx] * 95 * U * dt;
        sp.vy += (v[idx] * 95 - 12) * U * dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.life -= dt * 1.35;
        if (sp.life <= 0 || foam[idx] > 0.7) {
          sparks.splice(i, 1);
          continue;
        }
        ctx.fillStyle = sp.life > 0.55 ? `rgba(255, 240, 175, ${sp.life})` : `rgba(255, 118, 28, ${sp.life})`;
        ctx.fillRect(sp.x, sp.y, sp.size, sp.size);
      }

      ctx.globalCompositeOperation = 'source-over';
      for (let i = mistDrops.length - 1; i >= 0; i--) {
        const m = mistDrops[i];
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        const drag = Math.exp(-2.5 * dt);
        m.vx *= drag;
        m.vy *= drag;
        m.r += 34 * dt;
        m.life -= 2.8 * dt;
        if (m.life <= 0) {
          mistDrops.splice(i, 1);
          continue;
        }
        ctx.fillStyle = `rgba(232, 242, 255, ${m.life * 0.58})`;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 5. Etykieta termiczna na rogu zdjęcia ogłoszenia
      if (t > 0.8 && t < 10.4) {
        const estTemp = Math.round(24 + Math.min(1.4, fireStrength) * 560 + (fireStrength > 0.08 ? Math.sin(t * 17) * 14 : 0));
        const safe = fireStrength <= 0.04;
        const label = fireStrength > 0.35 ? `◆ POŻAR · ${estTemp}°C` : !safe ? `▲ PRZEGRZANIE · ${estTemp}°C` : `■ UGASZONO · ${estTemp}°C`;
        ctx.font = '700 11px "Space Mono", monospace';
        const tw = ctx.measureText(label).width + 14;
        const bx = photo.left + 8;
        const by = photo.top + 8;
        ctx.fillStyle = 'rgba(20, 19, 30, 0.92)';
        ctx.strokeStyle = safe ? '#53c978' : '#ff5b4d';
        ctx.lineWidth = 1.4;
        ctx.fillRect(bx, by, tw, 20);
        ctx.strokeRect(bx, by, tw, 20);
        ctx.fillStyle = safe ? '#7ff0a4' : '#ff7b6b';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, bx + 7, by + 10);
      }

      ctx.restore();

      return {
        done: false,
        hud: {
          hideIdleDuck: true,
          say,
          statusText: fireStrength > 0.25 ? 'ALERT!' : 'online',
          statusTone: fireStrength > 0.25 ? 'alert' : 'normal',
          boxOverlayText: alertActive ? '▲ AKCJA GAŚNICZA\nW CRAFTINGU!' : undefined,
        },
      };
    },
  };
}
