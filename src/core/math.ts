// Pure, deterministic math helpers. No randomness, no time, no I/O.

export interface Vec {
  x: number;
  y: number;
}

export const vec = (x: number, y: number): Vec => ({ x, y });
export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec, s: number): Vec => ({ x: a.x * s, y: a.y * s });
export const len = (a: Vec): number => Math.hypot(a.x, a.y);
export const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);

export const clamp = (x: number, lo: number, hi: number): number =>
  x < lo ? lo : x > hi ? hi : x;
export const clamp01 = (x: number): number => clamp(x, 0, 1);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const lerpVec = (a: Vec, b: Vec, t: number): Vec => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
});

/** Normalised progress of t through [a, b], clamped to 0..1. */
export const progress = (t: number, a: number, b: number): number =>
  b <= a ? (t >= b ? 1 : 0) : clamp01((t - a) / (b - a));

export const easeInOutCubic = (t: number): number => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - clamp01(t), 3);
export const easeInCubic = (t: number): number => Math.pow(clamp01(t), 3);
export const easeInOutSine = (t: number): number => -(Math.cos(Math.PI * clamp01(t)) - 1) / 2;
export const smoothstep = (t: number): number => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};

export type EasingName = "linear" | "inOutCubic" | "outCubic" | "inCubic" | "inOutSine" | "smooth";
export const EASINGS: Record<EasingName, (t: number) => number> = {
  linear: clamp01,
  inOutCubic: easeInOutCubic,
  outCubic: easeOutCubic,
  inCubic: easeInCubic,
  inOutSine: easeInOutSine,
  smooth: smoothstep,
};

/** Wrap an angle difference into (-PI, PI]. */
export const wrapAngle = (a: number): number => {
  let x = a % (2 * Math.PI);
  if (x <= -Math.PI) x += 2 * Math.PI;
  if (x > Math.PI) x -= 2 * Math.PI;
  return x;
};
export const lerpAngle = (a: number, b: number, t: number): number => a + wrapAngle(b - a) * t;

/** Piecewise keyframe interpolation over frames, eased per segment. */
export interface Key {
  frame: number;
  value: number;
  ease?: EasingName;
}
export const sampleKeys = (keys: readonly Key[], frame: number, fallback = 0): number => {
  if (keys.length === 0) return fallback;
  const first = keys[0]!;
  if (frame <= first.frame) return first.value;
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i]!;
    const p = keys[i - 1]!;
    if (frame <= k.frame) {
      const e = EASINGS[k.ease ?? "inOutSine"];
      return lerp(p.value, k.value, e(progress(frame, p.frame, k.frame)));
    }
  }
  return keys[keys.length - 1]!.value;
};

/** Round to a fixed number of decimals so SVG output is stable and compact. */
export const r2 = (x: number): number => Math.round(x * 100) / 100;
