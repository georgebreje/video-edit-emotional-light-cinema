import {
  EASINGS,
  EasingName,
  clamp01,
  easeInOutCubic,
  easeInOutSine,
  lerp,
  progress,
  smoothstep,
} from "../core/math";
import { Body, legLength, standHipHeight } from "../rig/bodies";
import {
  AnchorName,
  ArmPose,
  FootPose,
  Pose,
  REST_ARM_FAR,
  REST_ARM_NEAR,
  Side,
  TargetRef,
  blendArm,
  fk,
} from "../rig/pose";
import { Motion, MotionContext, asObject, num, str } from "./types";

const SIDE_VALUES: readonly Side[] = ["near", "far"];
const EASE_VALUES = Object.keys(EASINGS) as EasingName[];
const ANCHORS: readonly AnchorName[] = [
  "chestFront", "back", "upperBack", "neckBack", "shoulder", "kneeTopFront", "headBack",
];

const parseTarget = (raw: unknown, motion: string): TargetRef => {
  const o = asObject(raw, motion);
  const kind = str(o, "kind", motion, ["point", "anchor", "door", "prop"] as const);
  switch (kind) {
    case "point":
      return { kind, x: num(o, "x", motion), y: num(o, "y", motion) };
    case "anchor":
      return {
        kind,
        actor: str(o, "actor", motion, null),
        anchor: str(o, "anchor", motion, ANCHORS),
        dx: num(o, "dx", motion, 0),
        dy: num(o, "dy", motion, 0),
      };
    case "door":
      return { kind, door: str(o, "door", motion, null) };
    case "prop":
      return { kind, prop: str(o, "prop", motion, null) };
  }
};

/** Keep hip→ankle within reach by lowering the pelvis only as much as needed. */
const keepFeetReachable = (body: Body, pelvis: { x: number; y: number }, feet: FootPose[]): number => {
  const reach = legLength(body) * 0.995;
  let y = pelvis.y;
  for (const f of feet) {
    const dx = f.x - pelvis.x;
    if (Math.abs(dx) < reach) {
      y = Math.max(y, f.y - Math.sqrt(reach * reach - dx * dx));
    }
  }
  return y;
};

/** Lowest ankle y for which neither toe nor heel of a pitched foot dips below the floor. */
const aboveGround = (body: Body, pitch: number, groundY: number): number => {
  const lx = body.footLen * 0.78;
  const hx = -body.footLen * 0.2;
  const ly = body.ankleH;
  const toe = lx * Math.sin(pitch) + ly * Math.cos(pitch);
  const heel = hx * Math.sin(pitch) + ly * Math.cos(pitch);
  return groundY - Math.max(toe, heel);
};

const withArm = (pose: Pose, side: Side, arm: ArmPose): Pose => ({
  ...pose,
  arms: { ...pose.arms, [side]: arm },
});

// ---------------------------------------------------------------- idle
interface IdleParams { lean?: number; head?: number; ease: number }
export const idle: Motion<IdleParams> = {
  name: "idle",
  description: "Hold weight; optionally settle into a new lean/head tilt. Breathing is applied globally at render.",
  parse: (raw) => {
    const o = asObject(raw, "idle");
    return {
      lean: o.lean === undefined ? undefined : num(o, "lean", "idle"),
      head: o.head === undefined ? undefined : num(o, "head", "idle"),
      ease: num(o, "ease", "idle", 24),
    };
  },
  evaluate: ({ start, params, t }) => {
    const w = easeInOutSine(progress(t, 0, params.ease));
    return {
      ...start,
      lean: params.lean === undefined ? start.lean : lerp(start.lean, params.lean, w),
      head: params.head === undefined ? start.head : lerp(start.head, params.head, w),
    };
  },
};

// ---------------------------------------------------------------- walk
interface WalkParams { toX: number; stride: number; carry?: Side; ease: EasingName; armSwing: number }
interface Step { foot: Side; d0: number; d1: number; to: number }

