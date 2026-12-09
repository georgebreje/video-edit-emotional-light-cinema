import { Vec } from "../core/math";
import { Body } from "../rig/bodies";
import { Pose } from "../rig/pose";

/** Read-only environment queries available while evaluating motions. */
export interface MotionWorld {
  /** Door-handle world position at an absolute frame. */
  doorHandleAt: (door: string, frame: number) => Vec;
  /** Distance from a prop's grip point down to its bottom (px). */
  propGripToBottom: (prop: string) => number;
}

export interface MotionContext<P> {
  actor: string;
  body: Body;
  /** Pose at the first frame of the clip (end pose of the previous clip). */
  start: Pose;
  params: P;
  /** Frames since clip start (0 ≤ t ≤ dur). */
  t: number;
  dur: number;
  /** Absolute composition frame. */
  frame: number;
  groundY: number;
  world: MotionWorld;
}

export interface Motion<P> {
  name: string;
  description: string;
  /** Validate untrusted JSON params; throw with a readable message. */
  parse: (raw: unknown) => P;
  evaluate: (ctx: MotionContext<P>) => Pose;
}

// ---- tiny param validators (no arbitrary code from story JSON) ----
export const asObject = (raw: unknown, motion: string): Record<string, unknown> => {
  if (raw === undefined) return {};
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error(`${motion}: params must be an object`);
  }
  return raw as Record<string, unknown>;
};
export const num = (o: Record<string, unknown>, k: string, motion: string, def?: number): number => {
  const v = o[k];
  if (v === undefined) {
    if (def === undefined) throw new Error(`${motion}: missing numeric param '${k}'`);
    return def;
  }
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`${motion}: '${k}' must be a finite number`);
  return v;
};
export const str = <T extends string>(
  o: Record<string, unknown>,
  k: string,
  motion: string,
  allowed: readonly T[] | null,
  def?: T,
): T => {
  const v = o[k];
  if (v === undefined) {
    if (def === undefined) throw new Error(`${motion}: missing string param '${k}'`);
    return def;
  }
  if (typeof v !== "string") throw new Error(`${motion}: '${k}' must be a string`);
  if (allowed && !allowed.includes(v as T)) {
    throw new Error(`${motion}: '${k}' must be one of ${allowed.join(", ")}`);
  }
  return v as T;
};
