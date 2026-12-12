import { describe, expect, it } from "vitest";
import { solveTwoBone } from "../src/core/ik";
import { dist } from "../src/core/math";

describe("two-bone IK", () => {
  it("reaches reachable targets with exact bone lengths", () => {
    const root = { x: 0, y: 0 };
    for (const target of [{ x: 50, y: 120 }, { x: -80, y: 60 }, { x: 140, y: -20 }]) {
      for (const bend of [1, -1] as const) {
        const r = solveTwoBone(root, target, 100, 90, bend);
        expect(r.reached).toBe(true);
        expect(dist(root, r.mid)).toBeCloseTo(100, 6);
        expect(dist(r.mid, r.end)).toBeCloseTo(90, 6);
        expect(dist(r.end, target)).toBeLessThan(1e-4);
      }
    }
  });

  it("clamps unreachable targets along the aim line without NaN", () => {
    const r = solveTwoBone({ x: 0, y: 0 }, { x: 0, y: 500 }, 100, 90, 1);
    expect(r.reached).toBe(false);
    expect(Number.isFinite(r.mid.x) && Number.isFinite(r.end.y)).toBe(true);
    expect(r.end.y).toBeCloseTo(190, 3);
  });

  it("knee bends forward for facing right with bend=-1 (screen space, y down)", () => {
    const hip = { x: 0, y: 0 };
    const r = solveTwoBone(hip, { x: 0, y: 150 }, 90, 90, -1);
    expect(r.mid.x).toBeGreaterThan(0);
  });

  it("elbow points back/down for facing right with bend=+1", () => {
    const r = solveTwoBone({ x: 0, y: 0 }, { x: 120, y: 0 }, 80, 80, 1);
    expect(r.mid.y).toBeGreaterThan(0);
  });
});