const planSteps = (D: number, s: number, n: number, r: number, firstFoot: Side): Step[] => {
  const other = (f: Side): Side => (f === "near" ? "far" : "near");
  const steps: Step[] = [];
  let foot = firstFoot;
  for (let i = 1; i <= n; i++) {
    steps.push({ foot, d0: Math.max(0, (i - 1.5) * s), d1: (i - 0.6) * s, to: i * s + r });
    foot = other(foot);
  }
  // Closing step: trailing foot comes alongside as the body stops.
  steps.push({ foot, d0: Math.max(0, D - 0.5 * s), d1: D, to: D - r });
  return steps;
};

export const walk: Motion<WalkParams> = {
  name: "walk",
  description:
    "Distance-parametrised walk to toX. Feet are planted in world space (no sliding at any speed); cadence follows ground speed.",
  parse: (raw) => {
    const o = asObject(raw, "walk");
    return {
      toX: num(o, "toX", "walk"),
      stride: num(o, "stride", "walk", 0.62),
      carry: o.carry === undefined ? undefined : str(o, "carry", "walk", SIDE_VALUES),
      ease: str(o, "ease", "walk", EASE_VALUES, "inOutSine"),
      armSwing: num(o, "armSwing", "walk", 0.32),
    };
  },
  evaluate: ({ start, body, params, t, dur, groundY }) => {
    const f = start.facing;
    const D = (params.toX - start.pelvis.x) * f;
    if (D < -0.5) throw new Error(`walk: target is behind the actor (facing ${f}); author a turn instead of flipping`);
    if (D < 1) return start;
    const L = legLength(body);
    const n = Math.max(1, Math.round(D / (params.stride * L)));
    const s = D / n;
    const d = D * EASINGS[params.ease](t / dur);
    const r = body.footLen * 0.14;
    const ankleY = groundY - body.ankleH;

    const local = (x: number) => (x - start.pelvis.x) * f;
    const nearFront = local(start.feet.near.x) >= local(start.feet.far.x);
    const steps = planSteps(D, s, n, r, nearFront ? "far" : "near");

    const footAt = (side: Side): FootPose => {
      const s0 = start.feet[side];
      let fromX = local(s0.x);
      let fromY = s0.y;
      let fromPitch = s0.pitch;
      for (const st of steps) {
        if (st.foot !== side) continue;
        if (d < st.d0) break;
        if (d >= st.d1) {
          fromX = st.to;
          fromY = ankleY;
          fromPitch = 0;
          continue;
        }
        const u = (d - st.d0) / (st.d1 - st.d0);
        const span = Math.abs(st.to - fromX);
        const lift = L * 0.075 * Math.min(1, span / s);
        const x = lerp(fromX, st.to, smoothstep(u));
        const y = lerp(fromY, ankleY, smoothstep(u)) - lift * Math.sin(Math.PI * u);
        const pitch = lerp(fromPitch, 0, u) + 0.32 * Math.sin(Math.PI * u) * (u < 0.55 ? 1 : -0.5);
        return { x: start.pelvis.x + f * x, y: Math.min(y, aboveGround(body, pitch, groundY)), pitch };
      }
      return { x: start.pelvis.x + f * fromX, y: fromY, pitch: fromPitch };
    };
    const near = footAt("near");
    const far = footAt("far");

    // Gait envelope: 0 at standstill, 1 in steady stride.
    const env = smoothstep(Math.min(d, D - d) / (0.7 * s));
    const base = groundY - standHipHeight(body);
    const bob = L * 0.012 * Math.cos((2 * Math.PI * (d - 0.4 * s)) / s);
    const dip = L * 0.02;
    // Starts exactly at the start height (env=0), ends exactly at standing height.
    const pelvis = {
      x: start.pelvis.x + f * d,
      y: lerp(start.pelvis.y, base, smoothstep(d / D)) + (dip + bob) * env,
    };
    pelvis.y = keepFeetReachable(body, pelvis, [near, far]);

    // Arms swing opposite to the legs, proportional to leg offset (no free-running oscillator).
    const legOffset = (foot: FootPose) => (local(foot.x) - d) / s;
    const swing = (side: Side, opposite: FootPose): ArmPose => {
      const carrying = params.carry === side;
      const amp = carrying ? params.armSwing * 0.15 : params.armSwing;
      const a = amp * legOffset(opposite);
      return carrying ? fk(0.04 + a, 0.05) : fk(0.04 + a, 0.16 + 0.22 * Math.max(0, a));
    };
    const armW = smoothstep(Math.min(d, D - d) / (0.6 * s));
    const restLean = lerp(start.lean, 0.03, progress(t, 0, dur));
    return {
      facing: f,
      pelvis,
      lean: lerp(restLean, 0.07, env),
      head: lerp(start.head, 0.04, progress(t, 0, dur)),
      feet: { near, far },
      arms: {
        near: blendArm(start.arms.near, swing("near", far), armW),
        far: blendArm(start.arms.far, swing("far", near), armW),
      },
    };
  },
};

