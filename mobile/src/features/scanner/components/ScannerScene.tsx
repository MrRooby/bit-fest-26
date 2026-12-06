/**
 * Scena skanera (duck-demo/SCREEN_PLAN.md): akt 1 trwa podczas analizy (zdjęcie i belka skanowania),
 * akty 2–7 odtwarza lista klatek z `timeline.ts`. „Pomiń”, utrata fokusu ekranu albo systemowe
 * ograniczenie ruchu przenoszą od razu do podsumowania we wnętrzu worka.
 */
import { useIsFocused } from 'expo-router';
import { SkipForward } from 'lucide-react-native';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Image, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';

import { useFrameLoop } from '@/duck/animation';
import { DuckSprite } from '@/duck/DuckSprite';
import { alternateSteps, chatterSteps, DUCK_POSES, poseIndex, walkSteps } from '@/duck/frames';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';

import { itemValue, priceLabel, splitForScene } from '../logic';
import {
  buildTimeline,
  finalScene,
  initialScene,
  type CardSlot,
  type DuckAction,
  type DuckSpot,
  type SceneState,
} from '../timeline';
import type { ScanItem, ScanPhoto, ScanResult } from '../types';
import { PartThumb } from './PartThumb';
import { SackGraphic, SackInterior } from './Sack';

type Point = { x: number; y: number };
type Box = Point & { w: number; h: number };

type Layout = {
  W: number;
  H: number;
  photo: Record<SceneState['photo'], Box>;
  duckSize: number;
  duckY: number;
  duckX: Record<DuckSpot, number>;
  hand: Point;
  sack: Point;
  sackSize: number;
  zoomScale: number;
  cardW: number;
  thumbH: number;
  corners: Point[];
  extraW: number;
  extraFrom: Point;
  extraTo: Point;
};

const PRICE_ROW_H = 36;
const EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1);
const POP_SPRING = { damping: 9, stiffness: 170, mass: 0.8 };

function sceneLayout(W: number, H: number, aspect: number): Layout {
  let pw = W * 0.84;
  let ph = pw * aspect;
  if (ph > H * 0.5) {
    ph = H * 0.5;
    pw = ph / aspect;
  }
  let aw = W * 0.3;
  let ah = aw * aspect;
  if (ah > H * 0.2) {
    ah = H * 0.2;
    aw = ah / aspect;
  }
  const duckSize = Math.min(W * 0.42, H * 0.3);
  const sackSize = Math.min(W * 0.3, H * 0.22);
  const cardW = Math.min(W * 0.4, 190);
  return {
    W,
    H,
    photo: {
      center: { x: W / 2, y: H * 0.45, w: pw, h: ph },
      aside: { x: W * 0.17, y: H * 0.54, w: aw, h: ah },
      gone: { x: W * 0.06, y: H * 0.54, w: aw * 0.8, h: ah * 0.8 },
    },
    duckSize,
    duckY: H * 0.56,
    duckX: { offscreen: W + duckSize, near: W * 0.74, push: W * 0.58, stand: W * 0.6, gather: W * 0.5 },
    hand: { x: W * 0.6, y: H * 0.58 },
    sack: { x: W * 0.83, y: H * 0.6 },
    sackSize,
    zoomScale: (2.4 * Math.max(W, H)) / sackSize,
    cardW,
    thumbH: (cardW - 12) * 0.72,
    corners: [
      { x: W * 0.25, y: H * 0.27 },
      { x: W * 0.75, y: H * 0.27 },
      { x: W * 0.25, y: H * 0.84 },
      { x: W * 0.75, y: H * 0.84 },
    ],
    extraW: Math.min(W * 0.28, 130),
    extraFrom: { x: W * 0.17, y: H * 0.54 },
    extraTo: { x: W * 0.36, y: H * 0.54 },
  };
}

// ---------- Zdjęcie i belka skanowania ----------

