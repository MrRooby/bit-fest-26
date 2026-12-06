/**
 * Akt #1 (nowy): Kaczka wchodzi z mini-laptopem / tabletem z ruchomą mini-apką Marketu.
 * Jednym skrzydłem stabilnie trzyma urządzenie, drugim fizycznie przesuwa w górę/dół listę produktów
 * (z prawdziwą bezwładnością scrolla!), kiwa głową, skanuje wzrokiem z góry na dół, zastanawia się,
 * klika wybraną okazję i schodzi poza kadr!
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

const TOTAL = 13.8;

const MINI_ITEMS = [
  { tag: 'ODDAM', tagCol: '#53c978', title: 'TP-Link WR841N', price: '0 zł', icon: '#3b82f6' },
  { tag: 'SPRZEDAM', tagCol: '#ff963f', title: 'ESP32-S3 DevKit', price: '28 zł', icon: '#22c55e' },
  { tag: 'WYMIANA', tagCol: '#a78bfa', title: 'Zasilacz ATX 550W', price: 'swap', icon: '#eab308' },
  { tag: 'ODDAM', tagCol: '#53c978', title: 'Kondensatory 470uF', price: '0 zł', icon: '#06b6d4' },
  { tag: 'SPRZEDAM', tagCol: '#ff963f', title: 'Ekran OLED 1.3"', price: '19 zł', icon: '#f43f5e' },
  { tag: 'ODDAM', tagCol: '#53c978', title: 'Silnik krokowy NEMA', price: '0 zł', icon: '#f97316' },
  { tag: 'SPRZEDAM', tagCol: '#ff963f', title: 'Raspberry Pi Zero', price: '65 zł', icon: '#10b981' },
];

function drawMiniTabletApp(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  tiltDeg: number,
  scrollPx: number,
  selectedIdx: number,
  tapRipple: number,
) {
  const tw = 96;
  const th = 72;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((tiltDeg * Math.PI) / 180);

  // Delikatna poświata ekranu padająca na kaczkę
  const glow = ctx.createRadialGradient(0, -4, 6, 0, -4, 72);
  glow.addColorStop(0, 'rgba(90, 210, 255, 0.22)');
  glow.addColorStop(1, 'rgba(90, 210, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-72, -72, 144, 144);

  // Klawiatura / dolna baza mini-laptopa (perspektywa 3/4)
  ctx.fillStyle = '#252736';
  ctx.strokeStyle = '#5a607a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-tw / 2 - 4, th / 2 - 2);
  ctx.lineTo(tw / 2 + 4, th / 2 - 2);
  ctx.lineTo(tw / 2 + 12, th / 2 + 10);
  ctx.lineTo(-tw / 2 - 12, th / 2 + 10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Drobne klawisze na bazie
  ctx.fillStyle = '#3b3f54';
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 7; c++) {
      ctx.fillRect(-tw / 2 + 4 + c * 12.5, th / 2 + 1 + r * 4, 9.5, 2.5);
    }
  }

  // Obudowa ekranu tabletu/laptopa
  ctx.fillStyle = '#1b1d2b';
  ctx.strokeStyle = '#6d7494';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-tw / 2, -th / 2, tw, th, 5);
  ctx.fill();
  ctx.stroke();

  // Wewnętrzny obszar ekranu mini-apki (klipowany)
  const sx = -tw / 2 + 5;
  const sy = -th / 2 + 5;
  const sw = tw - 10;
  const sh = th - 10;

  ctx.save();
  ctx.beginPath();
  ctx.rect(sx, sy, sw, sh);
  ctx.clip();

  // Tło mini-apki Elektroświadomość
  ctx.fillStyle = '#0f101a';
  ctx.fillRect(sx, sy, sw, sh);

  // Górny pasek mini-apki
  const headH = 11;
  ctx.fillStyle = '#171726';
  ctx.fillRect(sx, sy, sw, headH);
  ctx.fillStyle = '#d97a32';
  ctx.font = 'bold 6.5px "Space Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('MARKET // LIVE', sx + 3, sy + headH / 2);

  // Lista przewijanych produktów (klipowana pod paskiem)
  ctx.save();
  ctx.beginPath();
  ctx.rect(sx, sy + headH, sw, sh - headH);
  ctx.clip();

  const itemH = 18;
  const gap = 3;
  const stride = itemH + gap;
  const totalH = MINI_ITEMS.length * stride;

  for (let i = 0; i < MINI_ITEMS.length; i++) {
    const it = MINI_ITEMS[i];
    const iy = sy + headH + 3 + i * stride - scrollPx;
    if (iy + itemH < sy + headH - 2 || iy > sy + sh + 2) continue;

    const isSel = i === selectedIdx;
    ctx.fillStyle = isSel ? '#24223a' : '#161624';
    ctx.strokeStyle = isSel ? '#ffad5c' : '#2d2f45';
    ctx.lineWidth = isSel ? 1.2 : 0.8;
    ctx.fillRect(sx + 3, iy, sw - 9, itemH);
    ctx.strokeRect(sx + 3, iy, sw - 9, itemH);

    // Miniaturka komponentu
    ctx.fillStyle = it.icon;
    ctx.fillRect(sx + 5, iy + 3, 12, 12);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(sx + 7, iy + 5, 4, 4);

    // Tag + tytuł + cena
    ctx.fillStyle = it.tagCol;
    ctx.fillRect(sx + 20, iy + 2.5, 22, 4.5);
    ctx.fillStyle = '#e5def0';
    ctx.font = 'bold 5.6px "Space Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(it.title.slice(0, 12), sx + 20, iy + 9);

    ctx.fillStyle = '#ffad5c';
    ctx.textAlign = 'right';
    ctx.fillText(it.price, sx + sw - 8, iy + 3);
  }

  // Efekt tapnięcia / kliknięcia skrzydłem
  if (tapRipple > 0.01) {
    ctx.strokeStyle = `rgba(255, 195, 110, ${tapRipple})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(sx + sw * 0.45, sy + headH + 24, (1 - tapRipple) * 18 + 3, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Pasek przewijania (scrollbar) z boku ekranu
  const maxScroll = Math.max(1, totalH - (sh - headH - 4));
  const thumbH = Math.max(10, ((sh - headH) / totalH) * (sh - headH));
  const thumbY = sy + headH + 1 + clamp(scrollPx / maxScroll, 0, 1) * (sh - headH - thumbH - 2);
  ctx.fillStyle = '#25263a';
  ctx.fillRect(sx + sw - 4, sy + headH + 1, 2.5, sh - headH - 2);
  ctx.fillStyle = '#ff963f';
  ctx.fillRect(sx + sw - 4, thumbY, 2.5, thumbH);

  ctx.restore();
  ctx.restore();
  ctx.restore();
}

export function createTabletAct(): DuckAct {
  let t = 0;
  let scrollPx = 0;
  let scrollVel = 0;
  let lastSwipePhase = -1;

  function resetAll() {
    t = 0;
    scrollPx = 0;
    scrollVel = 0;
    lastSwipePhase = -1;
  }

  return {
    id: 'tablet',
    reset() {
      resetAll();
    },
    step(dt: number, ctx: CanvasRenderingContext2D, layout: SceneLayout): ActStepResult {
      t += dt;
      if (t >= TOTAL) {
        return { done: true, hud: { hideIdleDuck: true } };
      }

      const maxScroll = 7 * 21 - 46;
      let duckX = -65;
      let duckY = BOX_DUCK_Y;
      let duckRot = 0;
      let sprite: ShowSpriteKey = 'basket_stroll_0';
      let tabX = duckX + 62;
      let tabY = duckY + 12;
      let tabTilt = -5;
      let swipeAmt = 0; // -1..+1 ruch drugiego skrzydła po ekranie
      let selectedIdx = -1;
      let tapRipple = 0;
      let bubble = '';
      let say = 'Przeglądam oferty na tablecie...';

      const strollSeq: ShowSpriteKey[] = ['basket_stroll_0', 'basket_stroll_1', 'basket_stroll_2', 'basket_stroll_3'];

      if (t < 2.1) {
        // 1. Płynne wejście zza lewej krawędzi z mini-laptopem
        const p = easeOut(t / 2.1);
        duckX = lerp(-68, 126, p);
        const stp = t * 8.5;
        duckY = BOX_DUCK_Y - Math.abs(Math.sin(stp)) * 5;
        duckRot = Math.sin(stp) * 3.2;
        sprite = strollSeq[Math.floor(t * 5) % 4];
        tabX = duckX + 68;
        tabY = duckY + 10 - Math.abs(Math.sin(stp)) * 3;
        tabTilt = -6 + Math.sin(stp) * 3;
        say = 'Sprawdźmy, co dziś na Markecie...';
      } else if (t < 9.6) {
        // 2. Stoi w miejscu, trzyma tablet jednym skrzydłem, drugim przesuwa produkty i kiwa głową patrząc góra-dół!
        const bt = t - 2.1; // 0..7.5s
        duckX = 126;

        // 4 naturalne gesty przewinięcia (3 w dół, 1 lekko w górę żeby dokładnie obejrzeć!)
        const swipeSlots = [
          { start: 0.5, dur: 0.75, impulse: 64 },
          { start: 2.1, dur: 0.75, impulse: 72 },
          { start: 3.9, dur: 0.75, impulse: 58 },
          { start: 5.5, dur: 0.7, impulse: -48 },
        ];
        let activeSwipe = 0;
        for (let idx = 0; idx < swipeSlots.length; idx++) {
          const sw = swipeSlots[idx];
          if (bt >= sw.start && bt <= sw.start + sw.dur) {
            const u = (bt - sw.start) / sw.dur;
            activeSwipe = Math.sin(u * Math.PI) * (sw.impulse > 0 ? -1 : 1);
            if (lastSwipePhase !== idx && u > 0.25) {
              lastSwipePhase = idx;
              scrollVel += sw.impulse;
            }
          }
        }
        swipeAmt = activeSwipe;

        // Fizyczne bezwładnościowe przewijanie z tarciem i miękkim odbiciem na końcach listy
        scrollPx += scrollVel * dt;
        scrollVel *= Math.exp(-3.4 * dt);
        if (scrollPx < 0) {
          scrollPx = 0;
          scrollVel = Math.max(0, -scrollVel * 0.2);
        } else if (scrollPx > maxScroll) {
          scrollPx = maxScroll;
          scrollVel = Math.min(0, -scrollVel * 0.2);
        }

        // Kiwanie głową i patrzenie z góry na dół (zastanawianie się nad ofertami!)
        const nod = Math.sin(bt * 3.1) * 4.5 + Math.sin(bt * 1.4) * 3.0;
        duckRot = nod;
        duckY = BOX_DUCK_Y + Math.sin(bt * 3.1) * 2.2;
        if (bt > 1.3 && bt < 2.0) {
          sprite = 'basket_look_r';
          say = 'Hmm... zasilacz albo kondensatory?';
        } else if (bt > 3.0 && bt < 3.8) {
          sprite = 'basket_look_l';
          say = 'Patrzę góra-dół... ciekawe graty!';
        } else if (bt > 4.8 && bt < 5.4) {
          sprite = 'basket_look_r';
          bubble = 'HMM...';
          say = 'Zastanawiam się nad tym OLED-em...';
        } else {
          sprite = Math.sin(bt * 2.2) > 0.35 ? 'duck_idle' : 'basket_look_r';
        }

        tabX = duckX + 74;
        tabY = duckY + 8 + Math.sin(bt * 2.4) * 1.5;
        tabTilt = -5 + swipeAmt * 2.5;
      } else if (t < 11.4) {
        // 3. Znalazła super okazję — tapnięcie skrzydłem i radosne kwaknięcie!
        const ct = t - 9.6; // 0..1.8s
        duckX = 126;
        selectedIdx = 3;
        tapRipple = ct < 0.65 ? 1 - ct / 0.65 : 0;
        swipeAmt = ct < 0.3 ? Math.sin((ct / 0.3) * Math.PI) * 0.45 : 0;
        const talk = ct > 0.35 && ct < 1.35 && Math.floor(ct * 6) % 2 === 0;
        sprite = talk ? 'duck_talk' : 'coffee_happy_0';
        duckY = BOX_DUCK_Y - (talk ? 4 : 0);
        duckRot = talk ? -4 : 2;
        tabX = duckX + 74;
        tabY = duckY + 8;
        tabTilt = -3;
        bubble = ct > 0.3 ? 'KWA! BIORĘ!' : '';
        say = 'O! Kondensatory za darmo — biorę!';
      } else {
        // 4. Płynne wyjście poza prawą krawędź ekranu (zero znikania!)
        const p = easeInOut(clamp((t - 11.4) / 2.3, 0, 1));
        duckX = lerp(126, BOX_CW + 72, p);
        const stp = t * 8.5;
        duckY = BOX_DUCK_Y - Math.abs(Math.sin(stp)) * 5;
        duckRot = 3 + Math.sin(stp) * 3.2;
        sprite = strollSeq[Math.floor(t * 5) % 4];
        tabX = duckX + 66;
        tabY = duckY + 12 - Math.abs(Math.sin(stp)) * 3;
        tabTilt = 4 + Math.sin(stp) * 3;
        say = 'Idę odebrać części!';
      }

      beginBoxStage(ctx, layout);

      drawBoxShadow(ctx, duckX + 12, 62, 0.36);

      // 1. Kaczka (tylne skrzydło trzymające bazę tabletu od spodu)
      drawBoxDuck(ctx, sprite, duckX, duckY, duckRot);
      drawDuckWing(ctx, duckX + 18, duckY + 26, tabX - 18, tabY + 34, false);

      // 2. Mini-laptop / tablet z ruchomą mini-apką
      drawMiniTabletApp(ctx, tabX, tabY, tabTilt, scrollPx, selectedIdx, tapRipple);

      // 3. Drugie skrzydło z przodu przesuwające ekran góra-dół!
      const swipeTipX = tabX - 8 + Math.abs(swipeAmt) * 14;
      const swipeTipY = tabY + 4 + swipeAmt * 22;
      drawDuckWing(ctx, duckX + 24, duckY + 10, swipeTipX, swipeTipY, true);

      // 4. Dymek nad głową
      if (bubble) drawBoxBubble(ctx, bubble, duckX + 10, 26);

      ctx.restore();

      return {
        done: false,
        hud: { hideIdleDuck: true, say },
      };
    },
  };
}
