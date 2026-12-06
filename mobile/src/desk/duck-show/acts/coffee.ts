/** Akt 4: Kaczka wraca z pełnym kubkiem COFFE (1:1 NVIDIA FLIP 100× drobniejszy — 1 500 cząstek!), poślizg w 5× slow-mo, jedno zwarcie na zdjęciu dolnego ogłoszenia + dymek, podlot i ślizg na brzuchu! */
import { getShowSprite, type ShowSpriteKey } from '../sprites';
import { clamp, easeInOut, easeOut, lerp, type ActStepResult, type DuckAct, type SceneLayout } from '../types';

const GRAVITY = 1050.0;
const MUG_SCALE = 0.96;
const MUG_INNER_W = 15.6;
const MUG_TOP_Y = -20.8;
const MUG_BOT_Y = +17.8;
const T_FLIGHT = 1.05;

const FLUID_CELL = 0;
const AIR_CELL = 1;
const SOLID_CELL = 2;

// Siatka MAC obejmująca jednolitą przestrzeń kanoniczną (worldScale = duckStage.height / 120) aż po szerokie monitory 4K!
const GRID_OX = -20;
const GRID_OY = 40;
const GRID_W = 1520;
const GRID_H = 820;
const FLIP_H = 2.5;
const fInvSpacing = 1.0 / FLIP_H;
const fNumX = Math.floor(GRID_W / FLIP_H) + 2;
const fNumY = Math.floor(GRID_H / FLIP_H) + 2;
const fNumCells = fNumX * fNumY;

const particleRadius = 0.54;
const pInvSpacing = 1.0 / (2.2 * particleRadius);
const pNumX = Math.floor(GRID_W * pInvSpacing) + 2;
const pNumY = Math.floor(GRID_H * pInvSpacing) + 2;
const pNumCells = pNumX * pNumY;

const FLIP_COLS = 30;
const FLIP_ROWS = 50;
const maxParticles = FLIP_COLS * FLIP_ROWS;

// Stable Fluids dymek ze zwarcia (84×48)
const SW = 84;
const SH = 48;
const SSIZE = SW * SH;
const SIX = (x: number, y: number) => x + y * SW;

type ShortSpark = { x: number; y: number; px: number; py: number; vx: number; vy: number; life: number; blue: boolean };

function drawCoffeeMugBack(ctx: CanvasRenderingContext2D, mug: { x: number; y: number; rot: number; visible: boolean }) {
  if (!mug.visible) return;
  ctx.save();
  ctx.translate(mug.x, mug.y);
  ctx.rotate(mug.rot);
  ctx.scale(MUG_SCALE, MUG_SCALE);
  ctx.fillStyle = '#241a15';
  ctx.strokeStyle = '#d9cfc1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-20, -23, 40, 46, 4);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawCoffeeMugFront(ctx: CanvasRenderingContext2D, mug: { x: number; y: number; rot: number; visible: boolean }) {
  if (!mug.visible) return;
  ctx.save();
  ctx.translate(mug.x, mug.y);
  ctx.rotate(mug.rot);
  ctx.scale(MUG_SCALE, MUG_SCALE);

  // Ucho kubka
  ctx.strokeStyle = '#d9cfc1';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(20, 2, 13, -Math.PI * 0.48, Math.PI * 0.48);
  ctx.stroke();
  ctx.strokeStyle = '#473c35';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Przedni korpus ceramiczny (odsłania górny otwarty rant!)
  const grad = ctx.createLinearGradient(-22, 0, 22, 0);
  grad.addColorStop(0, '#c2b5a4');
  grad.addColorStop(0.35, '#f5efe6');
  grad.addColorStop(0.85, '#ddd2c4');
  grad.addColorStop(1, '#9e9180');
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#3a312c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-21, -17, 42, 41, 4);
  ctx.fill();
  ctx.stroke();

  // Pasek i napis "COFFE"
  ctx.fillStyle = '#361a0c';
  ctx.fillRect(-19, -5, 38, 17);
  ctx.fillStyle = '#ffdfb8';
  ctx.font = 'bold 10.5px "Space Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('COFFE', 0, 4);

  // Przednia jasna krawędź otwartego wylotu
  ctx.strokeStyle = '#efe7dc';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-20, -16.5);
  ctx.lineTo(20, -16.5);
  ctx.stroke();

  ctx.restore();
}