// ---------------------------------------------------------------- stop (settle)
interface StopParams { dip: number; follow: number }
export const stop: Motion<StopParams> = {
  name: "stop",
  description: "Weight settle after a walk: small pelvis dip and torso follow-through, feet planted.",
  parse: (raw) => {
    const o = asObject(raw, "stop");
    return { dip: num(o, "dip", "stop", 0.018), follow: num(o, "follow", "stop", 0.035) };
  },
  evaluate: ({ start, body, params, t, dur }) => {
    const u = progress(t, 0, dur);
    const bump = Math.sin(Math.PI * u) * (1 - 0.35 * u);
    return {
      ...start,
      pelvis: { x: start.pelvis.x, y: start.pelvis.y + legLength(body) * params.dip * bump },
      lean: start.lean + params.follow * Math.sin(Math.PI * u),
    };
  },
};

// ---------------------------------------------------------------- kneel
interface KneelParams { frontLeg: Side; shift: number; restHand: boolean }

/** Pitch at which a foot whose ankle is at ankleY touches the ground with its toe. */
const tuckedPitch = (body: Body, ankleY: number, groundY: number): number => {
  const lx = body.footLen * 0.78;
  const ly = body.ankleH;
  let lo = 0;
  let hi = 1.5;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    const toeY = ankleY + lx * Math.sin(m) + ly * Math.cos(m);
    if (toeY < groundY) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
};

export const kneelGeometry = (body: Body, start: Pose, groundY: number, params: KneelParams) => {
  const f = start.facing;
  const backLeg: Side = params.frontLeg === "near" ? "far" : "near";
  const kneeR = body.thighW[1] * 0.5;
  const hipH = body.thigh * 0.94 + kneeR;
  const pelvis = { x: start.pelvis.x + f * params.shift * body.height, y: groundY - hipH };
  const frontAnkle = { x: pelvis.x + f * body.thigh * 0.82, y: groundY - body.ankleH };
  const dy = hipH - kneeR;
  const dx = Math.sqrt(Math.max(0, body.thigh * body.thigh - dy * dy));
  const knee = { x: pelvis.x - f * dx, y: groundY - kneeR };
  const beta = 0.2;
  const backAnkle = {
    x: knee.x - f * body.shin * Math.cos(beta),
    y: knee.y - body.shin * Math.sin(beta),
  };
  const pitch = tuckedPitch(body, backAnkle.y, groundY);
  const lx = body.footLen * 0.78;
  const ly = body.ankleH;
  const toe = {
    x: backAnkle.x + f * (lx * Math.cos(pitch) - ly * Math.sin(pitch)),
    y: groundY,
  };
  return { f, backLeg, pelvis, frontAnkle, knee, backAnkle, pitch, toe, lx, ly };
};

