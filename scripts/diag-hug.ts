// Diagnostic: print hug geometry (positions, reach distances) for the benchmark at a frame.
import film from "../src/fixtures/benchmark.film.json";
import { dist } from "../src/core/math";
import { evaluateShot } from "../src/scene/evaluate";
import { anchorPoint } from "../src/rig/solve";
import { FilmSpec } from "../src/scene/spec";

const spec = film as unknown as FilmSpec;
const frame = Number(process.argv[2] ?? 410);
const shot = spec.shots.find((s) => frame >= s.start && frame < s.end)!;
const st = evaluateShot(shot, frame);
const fmt = (p: { x: number; y: number }) => `(${p.x.toFixed(0)},${p.y.toFixed(0)})`;
for (const a of st.actors) {
  const j = a.joints;
  console.log(`${a.spec.id}: pelvis${fmt(j.pelvis)} chest${fmt(j.chest)} shoulder${fmt(j.shoulder)} head${fmt(j.headCenter)}`);
  console.log(`   anchors: chestFront${fmt(anchorPoint(j, "chestFront"))} back${fmt(anchorPoint(j, "back"))} upperBack${fmt(anchorPoint(j, "upperBack"))} neckBack${fmt(anchorPoint(j, "neckBack"))}`);
  const armLen = a.body.upperArm + a.body.forearm;
  for (const side of ["near", "far"] as const) {
    const arm = j.arms[side];
    console.log(`   ${side} arm: wrist${fmt(arm.wrist)} reached=${arm.reached} armLen=${armLen.toFixed(0)} shoulder→wrist=${dist(arm.shoulder, arm.wrist).toFixed(0)}`);
  }
}
for (const p of st.props) console.log(`prop ${p.spec.id}: bottom${fmt(p.bottom)} held=${p.held}`);