export function createCoffeeAct(): DuckAct {
  // Tablice 1:1 NVIDIA FLIP
  const fU = new Float32Array(fNumCells);
  const fV = new Float32Array(fNumCells);
  const fDU = new Float32Array(fNumCells);
  const fDV = new Float32Array(fNumCells);
  const fPrevU = new Float32Array(fNumCells);
  const fPrevV = new Float32Array(fNumCells);
  const fS = new Float32Array(fNumCells);
  const fStaticS = new Float32Array(fNumCells);
  const fCellType = new Int32Array(fNumCells);
  const particleDensity = new Float32Array(fNumCells);
  const activeFluid = new Int32Array(fNumCells);

  const numCellParticles = new Int32Array(pNumCells);
  const firstCellParticle = new Int32Array(pNumCells + 1);
  const particlePos = new Float32Array(2 * maxParticles);
  const particleVel = new Float32Array(2 * maxParticles);
  const cellParticleIds = new Int32Array(maxParticles);
  const inMug = new Uint8Array(maxParticles);
  const alive = new Uint8Array(maxParticles);

  const WET_BINS = 160;
  const wetStrip = new Float32Array(WET_BINS);

  // Dymek zwarcia Stable Fluids
  const su = new Float32Array(SSIZE);
  const su0 = new Float32Array(SSIZE);
  const sv = new Float32Array(SSIZE);
  const sv0 = new Float32Array(SSIZE);
  const sden = new Float32Array(SSIZE);
  const sden0 = new Float32Array(SSIZE);
  const scurl = new Float32Array(SSIZE);
  const sdiv = new Float32Array(SSIZE);
  const sprs = new Float32Array(SSIZE);
  const shortSparks: ShortSpark[] = [];

  let smOff: HTMLCanvasElement | null = null;
  let smOffCtx: CanvasRenderingContext2D | null = null;
  let smImg: ImageData | null = null;

  function ensureSmokeCanvas() {
    if (smOff || typeof document === 'undefined') return;
    smOff = document.createElement('canvas');
    smOff.width = SW;
    smOff.height = SH;
    smOffCtx = smOff.getContext('2d');
    if (smOffCtx) smImg = smOffCtx.createImageData(SW, SH);
  }

  // Dynamiczna geometria w JEDNOLITEJ przestrzeni kanonicznej (worldScale = duckStage.height / 120 -> 1:1 z coffee_spill_demo.html!)
  let worldScale = 1.0;
  let worldW = 1024;
  let worldH = 576;
  let STAGE_X = 854;
  let STAGE_Y = 430;
  let STAGE_W = 170;
  let STAGE_H = 120;
  let BOX_LEFT = 854;
  let FLOOR_Y = 540;
  let WIDGET_FLOOR_Y = 543;
  let LEFT_WALL = 18;
  let RIGHT_WALL = 824;
  let PHOTO_X0 = 17;
  let PHOTO_X1 = 164;
  let PHOTO_Y0 = 426;
  let SHORT_Y = 508;
  let SM_X = 0;
  let SM_Y = 325;
  const SM_W = 260;
  const SM_H = 225;

  let numParticles = 0;
  let numActiveFluid = 0;
  let particleRestDensity = 0.0;
  let builtStaticPhase = -1;

  let shortFlash = 0;
  let shortArcX = 92;
  let shortTriggered = false;

  let phase = 0;
  let pt = 0;
  let flightElapsed = 0;
  let mugFilled = false;

  const mug = {
    x: 1050,
    y: 495,
    vx: 0,
    vy: 0,
    rot: 0,
    vrot: 0,
    visible: false,
    picked: false,
    colliderActive: false,
  };

  const duckPhys = {
    active: false,
    x: 940,
    y: 500,
    vx: 0,
    vy: 0,
    rot: 0,
    sx: 1,
    sy: 1,
    dirt: 0,
    landed: false,
    squashT: 0,
  };

  function captureGeometry(layout: SceneLayout) {
    // Jednolite skalowanie (zero rozciągania na dowolnych proporcjach okna!): 120 jednostek = czysta wysokość sceny w DuckWindow!
    worldScale = clamp(layout.duckStage.height / 120, 0.8, 3.0);
    const inv = 1 / worldScale;
    worldW = layout.vw * inv;
    worldH = layout.vh * inv;

    BOX_LEFT = layout.duckBox.left * inv;

    STAGE_X = layout.duckStage.left * inv;
    STAGE_Y = layout.duckStage.top * inv;
    STAGE_W = layout.duckStage.width * inv;
    STAGE_H = layout.duckStage.height * inv;
    WIDGET_FLOOR_Y = clamp(STAGE_Y + STAGE_H * 0.94, GRID_OY + 120, GRID_OY + GRID_H - 16);

    const bRow = layout.bottomRow;
    const bPhoto = layout.bottomPhoto;
    LEFT_WALL = clamp((bRow ? bRow.left : layout.mainPane.left + 20) * inv, 6, 200);
    RIGHT_WALL = clamp((bRow ? bRow.right : layout.mainPane.right - 20) * inv, LEFT_WALL + 220, BOX_LEFT - 10);
    FLOOR_Y = clamp((bRow ? bRow.bottom - 4 : layout.vh - 36) * inv, GRID_OY + 160, GRID_OY + GRID_H - 16);

    if (bPhoto) {
      PHOTO_X0 = clamp(bPhoto.left * inv, LEFT_WALL, RIGHT_WALL - 40);
      PHOTO_X1 = clamp(bPhoto.right * inv, PHOTO_X0 + 36, RIGHT_WALL);
      PHOTO_Y0 = clamp(bPhoto.top * inv, GRID_OY + 40, FLOOR_Y - 30);
      SHORT_Y = clamp((bPhoto.top + bPhoto.height * 0.68) * inv, PHOTO_Y0 + 14, FLOOR_Y - 10);
    } else {
      PHOTO_X0 = LEFT_WALL;
      PHOTO_X1 = LEFT_WALL + 145;
      PHOTO_Y0 = FLOOR_Y - 100;
      SHORT_Y = FLOOR_Y - 26;
    }

    SM_X = clamp((PHOTO_X0 + PHOTO_X1) * 0.5 - SM_W * 0.5, 0, Math.max(0, worldW - SM_W));
    SM_Y = clamp(SHORT_Y - SM_H + 38, GRID_OY, Math.max(GRID_OY, worldH - SM_H));
  }

  function resetShortCircuit() {
    su.fill(0);
    sv.fill(0);
    sden.fill(0);
    shortSparks.length = 0;
    shortFlash = 0;
    shortTriggered = false;
  }

  function sSetBnd(b: number, x: Float32Array) {
    for (let i = 1; i < SW - 1; i++) {
      x[SIX(i, 0)] = b === 2 ? -x[SIX(i, 1)] : x[SIX(i, 1)];
      x[SIX(i, SH - 1)] = b === 2 ? -x[SIX(i, SH - 2)] : x[SIX(i, SH - 2)];
    }
    for (let j = 1; j < SH - 1; j++) {
      x[SIX(0, j)] = b === 1 ? -x[SIX(1, j)] : x[SIX(1, j)];
      x[SIX(SW - 1, j)] = b === 1 ? -x[SIX(SW - 2, j)] : x[SIX(SW - 2, j)];
    }
  }

  function sAdvect(b: number, d: Float32Array, d0: Float32Array, vu: Float32Array, vv: Float32Array, dt: number) {
    const dtX = dt * (SW - 2);
    const dtY = dt * (SH - 2);
    for (let j = 1; j < SH - 1; j++) {
      const row = j * SW;
      for (let i = 1; i < SW - 1; i++) {
        const idx = row + i;
        let x = i - dtX * vu[idx];
        let y = j - dtY * vv[idx];
        if (x < 0.5) x = 0.5;
        else if (x > SW - 1.5) x = SW - 1.5;
        if (y < 0.5) y = 0.5;
        else if (y > SH - 1.5) y = SH - 1.5;
        const i0 = x | 0;
        const j0 = y | 0;
        const s1 = x - i0;
        const s0 = 1 - s1;
        const t1 = y - j0;
        const t0 = 1 - t1;
        const r0 = j0 * SW;
        const r1 = (j0 + 1) * SW;
        d[idx] = s0 * (t0 * d0[r0 + i0] + t1 * d0[r1 + i0]) + s1 * (t0 * d0[r0 + i0 + 1] + t1 * d0[r1 + i0 + 1]);
      }
    }
    sSetBnd(b, d);
  }

  function sProject(vu: Float32Array, vv: Float32Array) {
    const hx = 1 / SW;
    const hy = 1 / SH;
    for (let j = 1; j < SH - 1; j++) {
      const row = j * SW;
      for (let i = 1; i < SW - 1; i++) {
        const idx = row + i;
        sdiv[idx] = -0.5 * ((vu[idx + 1] - vu[idx - 1]) * hx + (vv[idx + SW] - vv[idx - SW]) * hy);
        sprs[idx] = 0;
      }
    }
    sSetBnd(0, sdiv);
    sSetBnd(0, sprs);
    for (let k = 0; k < 8; k++) {
      for (let j = 1; j < SH - 1; j++) {
        const row = j * SW;
        for (let i = 1; i < SW - 1; i++) {
          const idx = row + i;
          sprs[idx] = (sdiv[idx] + sprs[idx - 1] + sprs[idx + 1] + sprs[idx - SW] + sprs[idx + SW]) * 0.25;
        }
      }
      sSetBnd(0, sprs);
    }
    const ihx = 0.5 * SW;
    const ihy = 0.5 * SH;
    for (let j = 1; j < SH - 1; j++) {
      const row = j * SW;
      for (let i = 1; i < SW - 1; i++) {
        const idx = row + i;
        vu[idx] -= (sprs[idx + 1] - sprs[idx - 1]) * ihx;
        vv[idx] -= (sprs[idx + SW] - sprs[idx - SW]) * ihy;
      }
    }
    sSetBnd(1, vu);
    sSetBnd(2, vv);
  }

  function injectShortSmoke(px: number, py: number, amount: number, upVel: number) {
    const gx = ((px - SM_X) / SM_W) * SW;
    const gy = ((py - SM_Y) / SM_H) * SH;
    const rad = 2.6;
    const x0 = Math.max(1, Math.floor(gx - rad));
    const x1 = Math.min(SW - 2, Math.ceil(gx + rad));
    const y0 = Math.max(1, Math.floor(gy - rad));
    const y1 = Math.min(SH - 2, Math.ceil(gy + rad));
    const r2 = rad * rad;
    for (let j = y0; j <= y1; j++) {
      const dy = j - gy;
      const row = j * SW;
      for (let i = x0; i <= x1; i++) {
        const dx = i - gx;
        const d2 = dx * dx + dy * dy;
        if (d2 < r2) {
          const w = (1 - d2 / r2) * (1 - d2 / r2);
          sden[row + i] = Math.min(1.4, sden[row + i] + amount * w);
          sv[row + i] += upVel * w;
          su[row + i] += (Math.random() - 0.5) * 0.45 * w;
        }
      }
    }
  }

  function triggerShortCircuitZap(xPos: number, power = 1.0) {
    const clampedX = clamp(xPos, PHOTO_X0 + 16, PHOTO_X1 - 16);
    shortFlash = Math.min(1.0, shortFlash + 0.95 * power);
    shortArcX = clampedX;
    injectShortSmoke(clampedX, SHORT_Y, 0.72 * power, -1.25 * power);
    const cnt = Math.round(9 * power);
    for (let i = 0; i < cnt; i++) {
      const ang = -Math.PI * (0.15 + Math.random() * 0.7);
      const spd = 90 + Math.random() * 195 * power;
      shortSparks.push({
        x: clampedX + (Math.random() - 0.5) * 16,
        y: SHORT_Y + (Math.random() - 0.5) * 10,
        px: clampedX,
        py: SHORT_Y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 20,
        life: 0.18 + Math.random() * 0.28,
        blue: Math.random() < 0.65,
      });
    }
  }

  function stepShortCircuit(dt: number) {
    let wetCount = 0;
    let avgX = 0;
    for (let i = 0; i < numParticles; i++) {
      if (!alive[i] || inMug[i]) continue;
      const x = particlePos[2 * i];
      const y = particlePos[2 * i + 1];
      if (x >= PHOTO_X0 && x <= PHOTO_X1 && y >= PHOTO_Y0 + 25 && y <= FLOOR_Y + 2) {
        wetCount++;
        avgX += x;
      }
    }
    if (wetCount >= 10) {
      const cx = clamp(avgX / wetCount, PHOTO_X0 + 16, PHOTO_X1 - 16);
      if (!shortTriggered) {
        shortTriggered = true;
        triggerShortCircuitZap(cx, 1.15);
      } else if (Math.random() < 0.52) {
        const sx = clamp(cx + (Math.random() - 0.5) * 28, PHOTO_X0 + 12, PHOTO_X1 - 12);
        injectShortSmoke(sx, SHORT_Y, 0.28, -0.82);
      }
    }

    shortFlash = Math.max(0, shortFlash - dt * 5.2);
    for (let i = shortSparks.length - 1; i >= 0; i--) {
      const sp = shortSparks[i];
      sp.px = sp.x;
      sp.py = sp.y;
      sp.vy += 680 * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.life -= dt;
      if (sp.life <= 0 || sp.y > FLOOR_Y + 6) shortSparks.splice(i, 1);
    }

    const fdt = Math.min(0.022, dt);
    for (let j = 1; j < SH - 1; j++) {
      const row = j * SW;
      for (let i = 1; i < SW - 1; i++) sv[row + i] -= 1.65 * sden[row + i] * fdt;
    }
    for (let j = 1; j < SH - 1; j++) {
      const row = j * SW;
      for (let i = 1; i < SW - 1; i++) {
        const idx = row + i;
        scurl[idx] = 0.5 * (sv[idx + 1] - sv[idx - 1] - (su[idx + SW] - su[idx - SW]));
      }
    }
    for (let j = 2; j < SH - 2; j++) {
      const row = j * SW;
      for (let i = 2; i < SW - 2; i++) {
        const idx = row + i;
        const dwx = Math.abs(scurl[idx + 1]) - Math.abs(scurl[idx - 1]);
        const dwy = Math.abs(scurl[idx + SW]) - Math.abs(scurl[idx - SW]);
        const len = Math.hypot(dwx, dwy) + 1e-5;
        su[idx] += (dwy / len) * scurl[idx] * 3.4 * fdt;
        sv[idx] -= (dwx / len) * scurl[idx] * 3.4 * fdt;
      }
    }
    sProject(su, sv);
    su0.set(su);
    sv0.set(sv);
    sAdvect(1, su, su0, su0, sv0, fdt);
    sAdvect(2, sv, sv0, su0, sv0, fdt);
    sProject(su, sv);
    const vd = Math.exp(-0.45 * fdt);
    for (let i = 0; i < SSIZE; i++) {
      su[i] *= vd;
      sv[i] *= vd;
    }
    sden0.set(sden);
    sAdvect(0, sden, sden0, su, sv, fdt);
    const dec = Math.exp(-1.55 * fdt);
    for (let i = 0; i < SSIZE; i++) {
      const val = sden[i] * dec;
      sden[i] = val > 0.004 ? val : 0;
    }
  }

  function initStaticFlipGrid(curPhase: number) {
    if (builtStaticPhase === curPhase) return;
    builtStaticPhase = curPhase;
    const n = fNumY;
    fStaticS.fill(1.0);
    for (let i = 0; i < fNumX; i++) {
      const wx = GRID_OX + (i + 0.5) * FLIP_H;
      for (let j = 0; j < fNumY; j++) {
        const wy = GRID_OY + (j + 0.5) * FLIP_H;
        let solid = i === 0 || i === fNumX - 1 || j === 0 || j === fNumY - 1;
        if (curPhase < 4 && wx < LEFT_WALL) solid = true;
        if (wx < BOX_LEFT && wy >= FLOOR_Y) solid = true;
        if (wx >= BOX_LEFT && wy >= WIDGET_FLOOR_Y) solid = true;
        if (curPhase === 1 && wx >= BOX_LEFT - 2 && wx <= BOX_LEFT + 4 && wy > STAGE_Y) solid = true;
        if (solid) fStaticS[i * n + j] = 0.0;
      }
    }
  }

  function fillMugWithCoffee() {
    numParticles = 0;
    particleRestDensity = 0.0;
    builtStaticPhase = -1;
    initStaticFlipGrid(1);
    wetStrip.fill(0);
    resetShortCircuit();
    const c = Math.cos(mug.rot);
    const s = Math.sin(mug.rot);
    const xPad = particleRadius + 0.25;
    const yBotPad = particleRadius + 0.25;
    const yTopPad = 0.15;
    const xSpan = (MUG_INNER_W - xPad) * 2;
    const ySpan = MUG_BOT_Y - yBotPad - (MUG_TOP_Y + yTopPad);
    for (let r = 0; r < FLIP_ROWS; r++) {
      for (let k = 0; k < FLIP_COLS; k++) {
        const stagger = r % 2 === 0 ? -0.1 : 0.1;
        const lx = -(MUG_INNER_W - xPad) + (k / (FLIP_COLS - 1)) * xSpan + stagger;
        const ly = MUG_BOT_Y - yBotPad - (r / (FLIP_ROWS - 1)) * ySpan;
        const id = numParticles++;
        particlePos[2 * id] = mug.x + lx * c - ly * s;
        particlePos[2 * id + 1] = mug.y + lx * s + ly * c;
        particleVel[2 * id] = mug.vx;
        particleVel[2 * id + 1] = mug.vy;
        inMug[id] = 1;
        alive[id] = 1;
      }
    }
  }

  function stampMugOnFlipGrid() {
    fS.set(fStaticS);
    if (!mug.colliderActive || !mug.visible) return;
    const c = Math.cos(mug.rot);
    const s = Math.sin(mug.rot);
    const n = fNumY;
    const rad = 32;
    const i0 = Math.max(1, Math.floor((mug.x - rad - GRID_OX) * fInvSpacing));
    const i1 = Math.min(fNumX - 2, Math.ceil((mug.x + rad - GRID_OX) * fInvSpacing));
    const j0 = Math.max(1, Math.floor((mug.y - rad - GRID_OY) * fInvSpacing));
    const j1 = Math.min(fNumY - 2, Math.ceil((mug.y + rad - GRID_OY) * fInvSpacing));
    const wallThick = 4.2;
    for (let i = i0; i <= i1; i++) {
      const wx = GRID_OX + (i + 0.5) * FLIP_H;
      for (let j = j0; j <= j1; j++) {
        const wy = GRID_OY + (j + 0.5) * FLIP_H;
        const rx = wx - mug.x;
        const ry = wy - mug.y;
        const lx = rx * c + ry * s;
        const ly = -rx * s + ry * c;
        const inLeft = lx >= -MUG_INNER_W - wallThick && lx <= -MUG_INNER_W && ly >= MUG_TOP_Y && ly <= MUG_BOT_Y + wallThick;
        const inRight = lx >= MUG_INNER_W && lx <= MUG_INNER_W + wallThick && ly >= MUG_TOP_Y && ly <= MUG_BOT_Y + wallThick;
        const inBottom = lx >= -MUG_INNER_W - wallThick && lx <= MUG_INNER_W + wallThick && ly >= MUG_BOT_Y && ly <= MUG_BOT_Y + wallThick;
        if (inLeft || inRight || inBottom) {
          const idx = i * n + j;
          fS[idx] = 0.0;
          const wvx = mug.vx - mug.vrot * ry;
          const wvy = mug.vy + mug.vrot * rx;
          fU[idx] = wvx;
          fU[(i + 1) * n + j] = wvx;
          fV[idx] = wvy;
          fV[idx + 1] = wvy;
        }
      }
    }
  }

  function stepFLIP(dt: number, simScale: number) {
    const sdt = Math.min(0.018, dt) * simScale;
    if (sdt <= 0.00001 || numParticles === 0) return;
    initStaticFlipGrid(phase);

    // 1. integrateParticles
    for (let i = 0; i < numParticles; i++) {
      if (!alive[i]) continue;
      particleVel[2 * i + 1] += sdt * GRAVITY;
      particlePos[2 * i] += particleVel[2 * i] * sdt;
      particlePos[2 * i + 1] += particleVel[2 * i + 1] * sdt;
    }

    // 2. pushParticlesApart (2 iters)
    numCellParticles.fill(0);
    for (let i = 0; i < numParticles; i++) {
      if (!alive[i]) continue;
      const xi = clamp(Math.floor((particlePos[2 * i] - GRID_OX) * pInvSpacing), 0, pNumX - 1);
      const yi = clamp(Math.floor((particlePos[2 * i + 1] - GRID_OY) * pInvSpacing), 0, pNumY - 1);
      numCellParticles[xi * pNumY + yi]++;
    }
    let first = 0;
    for (let i = 0; i < pNumCells; i++) {
      first += numCellParticles[i];
      firstCellParticle[i] = first;
    }
    firstCellParticle[pNumCells] = first;
    for (let i = 0; i < numParticles; i++) {
      if (!alive[i]) continue;
      const xi = clamp(Math.floor((particlePos[2 * i] - GRID_OX) * pInvSpacing), 0, pNumX - 1);
      const yi = clamp(Math.floor((particlePos[2 * i + 1] - GRID_OY) * pInvSpacing), 0, pNumY - 1);
      const cellNr = xi * pNumY + yi;
      firstCellParticle[cellNr]--;
      cellParticleIds[firstCellParticle[cellNr]] = i;
    }
    const minDist = 2.0 * particleRadius;
    const minDist2 = minDist * minDist;
    for (let iter = 0; iter < 2; iter++) {
      for (let i = 0; i < numParticles; i++) {
        if (!alive[i]) continue;
        const px = particlePos[2 * i];
        const py = particlePos[2 * i + 1];
        const pxi = Math.floor((px - GRID_OX) * pInvSpacing);
        const pyi = Math.floor((py - GRID_OY) * pInvSpacing);
        const x0 = Math.max(pxi - 1, 0);
        const y0 = Math.max(pyi - 1, 0);
        const x1 = Math.min(pxi + 1, pNumX - 1);
        const y1 = Math.min(pyi + 1, pNumY - 1);
        for (let xi = x0; xi <= x1; xi++) {
          for (let yi = y0; yi <= y1; yi++) {
            const cellNr = xi * pNumY + yi;
            const f0 = firstCellParticle[cellNr];
            const f1 = firstCellParticle[cellNr + 1];
            for (let j = f0; j < f1; j++) {
              const id = cellParticleIds[j];
              if (id === i) continue;
              let dx = particlePos[2 * id] - px;
              let dy = particlePos[2 * id + 1] - py;
              const d2 = dx * dx + dy * dy;
              if (d2 > minDist2 || d2 === 0.0) continue;
              const d = Math.sqrt(d2);
              const sc = (0.5 * (minDist - d)) / d;
              dx *= sc;
              dy *= sc;
              particlePos[2 * i] -= dx;
              particlePos[2 * i + 1] -= dy;
              particlePos[2 * id] += dx;
              particlePos[2 * id + 1] += dy;
            }
          }
        }
      }
    }

    // 3. handleParticleCollisions
    const c = Math.cos(mug.rot);
    const s = Math.sin(mug.rot);
    const r = particleRadius;
    for (let i = 0; i < numParticles; i++) {
      if (!alive[i]) continue;
      let x = particlePos[2 * i];
      let y = particlePos[2 * i + 1];
      if (mug.colliderActive && mug.visible && inMug[i]) {
        const rx = x - mug.x;
        const ry = y - mug.y;
        let lx = rx * c + ry * s;
        let ly = -rx * s + ry * c;
        if (ly < MUG_TOP_Y - 1.3) {
          inMug[i] = 0;
        } else {
          const wallVx = mug.vx - mug.vrot * ry;
          const wallVy = mug.vy + mug.vrot * rx;
          let hit = false;
          if (lx < -MUG_INNER_W + r) {
            lx = -MUG_INNER_W + r;
            hit = true;
          } else if (lx > MUG_INNER_W - r) {
            lx = MUG_INNER_W - r;
            hit = true;
          }
          if (ly > MUG_BOT_Y - r) {
            ly = MUG_BOT_Y - r;
            hit = true;
          }
          if (hit) {
            x = mug.x + lx * c - ly * s;
            y = mug.y + lx * s + ly * c;
            particleVel[2 * i] = wallVx + (particleVel[2 * i] - wallVx) * 0.4;
            particleVel[2 * i + 1] = wallVy + (particleVel[2 * i + 1] - wallVy) * 0.4;
          }
        }
      }
      if (!inMug[i]) {
        if (x >= BOX_LEFT && y > WIDGET_FLOOR_Y - r) {
          y = WIDGET_FLOOR_Y - r;
          if (particleVel[2 * i + 1] > 0) particleVel[2 * i + 1] = 0;
        } else if (x < BOX_LEFT && y > FLOOR_Y - r) {
          y = FLOOR_Y - r;
          if (particleVel[2 * i + 1] > 0) particleVel[2 * i + 1] = 0;
          if (x >= LEFT_WALL && x <= RIGHT_WALL) {
            const bin = clamp(Math.floor(((x - LEFT_WALL) / (RIGHT_WALL - LEFT_WALL)) * WET_BINS), 0, WET_BINS - 1);
            wetStrip[bin] = Math.min(1, wetStrip[bin] + 0.018);
          }
        }
        if (phase === 1 && x < BOX_LEFT + 4 + r) {
          x = BOX_LEFT + 4 + r;
          if (particleVel[2 * i] < 0) particleVel[2 * i] = 0;
        }
        if (phase < 4 && x < LEFT_WALL + r) {
          x = LEFT_WALL + r;
          if (particleVel[2 * i] < 0) particleVel[2 * i] = 0;
        }
        if (y < GRID_OY + FLIP_H) {
          y = GRID_OY + FLIP_H;
          particleVel[2 * i + 1] = 0;
        }
        if (x < -30 || y > worldH + 24) {
          alive[i] = 0;
          continue;
        }
      }
      particlePos[2 * i] = x;
      particlePos[2 * i + 1] = y;
    }

    // 4. transferVelocities (toGrid)
    const n = fNumY;
    const h1 = fInvSpacing;
    const h2 = 0.5 * FLIP_H;
    fDU.fill(0.0);
    fDV.fill(0.0);
    fU.fill(0.0);
    fV.fill(0.0);
    stampMugOnFlipGrid();
    for (let i = 0; i < fNumCells; i++) fCellType[i] = fS[i] === 0.0 ? SOLID_CELL : AIR_CELL;
    numActiveFluid = 0;
    for (let i = 0; i < numParticles; i++) {
      if (!alive[i]) continue;
      const xi = clamp(Math.floor((particlePos[2 * i] - GRID_OX) * h1), 1, fNumX - 2);
      const yi = clamp(Math.floor((particlePos[2 * i + 1] - GRID_OY) * h1), 1, fNumY - 2);
      const cellNr = xi * n + yi;
      if (fCellType[cellNr] === AIR_CELL) {
        fCellType[cellNr] = FLUID_CELL;
        activeFluid[numActiveFluid++] = cellNr;
      }
    }
    for (let comp = 0; comp < 2; comp++) {
      const dxOff = comp === 0 ? 0.0 : h2;
      const dyOff = comp === 0 ? h2 : 0.0;
      const f = comp === 0 ? fU : fV;
      const d = comp === 0 ? fDU : fDV;
      for (let i = 0; i < numParticles; i++) {
        if (!alive[i]) continue;
        const x = clamp(particlePos[2 * i] - GRID_OX, FLIP_H, (fNumX - 1) * FLIP_H);
        const y = clamp(particlePos[2 * i + 1] - GRID_OY, FLIP_H, (fNumY - 1) * FLIP_H);
        const x0 = Math.min(Math.floor((x - dxOff) * h1), fNumX - 2);
        const tx = (x - dxOff - x0 * FLIP_H) * h1;
        const x1 = Math.min(x0 + 1, fNumX - 2);
        const y0 = Math.min(Math.floor((y - dyOff) * h1), fNumY - 2);
        const ty = (y - dyOff - y0 * FLIP_H) * h1;
        const y1 = Math.min(y0 + 1, fNumY - 2);
        const sx = 1.0 - tx;
        const sy = 1.0 - ty;
        const d0 = sx * sy;
        const d1 = tx * sy;
        const d2 = tx * ty;
        const d3 = sx * ty;
        const nr0 = x0 * n + y0;
        const nr1 = x1 * n + y0;
        const nr2 = x1 * n + y1;
        const nr3 = x0 * n + y1;
        const pv = particleVel[2 * i + comp];
        f[nr0] += pv * d0;
        d[nr0] += d0;
        f[nr1] += pv * d1;
        d[nr1] += d1;
        f[nr2] += pv * d2;
        d[nr2] += d2;
        f[nr3] += pv * d3;
        d[nr3] += d3;
      }
      for (let i = 0; i < fNumCells; i++) if (d[i] > 0.0) f[i] /= d[i];
    }
    for (let i = 0; i < fNumX; i++) {
      for (let j = 0; j < fNumY; j++) {
        const idx = i * n + j;
        const solid = fStaticS[idx] === 0.0;
        if (solid || (i > 0 && fStaticS[(i - 1) * n + j] === 0.0)) fU[idx] = 0.0;
        if (solid || (j > 0 && fStaticS[idx - 1] === 0.0)) fV[idx] = 0.0;
      }
    }
    stampMugOnFlipGrid();

    // 5. updateParticleDensity
    particleDensity.fill(0.0);
    for (let i = 0; i < numParticles; i++) {
      if (!alive[i]) continue;
      const x = clamp(particlePos[2 * i] - GRID_OX, FLIP_H, (fNumX - 1) * FLIP_H);
      const y = clamp(particlePos[2 * i + 1] - GRID_OY, FLIP_H, (fNumY - 1) * FLIP_H);
      const x0 = Math.floor((x - h2) * h1);
      const tx = (x - h2 - x0 * FLIP_H) * h1;
      const x1 = Math.min(x0 + 1, fNumX - 2);
      const y0 = Math.floor((y - h2) * h1);
      const ty = (y - h2 - y0 * FLIP_H) * h1;
      const y1 = Math.min(y0 + 1, fNumY - 2);
      const sx = 1.0 - tx;
      const sy = 1.0 - ty;
      if (x0 < fNumX && y0 < fNumY) particleDensity[x0 * n + y0] += sx * sy;
      if (x1 < fNumX && y0 < fNumY) particleDensity[x1 * n + y0] += tx * sy;
      if (x1 < fNumX && y1 < fNumY) particleDensity[x1 * n + y1] += tx * ty;
      if (x0 < fNumX && y1 < fNumY) particleDensity[x0 * n + y1] += sx * ty;
    }
    if (particleRestDensity === 0.0 && numActiveFluid > 0) {
      let sum = 0.0;
      for (let k = 0; k < numActiveFluid; k++) sum += particleDensity[activeFluid[k]];
      particleRestDensity = sum / numActiveFluid;
    }

    // 6. solveIncompressibility (40 Gauss-Seidel iters, overRelaxation=1.9, compensateDrift=true)
    fPrevU.set(fU);
    fPrevV.set(fV);
    for (let iter = 0; iter < 40; iter++) {
      for (let k = 0; k < numActiveFluid; k++) {
        const center = activeFluid[k];
        const left = center - n;
        const right = center + n;
        const bottom = center - 1;
        const top = center + 1;
        const sx0 = fS[left];
        const sx1 = fS[right];
        const sy0 = fS[bottom];
        const sy1 = fS[top];
        const sSum = sx0 + sx1 + sy0 + sy1;
        if (sSum === 0.0) continue;
        let div = fU[right] - fU[center] + fV[top] - fV[center];
        if (particleRestDensity > 0.0) {
          const compression = particleDensity[center] - particleRestDensity;
          if (compression > 0.0) div -= compression;
        }
        const pVal = (-div / sSum) * 1.9;
        fU[center] -= sx0 * pVal;
        fU[right] += sx1 * pVal;
        fV[center] -= sy0 * pVal;
        fV[top] += sy1 * pVal;
      }
    }

    // 7. transferVelocities (fromGrid, flipRatio = 0.9)
    for (let comp = 0; comp < 2; comp++) {
      const dxOff = comp === 0 ? 0.0 : h2;
      const dyOff = comp === 0 ? h2 : 0.0;
      const f = comp === 0 ? fU : fV;
      const prevF = comp === 0 ? fPrevU : fPrevV;
      const offset = comp === 0 ? n : 1;
      for (let i = 0; i < numParticles; i++) {
        if (!alive[i]) continue;
        const x = clamp(particlePos[2 * i] - GRID_OX, FLIP_H, (fNumX - 1) * FLIP_H);
        const y = clamp(particlePos[2 * i + 1] - GRID_OY, FLIP_H, (fNumY - 1) * FLIP_H);
        const x0 = Math.min(Math.floor((x - dxOff) * h1), fNumX - 2);
        const tx = (x - dxOff - x0 * FLIP_H) * h1;
        const x1 = Math.min(x0 + 1, fNumX - 2);
        const y0 = Math.min(Math.floor((y - dyOff) * h1), fNumY - 2);
        const ty = (y - dyOff - y0 * FLIP_H) * h1;
        const y1 = Math.min(y0 + 1, fNumY - 2);
        const sx = 1.0 - tx;
        const sy = 1.0 - ty;
        const d0 = sx * sy;
        const d1 = tx * sy;
        const d2 = tx * ty;
        const d3 = sx * ty;
        const nr0 = x0 * n + y0;
        const nr1 = x1 * n + y0;
        const nr2 = x1 * n + y1;
        const nr3 = x0 * n + y1;
        const valid0 = fCellType[nr0] !== AIR_CELL || fCellType[nr0 - offset] !== AIR_CELL ? 1.0 : 0.0;
        const valid1 = fCellType[nr1] !== AIR_CELL || fCellType[nr1 - offset] !== AIR_CELL ? 1.0 : 0.0;
        const valid2 = fCellType[nr2] !== AIR_CELL || fCellType[nr2 - offset] !== AIR_CELL ? 1.0 : 0.0;
        const valid3 = fCellType[nr3] !== AIR_CELL || fCellType[nr3 - offset] !== AIR_CELL ? 1.0 : 0.0;
        const denom = valid0 * d0 + valid1 * d1 + valid2 * d2 + valid3 * d3;
        if (denom > 0.0) {
          const picV = (valid0 * d0 * f[nr0] + valid1 * d1 * f[nr1] + valid2 * d2 * f[nr2] + valid3 * d3 * f[nr3]) / denom;
          const corr =
            (valid0 * d0 * (f[nr0] - prevF[nr0]) +
              valid1 * d1 * (f[nr1] - prevF[nr1]) +
              valid2 * d2 * (f[nr2] - prevF[nr2]) +
              valid3 * d3 * (f[nr3] - prevF[nr3])) /
            denom;
          particleVel[2 * i + comp] = 0.1 * picV + 0.9 * (particleVel[2 * i + comp] + corr);
        }
      }
    }
  }

  function scoopCoffeeByDuck(dx: number, dy: number, duckVx: number): number {
    let scooped = 0;
    const bellyY = dy + 44;
    for (let i = 0; i < numParticles; i++) {
      if (!alive[i] || inMug[i]) continue;
      const x = particlePos[2 * i];
      const y = particlePos[2 * i + 1];
      if (x > BOX_LEFT - 14) continue;
      const rx = x - dx;
      const ry = y - bellyY;
      if (Math.abs(rx) < 52 && ry > -26 && ry < 10) {
        if (rx < -24 && Math.random() < 0.24) {
          particleVel[2 * i] = duckVx * 1.15 - Math.random() * 150;
          particleVel[2 * i + 1] = -90 - Math.random() * 170;
        } else {
          alive[i] = 0;
          scooped++;
        }
      }
    }
    const b0 = Math.max(0, Math.floor(((dx - 52 - LEFT_WALL) / (RIGHT_WALL - LEFT_WALL)) * WET_BINS));
    const b1 = Math.min(WET_BINS - 1, Math.ceil(((dx + 52 - LEFT_WALL) / (RIGHT_WALL - LEFT_WALL)) * WET_BINS));
    for (let b = b0; b <= b1; b++) wetStrip[b] *= 0.8;
    return scooped;
  }

  function renderCoffeeLayer(ctx: CanvasRenderingContext2D, insideMugOnly: boolean) {
    if (!insideMugOnly) {
      const binW = (RIGHT_WALL - LEFT_WALL) / WET_BINS;
      for (let b = 0; b < WET_BINS; b++) {
        const w = wetStrip[b];
        if (w < 0.02) continue;
        const bx = LEFT_WALL + b * binW;
        const g = ctx.createLinearGradient(0, FLOOR_Y - 12, 0, FLOOR_Y + 3);
        g.addColorStop(0, 'rgba(128, 66, 26, 0)');
        g.addColorStop(0.55, `rgba(136, 70, 28, ${w * 0.34})`);
        g.addColorStop(1, `rgba(92, 44, 16, ${w * 0.48})`);
        ctx.fillStyle = g;
        ctx.fillRect(bx, FLOOR_Y - 12, binW + 1, 15);
      }
    }

    if (numParticles === 0) return;
    const wantMug = insideMugOnly ? 1 : 0;

    ctx.fillStyle = 'rgba(196, 122, 58, 0.56)';
    ctx.beginPath();
    for (let i = 0; i < numParticles; i++) {
      if (!alive[i] || inMug[i] !== wantMug) continue;
      const x = particlePos[2 * i];
      const y = particlePos[2 * i + 1];
      ctx.moveTo(x + 1.55, y);
      ctx.arc(x, y, 1.55, 0, Math.PI * 2);
    }
    ctx.fill();

    ctx.fillStyle = 'rgba(116, 58, 22, 0.94)';
    ctx.beginPath();
    for (let i = 0; i < numParticles; i++) {
      if (!alive[i] || inMug[i] !== wantMug) continue;
      const x = particlePos[2 * i];
      const y = particlePos[2 * i + 1];
      ctx.moveTo(x + 1.1, y);
      ctx.arc(x, y, 1.1, 0, Math.PI * 2);
    }
    ctx.fill();

    if (particleRestDensity > 0.0) {
      const foamThresh = 0.72 * particleRestDensity;
      const n = fNumY;
      ctx.fillStyle = 'rgba(255, 232, 198, 0.86)';
      ctx.beginPath();
      for (let i = 0; i < numParticles; i++) {
        if (!alive[i] || inMug[i] !== wantMug) continue;
        const x = particlePos[2 * i];
        const y = particlePos[2 * i + 1];
        const xi = clamp(Math.floor((x - GRID_OX) * fInvSpacing), 1, fNumX - 2);
        const yi = clamp(Math.floor((y - GRID_OY) * fInvSpacing), 1, fNumY - 2);
        if (particleDensity[xi * n + yi] < foamThresh) {
          ctx.moveTo(x + 0.85, y - 0.35);
          ctx.arc(x, y - 0.35, 0.85, 0, Math.PI * 2);
        }
      }
      ctx.fill();
    }
  }

  function renderShortCircuitFX(ctx: CanvasRenderingContext2D) {
    if (smOff && smOffCtx && smImg) {
      const smPx = smImg.data;
      let hasSmoke = false;
      const ax = ((shortArcX - SM_X) / SM_W) * SW;
      const ay = ((SHORT_Y - SM_Y) / SM_H) * SH;
      for (let j = 1; j < SH - 1; j++) {
        const row = j * SW;
        for (let i = 1; i < SW - 1; i++) {
          const idx = row + i;
          const pIdx = idx * 4;
          const d = sden[idx];
          if (d < 0.012) {
            smPx[pIdx] = 0;
            smPx[pIdx + 1] = 0;
            smPx[pIdx + 2] = 0;
            smPx[pIdx + 3] = 0;
            continue;
          }
          hasSmoke = true;
          const alpha = Math.min(0.62, 1 - Math.exp(-d * 1.25));
          const gy = sden[idx - SW] - sden[idx + SW];
          const gx = sden[idx - 1] - sden[idx + 1];
          const lit = 0.5 + 0.5 * clamp(gy * 2.4 + gx * 0.8, -1, 1);
          const blue = shortFlash > 0.05 ? shortFlash * Math.exp(-((i - ax) * (i - ax) + (j - ay) * (j - ay)) / 320) : 0;
          smPx[pIdx] = Math.min(255, (116 + lit * 92 + blue * 55) | 0);
          smPx[pIdx + 1] = Math.min(255, (124 + lit * 94 + blue * 95) | 0);
          smPx[pIdx + 2] = Math.min(255, (140 + lit * 94 + blue * 120) | 0);
          smPx[pIdx + 3] = (alpha * 255) | 0;
        }
      }
      if (hasSmoke) {
        smOffCtx.putImageData(smImg, 0, 0);
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(smOff, SM_X, SM_Y, SM_W, SM_H);
        ctx.restore();
      }
    }

    if (shortFlash > 0.05) {
      const fx = shortArcX;
      const fy = SHORT_Y;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(fx, fy, 2, fx, fy, 96 * shortFlash);
      g.addColorStop(0, `rgba(255, 255, 255, ${0.92 * shortFlash})`);
      g.addColorStop(0.22, `rgba(120, 224, 255, ${0.62 * shortFlash})`);
      g.addColorStop(0.6, `rgba(48, 132, 255, ${0.22 * shortFlash})`);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(fx, fy, 96 * shortFlash, 0, Math.PI * 2);
      ctx.fill();

      const fw = 68 * shortFlash;
      const fg = ctx.createLinearGradient(fx - fw, fy, fx + fw, fy);
      fg.addColorStop(0, 'rgba(80, 185, 255, 0)');
      fg.addColorStop(0.5, `rgba(255, 255, 255, ${0.95 * shortFlash})`);
      fg.addColorStop(1, 'rgba(80, 185, 255, 0)');
      ctx.fillStyle = fg;
      ctx.fillRect(fx - fw, fy - 1.8, fw * 2, 3.6);

      for (let b = 0; b < 3; b++) {
        const x1 = clamp(fx + (Math.random() - 0.5) * 20, PHOTO_X0 + 4, PHOTO_X1 - 4);
        const y1 = fy + (Math.random() - 0.5) * 10;
        const x2 = clamp(fx + (Math.random() - 0.5) * 56, PHOTO_X0 + 4, PHOTO_X1 - 4);
        const y2 = fy - 4 - Math.random() * 24;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        for (let s = 1; s <= 4; s++) {
          const frac = s / 4;
          ctx.lineTo(x1 + (x2 - x1) * frac + (Math.random() - 0.5) * 12, y1 + (y2 - y1) * frac + (Math.random() - 0.5) * 10);
        }
        ctx.strokeStyle = b === 0 ? `rgba(255, 255, 255, ${shortFlash})` : `rgba(110, 220, 255, ${0.85 * shortFlash})`;
        ctx.lineWidth = b === 0 ? 2.2 : 1.2;
        ctx.stroke();
      }
      ctx.restore();
    }

    if (shortSparks.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (const sp of shortSparks) {
        const a = Math.min(1, sp.life * 3.5);
        ctx.strokeStyle = sp.blue ? `rgba(155, 232, 255, ${a})` : `rgba(255, 224, 140, ${a})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sp.px, sp.py);
        ctx.lineTo(sp.x, sp.y);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function resetAll(layout: SceneLayout) {
    captureGeometry(layout);
    phase = 0;
    pt = 0;
    flightElapsed = 0;
    mugFilled = false;
    numParticles = 0;
    particleRestDensity = 0.0;
    builtStaticPhase = -1;
    wetStrip.fill(0);
    resetShortCircuit();
    mug.x = STAGE_X + STAGE_W * 1.1;
    mug.y = STAGE_Y + STAGE_H * 0.6;
    mug.vx = 0;
    mug.vy = 0;
    mug.rot = 0;
    mug.vrot = 0;
    mug.visible = false;
    mug.picked = false;
    mug.colliderActive = false;
    duckPhys.active = false;
    duckPhys.dirt = 0;
    duckPhys.landed = false;
    duckPhys.squashT = 0;
  }

  return {
    id: 'coffee',
    reset(layout: SceneLayout) {
      resetAll(layout);
    },
    step(dt: number, ctx: CanvasRenderingContext2D, layout: SceneLayout): ActStepResult {
      ensureSmokeCanvas();
      const MUG_FLOOR_Y = FLOOR_Y - 20;
      const SLIDE_FLOOR_Y = FLOOR_Y - 44;

      let fluidTimeScale = 1.0;
      let showSlowMo = false;
      let say = 'Idę po wielką kawę...';
      let statusText = 'online';
      let statusTone: 'normal' | 'alert' = 'normal';

      // Stan kaczki w okienku DuckWindow (fazy 0..3)
      let boxDuckVisible = false;
      let boxDuckSprite: ShowSpriteKey = 'basket_stroll_0';
      let boxDuckX = 50;
      let boxDuckY = 58;
      let boxDuckRot = 0;
      let boxDuckSx = 1;
      let boxDuckSy = 1;

      if (phase === 0) {
        pt += dt;
        // Kaczka płynnie wchodzi zza lewej krawędzi i idzie w prawo po kawę (zero „respienia się” na środku!)
        const p = easeInOut(clamp(pt / 1.9, 0, 1));
        boxDuckVisible = true;
        boxDuckX = lerp(-24, 128, p);
        const stp = pt * 10;
        boxDuckY = 58 - Math.abs(Math.sin(stp)) * 3;
        boxDuckRot = Math.sin(stp) * 3.5;
        boxDuckSprite = Math.floor(pt * 7) % 2 === 0 ? 'basket_stroll_0' : 'basket_stroll_2';
        if (pt >= 2.05) {
          phase = 1;
          pt = 0;
        }
      } else if (phase === 1) {
        say = 'Haha! Pyszna kawusia!';
        pt += dt;
        const p = easeInOut(clamp(pt / 2.25, 0, 1));
        const mx = lerp(124, 48, p);
        const stp = pt * 7.8;
        const my = 58 - Math.abs(Math.sin(stp)) * 2.6;
        boxDuckVisible = true;
        boxDuckX = mx;
        boxDuckY = my;
        boxDuckRot = Math.sin(stp) * 3.0;
        boxDuckSprite = Math.floor(pt * 6) % 2 === 0 ? 'coffee_happy_0' : 'coffee_happy_1';

        mug.visible = true;
        mug.colliderActive = true;
        const nextX = STAGE_X + ((mx - 20) / 100) * STAGE_W;
        const nextY = STAGE_Y + ((my + 6) / 100) * STAGE_H;
        const sloshPulse = pt > 1.12 && pt < 1.74 ? Math.sin(((pt - 1.12) / 0.62) * Math.PI) : 0;
        const nextRot = Math.sin(stp) * 0.04 - sloshPulse * 0.56;

        if (!mugFilled) {
          mug.x = nextX;
          mug.y = nextY;
          mug.rot = nextRot;
          mug.vx = 0;
          mug.vy = 0;
          mug.vrot = 0;
          fillMugWithCoffee();
          mugFilled = true;
        } else {
          const safeDt = Math.max(0.008, dt);
          mug.vx = (nextX - mug.x) / safeDt;
          mug.vy = (nextY - mug.y) / safeDt;
          mug.vrot = (nextRot - mug.rot) / safeDt;
          mug.x = nextX;
          mug.y = nextY;
          mug.rot = nextRot;
        }

        if (pt >= 2.25) {
          phase = 2;
          pt = 0;
          flightElapsed = 0;
          // Celujemy tuż obok zdjęcia dolnego komponentu, żeby fala kawy oblała zdjęcie i zrobiła zwarcie!
          const targetX = clamp(PHOTO_X1 + 110, LEFT_WALL + 140, RIGHT_WALL - 140);
          mug.vx = (targetX - mug.x) / T_FLIGHT;
          mug.vy = (MUG_FLOOR_Y - mug.y - 0.5 * GRAVITY * T_FLIGHT * T_FLIGHT) / T_FLIGHT;
          mug.vrot = -9.6;
          for (let i = 0; i < numParticles; i++) {
            if (alive[i] && inMug[i]) {
              particleVel[2 * i] = mug.vx * 1.06 + (Math.random() - 0.5) * 40;
              particleVel[2 * i + 1] = mug.vy * 1.14 - 45 + (Math.random() - 0.5) * 35;
            }
          }
        }
      } else if (phase === 2) {
        const uArc = clamp(flightElapsed / T_FLIGHT, 0, 1);
        const timeScale = 1.0 - 0.8 * Math.pow(Math.sin(Math.PI * uArc), 2);
        fluidTimeScale = timeScale;
        const simDt = dt * timeScale;
        flightElapsed += simDt;
        showSlowMo = timeScale < 0.65;
        say = 'KWAAAA!! MOJA KAWA!!';
        statusText = 'POŚLIZG!';
        statusTone = 'alert';

        boxDuckVisible = true;
        boxDuckSprite = 'coffee_slip';
        const slipLift = Math.sin(uArc * Math.PI);
        boxDuckX = lerp(48, 56, uArc);
        boxDuckY = 58 - slipLift * 24;
        boxDuckRot = lerp(0, 48, uArc);

        mug.vy += GRAVITY * simDt;
        mug.x += mug.vx * simDt;
        mug.y += mug.vy * simDt;
        mug.rot += mug.vrot * simDt;

        if (mug.y >= MUG_FLOOR_Y) {
          mug.y = MUG_FLOOR_Y;
          mug.vy = -mug.vy * 0.48;
          mug.vx *= 0.68;
          mug.vrot *= 0.65;
          phase = 3;
          pt = 0;
          fluidTimeScale = 1.0;
        }
      } else if (phase === 3) {
        say = 'AUĆ!! PODLATUJĘ I RATUJĘ!!';
        statusText = 'POŚLIZG!';
        statusTone = 'alert';
        pt += dt;
        boxDuckVisible = true;

        if (pt < 0.28) {
          const p = easeOut(pt / 0.28);
          boxDuckSprite = 'coffee_backfall';
          const bounce = p > 0.72 ? Math.sin(((p - 0.72) / 0.28) * Math.PI) * 5 : 0;
          boxDuckX = lerp(56, 58, p);
          boxDuckY = lerp(56, 70, p) - bounce;
          boxDuckRot = lerp(18, 0, p);
        } else if (pt < 0.46) {
          boxDuckSprite = 'coffee_backfall';
          boxDuckX = 58;
          boxDuckY = 70;
          boxDuckRot = 0;
        } else if (pt < 1.08) {
          const fp = (pt - 0.46) / 0.62;
          boxDuckSprite = Math.floor(pt * 12) % 2 === 0 ? 'basket_flap_up' : 'basket_flap_dn';
          const liftArc = Math.sin(fp * Math.PI);
          boxDuckX = lerp(58, 48, easeInOut(fp));
          boxDuckY = lerp(70, 58, fp) - liftArc * 18;
          boxDuckRot = lerp(42, 0, easeOut(fp));
        } else {
          const cp = easeInOut(clamp((pt - 1.08) / 0.24, 0, 1));
          boxDuckSprite = cp < 0.35 ? 'duck_idle' : 'duck_push';
          boxDuckX = lerp(48, 44, cp);
          boxDuckY = lerp(58, 63, cp);
          boxDuckRot = lerp(0, -12, cp);
          boxDuckSx = lerp(1, 1.14, cp);
          boxDuckSy = lerp(1, 0.8, cp);
        }

        mug.vy += GRAVITY * dt;
        mug.x += mug.vx * dt;
        mug.y += mug.vy * dt;
        mug.rot += mug.vrot * dt;
        if (mug.y >= MUG_FLOOR_Y) {
          mug.y = MUG_FLOOR_Y;
          if (Math.abs(mug.vy) > 45) {
            mug.vy = -mug.vy * 0.46;
            mug.vx *= 0.72;
            mug.vrot *= 0.65;
          } else {
            mug.vy = 0;
            mug.vx *= Math.pow(0.18, dt);
            mug.vrot *= Math.pow(0.18, dt);
          }
        }

        if (pt >= 1.34) {
          phase = 4;
          pt = 0;
          mug.colliderActive = false;
          duckPhys.active = true;
          duckPhys.x = STAGE_X + 0.44 * STAGE_W;
          duckPhys.y = STAGE_Y + 0.6 * STAGE_H;
          duckPhys.vx = -760;
          duckPhys.vy = -315;
          duckPhys.rot = -0.2;
          duckPhys.sx = 1.08;
          duckPhys.sy = 0.92;
          duckPhys.dirt = 0;
          duckPhys.landed = false;
          duckPhys.squashT = 0;
        }
      } else if (phase === 4) {
        say = 'NA BRZUCHU!! ZBIERAM!!';
        statusText = 'ŚLIZG!';
        statusTone = 'alert';
        pt += dt;

        if (!duckPhys.landed) {
          duckPhys.vy += 1450 * dt;
          duckPhys.x += duckPhys.vx * dt;
          duckPhys.y += duckPhys.vy * dt;
          duckPhys.rot = clamp(duckPhys.vy * 0.00075, -0.28, 0.2);
          duckPhys.sx = 1.06;
          duckPhys.sy = 0.94;
          if (duckPhys.y >= SLIDE_FLOOR_Y) {
            duckPhys.y = SLIDE_FLOOR_Y;
            duckPhys.vy = 0;
            duckPhys.landed = true;
            duckPhys.squashT = 0.18;
            duckPhys.vx = -860;
            duckPhys.rot = 0;
          }
        } else {
          const scooped = scoopCoffeeByDuck(duckPhys.x, duckPhys.y, duckPhys.vx);
          const onWet = scooped > 0;
          duckPhys.vx *= Math.exp(-(onWet ? 0.14 : 0.48) * dt);
          duckPhys.x += duckPhys.vx * dt;
          duckPhys.y = SLIDE_FLOOR_Y;
          duckPhys.rot = 0.01;

          if (duckPhys.squashT > 0) {
            duckPhys.squashT = Math.max(0, duckPhys.squashT - dt);
            const sq = Math.sin((duckPhys.squashT / 0.18) * Math.PI);
            duckPhys.sx = 1 + sq * 0.11;
            duckPhys.sy = 1 - sq * 0.11;
          } else {
            duckPhys.sx = 1;
            duckPhys.sy = 1;
          }

          if (onWet) duckPhys.dirt = Math.min(1.0, duckPhys.dirt + scooped * 0.004);
          if (!mug.picked && duckPhys.x < mug.x + 54) mug.picked = true;
          if (mug.picked) {
            mug.x = duckPhys.x - 48;
            mug.y = duckPhys.y + 20;
            mug.rot = -0.32;
          }
        }

        if (duckPhys.x < -125) {
          phase = 5;
          pt = 0;
          duckPhys.active = false;
          mug.visible = false;
        }
      } else {
        say = 'Uff, posprzątane!';
        pt += dt;
        if (pt >= 0.85) {
          return { done: true, hud: { hideIdleDuck: true } };
        }
      }

      stepFLIP(dt, fluidTimeScale);
      stepShortCircuit(dt);

      // Renderowanie z JEDNOLITYM skalowaniem worldScale (identyczne proporcje kaczki, kubka i 1 500 kropel jak w coffee_spill_demo.html!)
      ctx.save();
      ctx.scale(worldScale, worldScale);

      // 0. Kaczka w czystym wnętrzu okienka DuckWindow (nigdy nie nachodzi na nagłówek ani dolny pasek!)
      if (boxDuckVisible) {
        const bImg = getShowSprite(boxDuckSprite);
        if (bImg) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(STAGE_X + 0.5, STAGE_Y, STAGE_W - 1, STAGE_H);
          ctx.clip();
          const dSize = Math.min(STAGE_W * 0.64, STAGE_H * 0.74);
          ctx.translate(STAGE_X + (boxDuckX / 100) * STAGE_W, STAGE_Y + (boxDuckY / 100) * STAGE_H);
          ctx.rotate((boxDuckRot * Math.PI) / 180);
          ctx.scale(boxDuckSx, boxDuckSy);
          ctx.drawImage(bImg, -dSize / 2, -dSize / 2, dSize, dSize);
          ctx.restore();
        }
      }

      // 1. Tylna ścianka kubka
      drawCoffeeMugBack(ctx, mug);
      // 2. Kawa WEWNĄTRZ kubka (zawsze za przednią ścianką!)
      renderCoffeeLayer(ctx, true);
      // 3. Przednia ścianka kubka z napisem COFFE
      drawCoffeeMugFront(ctx, mug);
      // 4. Kawa POZA kubkiem (lot, kałuża w okienku i rozbryzg na dolnym ogłoszeniu!)
      renderCoffeeLayer(ctx, false);
      // 5. Jeden błysk zwarcia na zdjęciu dolnego komponentu + iskry + dymek Stable Fluids!
      renderShortCircuitFX(ctx);

      // 6. Kaczka w skoku i szybkim ślizgu na brzuchu (brudzi się tylko czoło klatki!)
      if (duckPhys.active) {
        const bellyImg = getShowSprite('coffee_belly');
        if (bellyImg) {
          const size = 148;
          ctx.save();
          ctx.translate(duckPhys.x, duckPhys.y);
          ctx.rotate(duckPhys.rot);
          ctx.scale(duckPhys.sx, duckPhys.sy);

          const floorDist = Math.max(0, SLIDE_FLOOR_Y - duckPhys.y);
          const shScale = Math.max(0.35, 1 - floorDist / 220);
          ctx.save();
          ctx.rotate(-duckPhys.rot);
          ctx.fillStyle = `rgba(0, 0, 0, ${0.44 * shScale})`;
          ctx.beginPath();
          ctx.ellipse(-6, 41 + floorDist, 46 * shScale, 7 * shScale, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          ctx.drawImage(bellyImg, -size / 2, -size / 2, size, size);

          if (duckPhys.dirt > 0.02) {
            const a = Math.min(0.86, duckPhys.dirt * 0.9);
            ctx.fillStyle = `rgba(116, 58, 22, ${a})`;
            ctx.beginPath();
            ctx.ellipse(-28, 24, 13 * Math.min(1, 0.4 + duckPhys.dirt), 9, 0.35, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = `rgba(176, 102, 46, ${a * 0.82})`;
            ctx.beginPath();
            ctx.ellipse(-34, 19, 7 * Math.min(1, 0.35 + duckPhys.dirt), 6, 0.25, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }

      // 7. Subtelny znacznik 5× SLOW-MO podczas lotu kubka
      if (showSlowMo) {
        const label = `⏱ ${fluidTimeScale.toFixed(2)}× SLOW-MO`;
        ctx.font = '700 12px "Space Mono", monospace';
        const tw = ctx.measureText(label).width + 20;
        const bx = (LEFT_WALL + RIGHT_WALL) * 0.5;
        const by = 48;
        ctx.fillStyle = 'rgba(17, 15, 26, 0.9)';
        ctx.strokeStyle = '#ff963f';
        ctx.lineWidth = 1.4;
        ctx.fillRect(bx - tw / 2, by - 12, tw, 24);
        ctx.strokeRect(bx - tw / 2, by - 12, tw, 24);
        ctx.fillStyle = '#ffad5c';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, bx, by);
      }

      ctx.restore();

      return {
        done: false,
        hud: {
          hideIdleDuck: true,
          say,
          statusText,
          statusTone,
        },
      };
    },
  };
}