export const kneel: Motion<KneelParams> = {
  name: "kneel",
  description:
    "Step the front leg forward, slide the back leg back onto tucked toes and lower onto one knee; optional hand rests on the front knee.",
  parse: (raw) => {
    const o = asObject(raw, "kneel");
    return {
      frontLeg: str(o, "frontLeg", "kneel", SIDE_VALUES, "far"),
      shift: num(o, "shift", "kneel", 0.05),
      restHand: o.restHand === undefined ? true : Boolean(o.restHand),
    };
  },
  evaluate: ({ actor, start, body, params, t, dur, groundY }) => {
    const g = kneelGeometry(body, start, groundY, params);
    const { f } = g;
    const u = progress(t, 0, dur);
    const front = params.frontLeg;
    const back = g.backLeg;

    // 1) front foot steps forward (0.05–0.42)
    const fs = progress(u, 0.05, 0.42);
    const fStart = start.feet[front];
    const fSpan = Math.abs(g.frontAnkle.x - fStart.x);
    const frontFoot: FootPose = {
      x: lerp(fStart.x, g.frontAnkle.x, smoothstep(fs)),
      y: lerp(fStart.y, g.frontAnkle.y, smoothstep(fs)) - Math.min(fSpan, body.height * 0.06) * 0.5 * Math.sin(Math.PI * fs),
      pitch: lerp(fStart.pitch, 0, fs) + 0.25 * Math.sin(Math.PI * fs),
    };

    // 2) back foot slides back to a flat position whose toe matches the final toe (0.32–0.62),
    //    then pivots about the toe into the tucked kneel (0.55–1).
    const bStart = start.feet[back];
    const flat = { x: g.toe.x - f * g.lx, y: groundY - g.ly };
    const bs = progress(u, 0.32, 0.62);
    // Pivot begins exactly when the slide ends, so the two phases meet with no jump.
    const pv = smoothstep(progress(u, 0.62, 0.98));
    const pitch = g.pitch * pv;
    const pivot = {
      x: g.toe.x - f * (g.lx * Math.cos(pitch) - g.ly * Math.sin(pitch)),
      y: g.toe.y - (g.lx * Math.sin(pitch) + g.ly * Math.cos(pitch)),
    };
    const slid = {
      x: lerp(bStart.x, flat.x, smoothstep(bs)),
      y: lerp(bStart.y, flat.y, smoothstep(bs)) - body.height * 0.025 * Math.sin(Math.PI * bs),
    };
    const backFoot: FootPose = pv > 0
      ? { x: pivot.x, y: pivot.y, pitch }
      : { x: slid.x, y: slid.y, pitch: lerp(bStart.pitch, 0, bs) };

    // 3) pelvis: weight shift forward over the stepping foot, then lower (0.3–0.97)
    const lower = easeInOutCubic(progress(u, 0.3, 0.97));
    const shiftW = smoothstep(progress(u, 0.0, 0.45));
    const midX = lerp(start.pelvis.x, g.pelvis.x, shiftW);
    const pelvis = {
      x: lerp(midX, g.pelvis.x, lower),
      y: lerp(start.pelvis.y, g.pelvis.y, lower),
    };
    const feet = { [front]: frontFoot, [back]: backFoot } as { near: FootPose; far: FootPose };
    pelvis.y = keepFeetReachable(body, pelvis, [feet.near, feet.far]);

    const lean = lerp(start.lean, 0.05, lower) + 0.14 * Math.sin(Math.PI * progress(u, 0.1, 0.95));
    const head = lerp(start.head, 0.1, lower);

    const handW = smoothstep(progress(u, 0.55, 1));
    const kneeTarget: ArmPose = {
      mode: "target",
      target: { kind: "anchor", actor, anchor: "kneeTopFront", dx: -body.height * 0.012, dy: 0 },
    };
    // The hand nearer the camera rests on the knee only if that knee is the near leg; otherwise both relax.
    const nearArm = params.restHand && front === "near" ? kneeTarget : fk(0.22, 0.55);
    const farArm = params.restHand && front === "far" ? kneeTarget : fk(0.18, 0.5);
    return {
      facing: f,
      pelvis,
      lean,
      head,
      feet,
      arms: {
        near: blendArm(start.arms.near, nearArm, handW),
        far: blendArm(start.arms.far, farArm, handW),
      },
    };
  },
};

