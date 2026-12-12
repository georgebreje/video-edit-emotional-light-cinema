import { Vec, clamp } from "./math";

export interface TwoBoneResult {
  mid: Vec;
  end: Vec;
  /** True when the target was within reach (no clamping applied). */
  reached: boolean;
}

/**
 * Analytic two-bone IK in screen space (y down).
 * `bend` selects which of the two mirror solutions is used:
 *   +1 rotates the first bone clockwise from the root→target line (in screen space),
 *   -1 counter-clockwise.
 * For a character facing right (+x): knees use bend = -1 (knee forward),
 * elbows use bend = +1 (elbow back/down). Mirror for facing left.
 */
export const solveTwoBone = (
  root: Vec,
  target: Vec,
  l1: number,
  l2: number,
  bend: 1 | -1,
): TwoBoneResult => {
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const d = Math.hypot(dx, dy);
  const maxR = l1 + l2;
  const minR = Math.abs(l1 - l2);
  const reached = d <= maxR + 1e-6 && d >= minR - 1e-6;
  const dc = clamp(d, minR + 1e-6, maxR - 1e-6);
  const base = d > 1e-9 ? Math.atan2(dy, dx) : Math.PI / 2;
  const cosA = clamp((l1 * l1 + dc * dc - l2 * l2) / (2 * l1 * dc), -1, 1);
  const alpha = Math.acos(cosA);
  const a1 = base + bend * alpha;
  const mid = { x: root.x + l1 * Math.cos(a1), y: root.y + l1 * Math.sin(a1) };
  const end = { x: root.x + dc * Math.cos(base), y: root.y + dc * Math.sin(base) };
  return { mid, end, reached };
};