function ScanBeam({ height, active }: { height: number; active: boolean }) {
  const { colors } = useAppTheme();
  const y = useSharedValue(0);
  useEffect(() => {
    if (!active) {
      cancelAnimation(y);
      y.set(height / 2);
      return;
    }
    y.set(0);
    y.set(withRepeat(withTiming(height, { duration: 1050, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(y);
  }, [active, height, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  return <Animated.View pointerEvents="none" style={[styles.beam, { backgroundColor: colors.green }, style]} />;
}

function PhotoActor({
  photo,
  slot,
  scanning,
  caption,
  L,
  motion,
}: {
  photo: ScanPhoto;
  slot: SceneState['photo'];
  scanning: boolean;
  caption: string | null;
  L: Layout;
  motion: boolean;
}) {
  const { colors } = useAppTheme();
  const target = L.photo[slot];
  const x = useSharedValue(target.x);
  const y = useSharedValue(target.y);
  const w = useSharedValue(target.w);
  const h = useSharedValue(target.h);
  const opacity = useSharedValue(slot === 'gone' ? 0 : 1);
  const appear = useSharedValue(motion ? 0 : 1);

  useEffect(() => {
    if (motion) appear.set(withSpring(1, { damping: 12, stiffness: 140 }));
    else appear.set(1);
  }, [appear, motion]);

  useEffect(() => {
    const cfg = { duration: motion ? 800 : 0, easing: EASE_OUT };
    x.set(withTiming(target.x, cfg));
    y.set(withTiming(target.y, cfg));
    w.set(withTiming(target.w, cfg));
    h.set(withTiming(target.h, cfg));
    opacity.set(withTiming(slot === 'gone' ? 0 : 1, { duration: motion ? 350 : 0 }));
  }, [h, motion, opacity, slot, target.h, target.w, target.x, target.y, w, x, y]);

  const style = useAnimatedStyle(() => ({
    left: x.get() - w.get() / 2,
    top: y.get() - h.get() / 2,
    width: w.get(),
    height: h.get(),
    opacity: opacity.get(),
    transform: [{ scale: appear.get() }],
  }));

  return (
    <Animated.View style={[styles.photo, { borderColor: colors.accent, backgroundColor: colors.panel }, style]}>
      <View style={styles.photoClip}>
        <Image source={photo.source} style={styles.fill} resizeMode="cover" accessibilityIgnoresInvertColors />
        {scanning ? <ScanBeam height={L.photo.center.h} active={motion} /> : null}
      </View>
      {caption ? (
        <AppText variant="small" color={scanning ? colors.green : colors.muted} numberOfLines={1} style={styles.caption}>
          {caption}
        </AppText>
      ) : null}
    </Animated.View>
  );
}

// ---------- Kaczka ----------

const IDLE = poseIndex(DUCK_POSES, 'idle_closed');
const WALK = walkSteps(DUCK_POSES);
const TALK = chatterSteps(DUCK_POSES);
const SQUAWK = alternateSteps(DUCK_POSES, 'gather', 'talk_open', 145);

function DuckActor({
  spot,
  visible,
  action,
  L,
  motion,
}: {
  spot: DuckSpot;
  visible: boolean;
  action: DuckAction;
  L: Layout;
  motion: boolean;
}) {
  const frame = useSharedValue(poseIndex(DUCK_POSES, 'walk_0'));
  const steps = action.kind === 'walk' ? WALK : action.kind === 'talk' ? TALK : action.kind === 'squawk' ? SQUAWK : null;
  const rest = action.kind === 'pose' ? poseIndex(DUCK_POSES, action.pose) : IDLE;
  useFrameLoop(frame, steps, motion, rest);

  const x = useSharedValue(L.duckX.offscreen);
  const opacity = useSharedValue(1);
  const wiggle = useSharedValue(0);
  const walking = action.kind === 'walk' && motion;

  useEffect(() => {
    x.set(withTiming(L.duckX[spot], { duration: motion ? 850 : 0, easing: Easing.bezier(0.25, 0.9, 0.3, 1) }));
  }, [L.duckX, motion, spot, x]);
  useEffect(() => {
    opacity.set(withTiming(visible ? 1 : 0, { duration: motion ? 400 : 0 }));
  }, [motion, opacity, visible]);
  useEffect(() => {
    if (!walking) {
      cancelAnimation(wiggle);
      wiggle.set(0);
      return;
    }
    // Lekko robotyczny krok: przechył i podskok w rytmie klatek chodu.
    wiggle.set(withRepeat(withSequence(withTiming(1, { duration: 115 }), withTiming(-1, { duration: 115 })), -1, false));
    return () => cancelAnimation(wiggle);
  }, [walking, wiggle]);

  const size = L.duckSize;
  const style = useAnimatedStyle(() => ({
    left: x.get() - size / 2,
    top: L.duckY - size / 2,
    opacity: opacity.get(),
    transform: [{ translateY: -2 * Math.abs(wiggle.get()) }, { rotate: `${2 * wiggle.get()}deg` }],
  }));

  return (
    <Animated.View pointerEvents="none" style={[styles.abs, styles.duck, style]}>
      <DuckSprite frames={DUCK_POSES} frame={frame} size={size} />
    </Animated.View>
  );
}

// ---------- Karty części ----------

type Pose = { x: number; y: number; scale: number; opacity: number; rotate: number };

function useActorStyle(pose: Pose, width: number, height: number, motion: boolean, springScale: boolean) {
  const x = useSharedValue(pose.x);
  const y = useSharedValue(pose.y);
  const scale = useSharedValue(pose.scale);
  const opacity = useSharedValue(pose.opacity);
  const rotate = useSharedValue(pose.rotate);

  useEffect(() => {
    const move = { duration: motion ? 560 : 0, easing: Easing.inOut(Easing.quad) };
    x.set(withTiming(pose.x, move));
    y.set(withTiming(pose.y, move));
    rotate.set(withTiming(pose.rotate, move));
    scale.set(motion && springScale ? withSpring(pose.scale, POP_SPRING) : withTiming(pose.scale, move));
    opacity.set(withTiming(pose.opacity, { duration: motion ? 300 : 0 }));
  }, [motion, opacity, pose.opacity, pose.rotate, pose.scale, pose.x, pose.y, rotate, scale, springScale, x, y]);

  return useAnimatedStyle(() => ({
    left: x.get() - width / 2,
    top: y.get() - height / 2,
    opacity: opacity.get(),
    transform: [{ scale: scale.get() }, { rotate: `${rotate.get()}deg` }],
  }));
}

function CardActor({
  item,
  index,
  slot,
  photo,
  L,
  motion,
}: {
  item: ScanItem;
  index: number;
  slot: CardSlot;
  photo: ScanPhoto;
  L: Layout;
  motion: boolean;
}) {
  const { colors } = useAppTheme();
  const corner = L.corners[index % L.corners.length];
  const pose: Pose =
    slot === 'hidden'
      ? { ...corner, scale: 0, opacity: 0, rotate: 0 }
      : slot === 'shown'
        ? { ...corner, scale: 1, opacity: 1, rotate: 0 }
        : slot === 'hand'
          ? { ...L.hand, scale: 0.18, opacity: 0.9, rotate: 12 }
          : { ...L.sack, scale: 0.02, opacity: 0, rotate: 12 };
  const height = 12 + L.thumbH + 4 + PRICE_ROW_H;
  const style = useActorStyle(pose, L.cardW, height, motion, slot === 'shown');

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.abs, styles.card, { width: L.cardW, borderColor: colors.accent, backgroundColor: colors.panel }, style]}
    >
      <PartThumb item={item} photo={photo} width={L.cardW - 14} height={L.thumbH} />
      <View style={[styles.priceRow, { borderColor: colors.line, backgroundColor: colors.bg }]}>
        <AppText raw numberOfLines={1} style={styles.priceName}>
          {item.name}
        </AppText>
        <AppText bold color={colors.accent} style={styles.priceValue}>
          {priceLabel(itemValue(item))}
        </AppText>
      </View>
    </Animated.View>
  );
}

function ExtraActor({ item, slot, photo, L, motion }: { item: ScanItem; slot: CardSlot; photo: ScanPhoto; L: Layout; motion: boolean }) {
  const { colors } = useAppTheme();
  const thumbH = (L.extraW - 10) * 0.72;
  const pose: Pose =
    slot === 'hidden'
      ? { ...L.extraFrom, scale: 0, opacity: 0, rotate: 0 }
      : slot === 'shown'
        ? { ...L.extraTo, scale: 1, opacity: 1, rotate: 0 }
        : slot === 'hand'
          ? { ...L.hand, scale: 0.3, opacity: 0.9, rotate: 8 }
          : { ...L.sack, scale: 0.03, opacity: 0, rotate: 8 };
  const style = useActorStyle(pose, L.extraW, thumbH + 30, motion, slot === 'shown');
  const value = itemValue(item);
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.abs, styles.extra, { width: L.extraW, borderColor: colors.green, backgroundColor: colors.panel }, style]}
    >
      <PartThumb item={item} photo={photo} width={L.extraW - 12} height={thumbH} />
      <AppText raw bold numberOfLines={1} color={colors.green} style={styles.extraLabel}>
        {item.name}
      </AppText>
      <AppText bold numberOfLines={1} color={colors.green} style={styles.extraLabel}>
        {priceLabel(value)}
      </AppText>
    </Animated.View>
  );
}

