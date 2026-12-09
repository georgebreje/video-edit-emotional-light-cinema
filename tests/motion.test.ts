import { describe, expect, it } from "vitest";
import { dist } from "../src/core/math";
import { evaluateShot } from "../src/scene/evaluate";
import { ShotSpec } from "../src/scene/spec";
import { heelPoint, toeTip } from "../src/rig/pose";
import { legLength } from "../src/rig/bodies";
import { jointPoints } from "./helpers";

const walkShot = (kind: "father" | "mother" | "child", toX: number, frames: number): ShotSpec => ({
  id: "t-walk",
  environment: "LivingRoom",
  start: 0,
  end: frames + 20,
  actors: [{ id: "a", kind, x: 100, facing: 1, clips: [{ motion: "walk", start: 0, end: frames, params: { toX } }] }],
});

describe("walk", () => {
  for (const kind of ["father", "mother", "child"] as const) {
    it(`${kind}: planted feet never slide and always touch the ground`, () => {
      const shot = walkShot(kind, 700, 70);
      let prev = evaluateShot(shot, 0).actors[0]!;
      for (let f = 1; f <= 80; f++) {
        const cur = evaluateShot(shot, f).actors[0]!;
        for (const side of ["near", "far"] as const) {
          const a = prev.pose.feet[side];
          const b = cur.pose.feet[side];
          const groundAnkle = cur.groundY - cur.body.ankleH;
          const plantedBoth = Math.abs(a.y - groundAnkle) < 0.01 && Math.abs(b.y - groundAnkle) < 0.01 && a.pitch === 0 && b.pitch === 0;
          if (plantedBoth) {
            // A foot that is planted on consecutive frames must not move.
            expect(Math.abs(b.x - a.x), `${kind} ${side} foot slid at frame ${f}`).toBeLessThan(0.5);
          }
          // Never below the floor.
          expect(toeTip(cur.body, b, 1).y).toBeLessThanOrEqual(cur.groundY + 0.5);
          expect(heelPoint(cur.body, b, 1).y).toBeLessThanOrEqual(cur.groundY + 0.5);
          // Leg IK always reaches the foot (no floating feet).
          expect(cur.joints.legs[side].reached, `${kind} ${side} leg unreachable at ${f}`).toBe(true);
        }
        prev = cur;
      }
    });
  }

  it("ends exactly at target with both feet down", () => {
    const shot = walkShot("father", 700, 70);
    const end = evaluateShot(shot, 75).actors[0]!;
    expect(end.pose.pelvis.x).toBeCloseTo(700, 6);
    expect(end.pose.feet.near.y).toBeCloseTo(end.groundY - end.body.ankleH, 6);
    expect(end.pose.feet.far.y).toBeCloseTo(end.groundY - end.body.ankleH, 6);
  });

  it("refuses to walk backwards instead of snapping a flip", () => {
    const shot = walkShot("father", -300, 40);
    expect(() => evaluateShot(shot, 10)).toThrow(/behind/);
  });

  it("speed is plausible (step length within leg reach)", () => {
    const shot = walkShot("father", 900, 80);
    const a = evaluateShot(shot, 0).actors[0]!;
    const L = legLength(a.body);
    for (let f = 0; f <= 80; f++) {
      const s = evaluateShot(shot, f).actors[0]!;
      expect(Math.abs(s.pose.feet.near.x - s.pose.feet.far.x)).toBeLessThan(L * 1.25);
    }
  });
});

describe("continuity", () => {
  it("no joint jumps more than a plausible per-frame distance across clip boundaries", () => {
    const shot: ShotSpec = {
      id: "t-cont",
      environment: "LivingRoom",
      start: 0,
      end: 220,
      actors: [
        {
          id: "a",
          kind: "father",
          x: 100,
          facing: 1,
          clips: [
            { motion: "walk", start: 0, end: 60, params: { toX: 500 } },
            { motion: "stop", start: 60, end: 70 },
            { motion: "kneel", start: 70, end: 112 },
            { motion: "reach", start: 112, end: 130, params: { hand: "both", target: { kind: "point", x: 700, y: 1250 } } },
            { motion: "idle", start: 130, end: 160, params: { head: 0.3 } },
          ],
        },
      ],
    };
    let prev = jointPoints(evaluateShot(shot, 0).actors[0]!.joints);
    for (let f = 1; f < 200; f++) {
      const cur = jointPoints(evaluateShot(shot, f).actors[0]!.joints);
      for (const k of Object.keys(cur)) {
        const jump = dist(prev[k]!, cur[k]!);
        expect(jump, `${k} jumped ${jump.toFixed(1)}px at frame ${f}`).toBeLessThan(40);
      }
      prev = cur;
    }
  });
});

describe("kneel", () => {
  it("ends with back knee on the ground, toes on the ground, front foot planted", () => {
    const shot: ShotSpec = {
      id: "t-kneel",
      environment: "LivingRoom",
      start: 0,
      end: 60,
      actors: [{ id: "a", kind: "father", x: 300, facing: 1, clips: [{ motion: "kneel", start: 0, end: 42 }] }],
    };
    const s = evaluateShot(shot, 50).actors[0]!;
    const back = s.joints.legs.near; // default frontLeg = far
    const kneeR = s.body.thighW[1] * 0.5;
    expect(Math.abs(back.knee.y - (s.groundY - kneeR))).toBeLessThan(2);
    expect(Math.abs(toeTip(s.body, s.pose.feet.near, 1).y - s.groundY)).toBeLessThan(1);
    expect(s.pose.feet.far.y).toBeCloseTo(s.groundY - s.body.ankleH, 6);
    expect(s.joints.legs.near.reached && s.joints.legs.far.reached).toBe(true);
  });
});

describe("determinism", () => {
  it("same spec + frame always yields identical state", () => {
    const shot = walkShot("child", 600, 50);
    const a = JSON.stringify(evaluateShot(shot, 23).actors[0]!.joints);
    const b = JSON.stringify(evaluateShot(structuredClone(shot), 23).actors[0]!.joints);
    expect(a).toBe(b);
  });
});
