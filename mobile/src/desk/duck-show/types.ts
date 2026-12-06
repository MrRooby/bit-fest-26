/** Wspólne typy geometrii żywego Marketu i interfejs pojedynczego aktu animacji kaczki. */

export type BoxRect = {
  left: number;
  top: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
};

export type SceneLayout = {
  vw: number;
  vh: number;
  duckBox: BoxRect;
  duckStage: BoxRect;
  mainPane: BoxRect;
  topRow: BoxRect | null;
  topPhoto: BoxRect | null;
  bottomRow: BoxRect | null;
  bottomPhoto: BoxRect | null;
};

export type DuckHudState = {
  hideIdleDuck: boolean;
  say?: string;
  statusText?: string;
  statusTone?: 'normal' | 'alert' | 'weld';
  boxOverlayText?: string;
};

export type ActStepResult = {
  done: boolean;
  hud: DuckHudState;
};

export type ActId =
  | 'basket'
  | 'welding'
  | 'fire'
  | 'coffee'
  | 'tablet'
  | 'multimeter'
  | 'magnifier'
  | 'oscilloscope'
  | 'magnet'
  | 'fan'
  | 'capacitor'
  | 'radar'
  | 'juggle'
  | 'blueprint';

export interface DuckAct {
  readonly id: ActId;
  reset(layout: SceneLayout): void;
  step(dt: number, ctx: CanvasRenderingContext2D, layout: SceneLayout): ActStepResult;
}

export const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const easeOut = (t: number): number => 1 - Math.pow(1 - t, 3);
export const easeInOut = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