// ---------- Worek ----------

function SackActor({ state, count, L, motion }: { state: SceneState['sack']; count: number; L: Layout; motion: boolean }) {
  const { colors } = useAppTheme();
  const x = useSharedValue(L.sack.x);
  const y = useSharedValue(L.sack.y);
  const scale = useSharedValue(0);
  const bumpX = useSharedValue(1);
  const bumpY = useSharedValue(1);
  const size = L.sackSize;

  useEffect(() => {
    const zoom = state === 'zoom';
    const target = zoom ? { x: L.W / 2, y: L.H / 2 } : L.sack;
    const move = { duration: motion ? 500 : 0, easing: Easing.in(Easing.quad) };
    x.set(withTiming(target.x, move));
    y.set(withTiming(target.y, move));
    if (state === 'hidden') scale.set(withTiming(0, { duration: motion ? 200 : 0 }));
    else if (zoom) scale.set(withTiming(L.zoomScale, { duration: motion ? 900 : 0, easing: Easing.bezier(0.55, 0.04, 0.85, 0.35) }));
    else scale.set(motion ? withSpring(1, POP_SPRING) : 1);
  }, [L.H, L.W, L.sack, L.zoomScale, motion, scale, state, x, y]);

  useEffect(() => {
    if (!motion || count === 0) return;
    bumpX.set(withSequence(withTiming(1.14, { duration: 80 }), withTiming(1, { duration: 120 })));
    bumpY.set(withSequence(withTiming(0.92, { duration: 80 }), withTiming(1, { duration: 120 })));
  }, [bumpX, bumpY, count, motion]);

  const style = useAnimatedStyle(() => ({
    left: x.get() - size / 2,
    top: y.get() - (size * 1.05) / 2,
    transform: [{ scaleX: scale.get() * bumpX.get() }, { scaleY: scale.get() * bumpY.get() }],
  }));

  return (
    <Animated.View pointerEvents="none" style={[styles.abs, styles.sack, style]}>
      <SackGraphic size={size} accent={colors.accent} />
      {state !== 'zoom' ? (
        <View style={[styles.sackCount, { borderColor: colors.accent, backgroundColor: colors.bg }]}>
          <AppText raw bold color={colors.accent} style={styles.sackCountText}>
            {String(count)}
          </AppText>
        </View>
      ) : null}
    </Animated.View>
  );
}

