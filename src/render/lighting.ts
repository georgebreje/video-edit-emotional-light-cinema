import { Vec, clamp01 } from "../core/math";
import { EnvLayout } from "../env/layouts";
import { ActorState } from "../scene/evaluate";
import { CharacterShade } from "./Character";

/**
 * Character shading from the environment's physical lights: the key direction is the
 * intensity- and distance-weighted average of the lights; warmth follows how much light arrives.
 * Background-depth actors are lit by the environment's background key.
 */
export const shadeFor = (a: ActorState, env: EnvLayout, lights: Record<string, number>): CharacterShade => {
  const c = { x: a.joints.pelvis.x, y: a.joints.pelvis.y - a.body.height * 0.25 };
  if (a.spec.depth === "background") {
    return { key: env.keyBackground ?? env.key, warmth: 0.85, shadow: 0.7 };
  }
  let wx = 0;
  let wy = 0;
  let wsum = 0;
  for (const [id, l] of Object.entries(env.lights)) {
    if (l.kind === "pool") continue;
    const I = lights[id] ?? 0;
    if (I <= 0) continue;
    const pos: Vec = l.kind === "spill" ? { x: l.x, y: l.y - 300 } : { x: l.x, y: l.y };
    const d = Math.hypot(pos.x - c.x, pos.y - c.y);
    const w = (I * (l.color === "cool" ? 0.3 : 1)) / (1 + (d / 520) ** 2);
    wx += pos.x * w;
    wy += pos.y * w;
    wsum += w;
  }
  if (wsum <= 1e-6) return { key: env.key, warmth: 0.2, shadow: 0.9 };
  return {
    key: { x: wx / wsum, y: wy / wsum },
    warmth: clamp01(0.25 + wsum * 0.9),
    shadow: clamp01(0.95 - wsum * 0.25),
  };
};