// ---------------------------------------------------------------- reach
interface ReachParams { hand: Side | "both"; target: TargetRef; targetFar?: TargetRef; lean: number; ease: EasingName }
export const reach: Motion<ReachParams> = {
  name: "reach",
  description: "IK one or both hands to a point, anchor, door handle or prop; torso leans toward it.",
  parse: (raw) => {
    const o = asObject(raw, "reach");
    return {
      hand: str(o, "hand", "reach", ["near", "far", "both"] as const, "near"),
      target: parseTarget(o.target, "reach"),
      targetFar: o.targetFar === undefined ? undefined : parseTarget(o.targetFar, "reach"),
      lean: num(o, "lean", "reach", 0.06),
      ease: str(o, "ease", "reach", EASE_VALUES, "inOutSine"),
    };
  },
  evaluate: ({ start, params, t, dur }) => {
    const w = EASINGS[params.ease](t / dur);
    const tgt: ArmPose = { mode: "target", target: params.target };
    const tgtFar: ArmPose = { mode: "target", target: params.targetFar ?? params.target };
    let pose: Pose = { ...start, lean: start.lean + params.lean * w };
    if (params.hand !== "far") pose = withArm(pose, "near", blendArm(start.arms.near, tgt, w));
    if (params.hand !== "near") pose = withArm(pose, "far", blendArm(start.arms.far, tgtFar, w));
    return pose;
  },
};

// ---------------------------------------------------------------- hug
interface HugParams {
  near: TargetRef; far: TargetRef; lean: number; head: number; blend: number; sway: number; pelvisDx: number;
}
export const hug: Motion<HugParams> = {
  name: "hug",
  description: "Wrap both arms to partner anchors, lean in, rest the head; slow shared sway while holding.",
  parse: (raw) => {
    const o = asObject(raw, "hug");
    return {
      near: parseTarget(o.near, "hug"),
      far: parseTarget(o.far, "hug"),
      lean: num(o, "lean", "hug", 0.14),
      head: num(o, "head", "hug", 0.3),
      blend: num(o, "blend", "hug", 24),
      sway: num(o, "sway", "hug", 0.012),
      pelvisDx: num(o, "pelvisDx", "hug", 0),
    };
  },
  evaluate: ({ start, params, t, frame }) => {
    const w = easeInOutSine(progress(t, 0, params.blend));
    const hold = smoothstep(progress(t, params.blend * 0.6, params.blend * 2));
    const sway = params.sway * hold * Math.sin((2 * Math.PI * frame) / 150);
    return {
      ...start,
      pelvis: { x: start.pelvis.x + start.facing * params.pelvisDx * w, y: start.pelvis.y },
      lean: lerp(start.lean, params.lean, w) + sway,
      head: lerp(start.head, params.head, w),
      arms: {
        near: blendArm(start.arms.near, { mode: "target", target: params.near }, w),
        far: blendArm(start.arms.far, { mode: "target", target: params.far }, w),
      },
    };
  },
};

// ---------------------------------------------------------------- openDoor
interface OpenDoorParams { door: string; hand: Side; reachEnd: number; releaseAt: number; lean: number }
export const openDoor: Motion<OpenDoorParams> = {
  name: "openDoor",
  description:
    "Hand IKs to the door handle and follows it while the door swings (door motion is the door's own track); releases and relaxes.",
  parse: (raw) => {
    const o = asObject(raw, "openDoor");
    const p = {
      door: str(o, "door", "openDoor", null),
      hand: str(o, "hand", "openDoor", SIDE_VALUES, "near"),
      reachEnd: num(o, "reachEnd", "openDoor", 0.3),
      releaseAt: num(o, "releaseAt", "openDoor", 0.72),
      lean: num(o, "lean", "openDoor", 0.1),
    };
    if (!(p.reachEnd > 0 && p.reachEnd < p.releaseAt && p.releaseAt < 1)) {
      throw new Error("openDoor: require 0 < reachEnd < releaseAt < 1");
    }
    return p;
  },
  evaluate: ({ start, params, t, dur, frame, world }) => {
    const u = progress(t, 0, dur);
    const rest = params.hand === "near" ? REST_ARM_NEAR : REST_ARM_FAR;
    let arm: ArmPose;
    if (u < params.releaseAt) {
      arm = blendArm(start.arms[params.hand], { mode: "target", target: { kind: "door", door: params.door } },
        easeInOutSine(u / params.reachEnd));
    } else {
      const releaseFrame = frame - t + Math.round(params.releaseAt * dur);
      const p = world.doorHandleAt(params.door, releaseFrame);
      arm = blendArm({ mode: "target", target: { kind: "point", x: p.x, y: p.y } }, rest,
        easeInOutSine((u - params.releaseAt) / (1 - params.releaseAt)));
    }
    const push = Math.sin(Math.PI * clamp01(u / (params.releaseAt + 0.1)));
    return withArm({ ...start, lean: start.lean + params.lean * push }, params.hand, arm);
  },
};