// ---------- Scena ----------

type Props = {
  photo: ScanPhoto;
  /** `null` = trwa analiza (akt 1). */
  result: ScanResult | null;
  /** Podpis pod zdjęciem w trakcie analizy. */
  scanningCaption: string;
  /** Użytkownik nacisnął „Pomiń”: od razu podsumowanie. */
  skipped: boolean;
  onSkip: () => void;
  /** Treść wnętrza worka (akt 7). */
  summary: ReactNode;
};

type Progress = { result: ScanResult; scene: SceneState; done: boolean };

export function ScannerScene({ photo, result, scanningCaption, skipped, onSkip, summary }: Props) {
  const { colors } = useAppTheme();
  const focused = useIsFocused();
  const reduced = useReducedMotion();
  const motion = focused && !reduced;
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  const split = useMemo(() => splitForScene(result?.items ?? []), [result]);
  const topCount = split.top.length;
  const extrasCount = split.extras.length;
  const [progress, setProgress] = useState<Progress | null>(null);

  const instant = skipped || reduced || (result?.items.length ?? 0) === 0;
  const done = !!result && progress?.result === result && progress.done;

  useEffect(() => {
    if (!result || instant || !focused || done) return;
    const frames = buildTimeline(topCount, extrasCount);
    let finished = false;
    const timers = frames.map((frame, i) =>
      setTimeout(() => {
        finished = i === frames.length - 1;
        setProgress({ result, scene: frame.state, done: finished });
      }, frame.at),
    );
    return () => {
      timers.forEach(clearTimeout);
      // Przerwana animacja (Pomiń, utrata fokusu, wyjście) nie wraca od początku: od razu podsumowanie.
      if (!finished) setProgress({ result, scene: finalScene(topCount, extrasCount), done: true });
    };
  }, [done, extrasCount, focused, instant, result, topCount]);

  const scene: SceneState = !result
    ? initialScene(0, 0)
    : instant
      ? finalScene(topCount, extrasCount)
      : progress?.result === result
        ? progress.scene
        : initialScene(topCount, extrasCount);
  const playing = !!result && !scene.summary;

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((prev) => (prev && prev.w === width && prev.h === height ? prev : { w: width, h: height }));
  };

  const L = useMemo(
    () => (size ? sceneLayout(size.w, size.h, photo.height / Math.max(1, photo.width)) : null),
    [photo.height, photo.width, size],
  );

  const scanning = !result;
  const caption = scanning ? scanningCaption : scene.photo === 'aside' ? 'Twoje zdjęcie' : null;

  return (
    <>
      <View style={[styles.stage, { borderColor: colors.line, backgroundColor: colors.bg }]} onLayout={onLayout}>
        {L ? (
          <>
            <PhotoActor photo={photo} slot={scanning ? 'center' : scene.photo} scanning={scanning} caption={caption} L={L} motion={motion} />
            {result ? (
              <>
                {split.extras.slice(0, scene.extras.length).map((item, j) => (
                  <ExtraActor key={item.key} item={item} slot={scene.extras[j]} photo={photo} L={L} motion={motion} />
                ))}
                <SackActor state={scene.sack} count={scene.sackCount} L={L} motion={motion} />
                <DuckActor spot={scene.duckSpot} visible={scene.duckVisible} action={scene.duck} L={L} motion={motion} />
                {split.top.map((item, i) => (
                  <CardActor key={item.key} item={item} index={i} slot={scene.cards[i] ?? 'hidden'} photo={photo} L={L} motion={motion} />
                ))}
                {scene.speech ? (
                  <Animated.View
                    key={scene.speech.text}
                    entering={motion ? ZoomIn.duration(260) : undefined}
                    accessibilityLiveRegion="polite"
                    style={[
                      styles.speech,
                      scene.speech.squawk
                        ? { backgroundColor: colors.red, borderColor: colors.text }
                        : { backgroundColor: colors.panel, borderColor: colors.accent },
                    ]}
                  >
                    <AppText
                      bold
                      color={scene.speech.squawk ? colors.bg : colors.text}
                      style={[styles.speechText, scene.speech.squawk && styles.squawkText]}
                    >
                      {scene.speech.text}
                    </AppText>
                  </Animated.View>
                ) : null}
                {scene.summary ? (
                  <Animated.View entering={motion ? FadeIn.duration(550) : undefined} style={styles.interior}>
                    <SackInterior lineColor={colors.line} />
                    {summary}
                  </Animated.View>
                ) : null}
              </>
            ) : null}
          </>
        ) : null}
      </View>
      {playing ? (
        <View style={styles.footer}>
          <AppText variant="meta" style={styles.footerNote}>
            {result?.demo ? 'Przykład: dane zapisane w aplikacji, bez analizy AI.' : 'Kaczka pakuje części do worka.'}
          </AppText>
          <Button label="Pomiń" icon={SkipForward} variant="secondary" onPress={onSkip} />
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, borderWidth: 1, overflow: 'hidden' },
  abs: { position: 'absolute' },
  fill: { width: '100%', height: '100%' },
  photo: { position: 'absolute', borderWidth: 1, padding: 4, zIndex: 2 },
  photoClip: { flex: 1, overflow: 'hidden' },
  caption: { position: 'absolute', top: '100%', left: 0, right: 0, marginTop: 4, textTransform: 'uppercase' },
  beam: { position: 'absolute', left: 0, right: 0, top: 0, height: 3 },
  duck: { zIndex: 5 },
  card: { borderWidth: 1, padding: 6, zIndex: 6 },
  priceRow: {
    height: PRICE_ROW_H,
    marginTop: 4,
    borderWidth: 1,
    paddingHorizontal: 6,
    justifyContent: 'center',
  },
  priceName: { fontSize: 9 },
  priceValue: { fontSize: 11 },
  extra: { borderWidth: 1, padding: 5, zIndex: 4 },
  extraLabel: { fontSize: 9, textAlign: 'center', marginTop: 2 },
  sack: { zIndex: 3, alignItems: 'center', justifyContent: 'center' },
  sackCount: {
    position: 'absolute',
    top: '46%',
    width: 34,
    height: 34,
    marginTop: -17,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sackCountText: { fontSize: 15 },
  speech: { position: 'absolute', top: 8, left: 12, right: 12, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 14, zIndex: 8 },
  speechText: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
  squawkText: { textTransform: 'uppercase', letterSpacing: 1 },
  interior: { ...StyleSheet.absoluteFill, zIndex: 20 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 10 },
  footerNote: { flex: 1, marginTop: 0 },
});
