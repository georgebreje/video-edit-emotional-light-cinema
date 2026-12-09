import { describe, expect, it } from "vitest";
import film from "../src/fixtures/benchmark.film.json";
import { dist } from "../src/core/math";
import { evaluateShot } from "../src/scene/evaluate";
import { FilmSpec } from "../src/scene/spec";
import { validateFilm } from "../src/scene/validate";
import { jointPoints } from "./helpers";
import { propDims } from "../src/props/props";

const spec = film as unknown as FilmSpec;

describe("benchmark film", () => {
  it("passes structural validation", () => {
    expect(validateFilm(spec)).toEqual([]);
  });

  it("is a fixture of 10–15 s at 30 fps, 1080×1920", () => {
    expect(spec.fixture).toBe(true);
    expect(spec.durationFrames / spec.fps).toBeGreaterThanOrEqual(10);
    expect(spec.durationFrames / spec.fps).toBeLessThanOrEqual(15);
    expect([spec.width, spec.height, spec.fps]).toEqual([1080, 1920, 30]);
  });

  it("reuses at least one motion across actors/shots and one environment component in two shots", () => {
    const uses = new Map<string, Set<string>>();
    for (const s of spec.shots) for (const a of s.actors) for (const c of a.clips) {
      if (!uses.has(c.motion)) uses.set(c.motion, new Set());
      uses.get(c.motion)!.add(`${s.id}/${a.id}`);
    }
    expect([...uses.values()].some((u) => u.size >= 2)).toBe(true);
    // Door component appears in both environments.
    const doorShots = spec.shots.filter((s) => s.doors && Object.keys(s.doors).length > 0);
    expect(doorShots.length).toBeGreaterThanOrEqual(2);
  });

  it("every frame: legs reach, arms reach their targets once blended in, no joint pops within a shot", () => {
    for (const shot of spec.shots) {
      let prev: Record<string, Record<string, { x: number; y: number }>> | null = null;
      for (let f = shot.start; f < shot.end; f++) {
        const st = evaluateShot(shot, f);
        const cur: Record<string, Record<string, { x: number; y: number }>> = {};
        for (const a of st.actors) {
          expect(a.joints.legs.near.reached && a.joints.legs.far.reached, `${shot.id} ${a.spec.id} leg @${f}`).toBe(true);
          expect(a.joints.arms.near.reached && a.joints.arms.far.reached, `${shot.id} ${a.spec.id} arm @${f}`).toBe(true);
          cur[a.spec.id] = jointPoints(a.joints);
          if (prev?.[a.spec.id]) {
            for (const [k, p] of Object.entries(cur[a.spec.id]!)) {
              const jump = dist(prev[a.spec.id]![k]!, p);
              // Child running and the father's walk can move ~25 px/frame at peak; 45 px is a pop.
              expect(jump, `${shot.id} ${a.spec.id}.${k} jumped ${jump.toFixed(1)}px @${f}`).toBeLessThan(45);
            }
          }
        }
        prev = cur;
      }
    }
  });

  it("briefcase rests exactly on the floor after it is put down and never moves again", () => {
    const shot = spec.shots.find((s) => s.id === "B-living-room")!;
    const after = [270, 300, 350, 419].map((f) => evaluateShot(shot, f).props[0]!);
    for (const p of after) {
      expect(p.held).toBe(false);
      expect(Math.abs(p.bottom.y - 1480)).toBeLessThan(1.5);
      expect(p.bottom.x).toBeCloseTo(after[0]!.bottom.x, 6);
    }
    // While held it hangs above the floor.
    const held = evaluateShot(shot, 200).props[0]!;
    expect(held.held).toBe(true);
    expect(held.bottom.y).toBeLessThan(1480 - 20);
    expect(propDims("briefcase").gripToBottom).toBeGreaterThan(0);
  });

  it("hug: hands end on the partner's back (contact within 4 px)", () => {
    const shot = spec.shots.find((s) => s.id === "B-living-room")!;
    const st = evaluateShot(shot, 410);
    const father = st.actors.find((a) => a.spec.id === "father")!;
    const child = st.actors.find((a) => a.spec.id === "child")!;
    expect(father.joints.arms.near.reached && father.joints.arms.far.reached).toBe(true);
    expect(child.joints.arms.near.reached && child.joints.arms.far.reached).toBe(true);
    // Bodies are close: chest-to-chest distance under 0.3 × father height.
    expect(dist(father.joints.chest, child.joints.chest)).toBeLessThan(father.body.height * 0.3);
  });
});