// ---------------------------------------------------------------- putDown
interface PutDownParams { prop: string; hand: Side; releaseAt: number; dip: number; bend: number; dx?: number }
export const putDownGeometry = (body: Body, start: Pose, params: PutDownParams, groundY: number, gripToBottom: number) => {
  const handDrop = body.handR * 0.6;
  const x = start.pelvis.x + start.facing * (params.dx ?? body.torso * Math.sin(params.bend) * 0.95);
  return { wrist: { x, y: groundY - gripToBottom - handDrop } };
};

export const putDown: Motion<PutDownParams> = {
  name: "putDown",
  description: "Bend knees and hips, lower a carried prop until it rests on the floor, release, recover.",
  parse: (raw) => {
    const o = asObject(raw, "putDown");
    return {
      prop: str(o, "prop", "putDown", null),
      hand: str(o, "hand", "putDown", SIDE_VALUES, "near"),
      releaseAt: num(o, "releaseAt", "putDown", 0.55),
      dip: num(o, "dip", "putDown", 0.36),
      bend: num(o, "bend", "putDown", 0.8),
      dx: o.dx === undefined ? undefined : num(o, "dx", "putDown"),
    };
  },
  evaluate: ({ start, body, params, t, dur, groundY, world }) => {
    const u = progress(t, 0, dur);
    const rA = params.releaseAt - 0.08;
    const rB = params.releaseAt + 0.06;
    const bend =
      u < rA ? easeInOutSine(u / rA) : u <= rB ? 1 : 1 - easeInOutSine((u - rB) / (1 - rB));
    const { wrist } = putDownGeometry(body, start, params, groundY, world.propGripToBottom(params.prop));
    const target: ArmPose = { mode: "target", target: { kind: "point", x: wrist.x, y: wrist.y } };
    const before = start.arms[params.hand];
    const after = params.hand === "near" ? REST_ARM_NEAR : REST_ARM_FAR;
    const arm = blendArm(u < params.releaseAt ? before : after, target, bend);
    const L = legLength(body);
    const pose: Pose = {
      ...start,
      pelvis: {
        x: start.pelvis.x - start.facing * L * 0.04 * bend,
        y: start.pelvis.y + L * params.dip * bend,
      },
      lean: start.lean + params.bend * bend,
      head: start.head + 0.18 * bend,
    };
    return withArm(pose, params.hand, arm);
  },
};

export const MOTIONS = { idle, walk, stop, kneel, reach, hug, openDoor, putDown } as const;
export type MotionName = keyof typeof MOTIONS;
export const isMotionName = (s: string): s is MotionName => Object.prototype.hasOwnProperty.call(MOTIONS, s);

/** Evaluate a motion from raw JSON params (validated). */
export const evaluateMotion = (name: string, ctx: Omit<MotionContext<unknown>, "params"> & { rawParams: unknown }): Pose => {
  if (!isMotionName(name)) throw new Error(`Unknown motion '${name}'`);
  const m = MOTIONS[name] as Motion<unknown>;
  const params = m.parse(ctx.rawParams);
  return m.evaluate({ ...ctx, params });
};
