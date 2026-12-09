import { Key, Vec, sampleKeys, EASINGS, progress, lerp } from "../core/math";
import { ENVIRONMENTS, EnvLayout, doorGeometry } from "../env/layouts";
import { MOTIONS, evaluateMotion } from "../motion/motions";
import { MotionWorld } from "../motion/types";
import { propDims } from "../props/props";
import { Body, FATHER_HEIGHT, makeBody } from "../rig/bodies";
import { Pose, Side, restPose } from "../rig/pose";
import { BodyJoints, Joints, WorldLookup, solveArms, solveBody } from "../rig/solve";
import { ActorSpec, CameraKey, ClipSpec, PropSpec, ShotSpec } from "./spec";

export interface ActorState {
  spec: ActorSpec;
  body: Body;
  groundY: number;
  pose: Pose;
  joints: Joints;
}
export interface PropState {
  spec: PropSpec;
  /** Bottom-centre of the prop, world space. */
  bottom: Vec;
  held: boolean;
  depth: "near" | "far";
}
export interface DoorState {
  id: string;
  open: number;
  geom: ReturnType<typeof doorGeometry>;
}
export interface ShotState {
  shot: ShotSpec;
  env: EnvLayout;
  frame: number;
  actors: ActorState[];
  props: PropState[];
  doors: Record<string, DoorState>;
  lights: Record<string, number>;
  camera: { zoom: number; cx: number; cy: number };
  exposure: number;
}

export const envFor = (shot: ShotSpec): EnvLayout => {
  const env = ENVIRONMENTS[shot.environment];
  if (!env) throw new Error(`Shot ${shot.id}: unknown environment '${shot.environment}'`);
  return env;
};

export const actorBody = (a: ActorSpec): Body => makeBody(a.kind, FATHER_HEIGHT * (a.depthScale ?? 1));
export const actorGround = (a: ActorSpec, env: EnvLayout): number =>
  a.depth === "background" ? env.wallBaseY : env.groundY;

const doorOpenAt = (shot: ShotSpec, door: string, frame: number): number =>
  sampleKeys((shot.doors?.[door] ?? []) as Key[], frame, 0);

export const doorStateAt = (shot: ShotSpec, env: EnvLayout, id: string, frame: number): DoorState => {
  const layout = env.doors[id];
  if (!layout) throw new Error(`Shot ${shot.id}: environment ${env.name} has no door '${id}'`);
  const open = doorOpenAt(shot, id, frame);
  return { id, open, geom: doorGeometry(layout, open) };
};

const motionWorld = (shot: ShotSpec, env: EnvLayout): MotionWorld => ({
  doorHandleAt: (door, frame) => doorStateAt(shot, env, door, frame).geom.handle,
  propGripToBottom: (prop) => {
    const p = shot.props?.find((x) => x.id === prop);
    if (!p) throw new Error(`Shot ${shot.id}: unknown prop '${prop}'`);
    return propDims(p.kind).gripToBottom;
  },
});

// ---- per-actor sequencing with memoised clip end poses ----
const endPoseCache = new WeakMap<ClipSpec, Pose>();

const sortedClips = (a: ActorSpec): ClipSpec[] => [...a.clips].sort((x, y) => x.start - y.start);

export const actorPoseAt = (shot: ShotSpec, env: EnvLayout, a: ActorSpec, frame: number): Pose => {
  const body = actorBody(a);
  const groundY = actorGround(a, env);
  const world = motionWorld(shot, env);
  let pose = restPose(body, a.x, groundY, a.facing);
  for (const clip of sortedClips(a)) {
    if (frame < clip.start) break;
    const dur = clip.end - clip.start;
    const ctx = { actor: a.id, body, start: pose, groundY, world, rawParams: clip.params };
    if (frame < clip.end) {
      return evaluateMotion(clip.motion, { ...ctx, t: frame - clip.start, dur, frame });
    }
    let end = endPoseCache.get(clip);
    if (!end) {
      end = evaluateMotion(clip.motion, { ...ctx, t: dur, dur, frame: clip.end });
      endPoseCache.set(clip, end);
    }
    pose = end;
  }
  return pose;
};

// ---- props ----
interface Release {
  frame: number;
  actor: string;
  hand: Side;
}
const releaseOf = (shot: ShotSpec, prop: string): Release | undefined => {
  for (const a of shot.actors) {
    for (const c of a.clips) {
      if (c.motion !== "putDown") continue;
      const p = MOTIONS.putDown.parse(c.params);
      if (p.prop !== prop) continue;
      return { frame: c.start + Math.round(p.releaseAt * (c.end - c.start)), actor: a.id, hand: p.hand };
    }
  }
  return undefined;
};

const heldBottom = (j: Joints, hand: Side, prop: PropSpec): Vec => {
  const w = j.arms[hand].wrist;
  return { x: w.x, y: w.y + j.body.handR * 0.6 + propDims(prop.kind).gripToBottom };
};

/** Deterministic, subtle breathing. Children breathe faster; each actor has a fixed phase. */
const BREATH: Record<string, { period: number; phase: number }> = {
  father: { period: 120, phase: 0 },
  mother: { period: 110, phase: 37 },
  child: { period: 84, phase: 71 },
};
export const breathAt = (a: ActorSpec, frame: number): number => {
  const b = BREATH[a.kind] ?? { period: 110, phase: 0 };
  return 0.006 * Math.sin((2 * Math.PI * (frame + b.phase)) / b.period);
};

// ---- whole-shot evaluation ----
const actorsCache = new WeakMap<ShotSpec, Map<number, ActorState[]>>();

const evaluateActors = (shot: ShotSpec, env: EnvLayout, frame: number, restingProps: PropState[]): ActorState[] => {
  const cacheable = restingProps.length === 0;
  let byFrame = actorsCache.get(shot);
  if (!byFrame) {
    byFrame = new Map();
    actorsCache.set(shot, byFrame);
  }
  if (cacheable) {
    const hit = byFrame.get(frame);
    if (hit) return hit;
  }
  const poses = shot.actors.map((a) => actorPoseAt(shot, env, a, frame));
  const bodies: BodyJoints[] = shot.actors.map((a, i) =>
    solveBody(a.id, actorBody(a), poses[i]!, breathAt(a, frame)),
  );
  const lookup: WorldLookup = {
    body: (id) => bodies.find((b) => b.actor === id),
    doorHandle: (door) => doorStateAt(shot, env, door, frame).geom.handle,
    propGrip: (prop) => {
      const p = restingProps.find((x) => x.spec.id === prop);
      if (!p) return undefined;
      return { x: p.bottom.x, y: p.bottom.y - propDims(p.spec.kind).gripToBottom };
    },
  };
  const result = shot.actors.map((a, i) => ({
    spec: a,
    body: actorBody(a),
    groundY: actorGround(a, env),
    pose: poses[i]!,
    joints: solveArms(bodies[i]!, poses[i]!, lookup),
  }));
  if (cacheable) byFrame.set(frame, result);
  return result;
};

const propStates = (shot: ShotSpec, env: EnvLayout, frame: number, actors: ActorState[]): PropState[] =>
  (shot.props ?? []).map((p) => {
    const rel = releaseOf(shot, p.id);
    if (p.heldBy && (!rel || frame < rel.frame)) {
      const holder = actors.find((a) => a.spec.id === p.heldBy!.actor);
      if (!holder) throw new Error(`Prop ${p.id}: holder '${p.heldBy.actor}' not in shot`);
      return { spec: p, bottom: heldBottom(holder.joints, p.heldBy.hand, p), held: true, depth: p.heldBy.hand };
    }
    if (p.heldBy && rel) {
      const atRelease = evaluateActors(shot, env, rel.frame, []);
      const holder = atRelease.find((a) => a.spec.id === rel.actor)!;
      return { spec: p, bottom: heldBottom(holder.joints, rel.hand, p), held: false, depth: rel.hand };
    }
    if (p.restX === undefined) throw new Error(`Prop ${p.id}: needs heldBy or restX`);
    return { spec: p, bottom: { x: p.restX, y: env.groundY }, held: false, depth: p.depth ?? "near" };
  });

const sampleCamera = (keys: readonly CameraKey[] | undefined, frame: number) => {
  if (!keys || keys.length === 0) return { zoom: 1, cx: 540, cy: 960 };
  const first = keys[0]!;
  if (frame <= first.frame) return { zoom: first.zoom, cx: first.cx, cy: first.cy };
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i]!;
    const p = keys[i - 1]!;
    if (frame <= k.frame) {
      const t = EASINGS.inOutSine(progress(frame, p.frame, k.frame));
      return { zoom: lerp(p.zoom, k.zoom, t), cx: lerp(p.cx, k.cx, t), cy: lerp(p.cy, k.cy, t) };
    }
  }
  const last = keys[keys.length - 1]!;
  return { zoom: last.zoom, cx: last.cx, cy: last.cy };
};

export const evaluateShot = (shot: ShotSpec, frame: number): ShotState => {
  const env = envFor(shot);
  const doors: Record<string, DoorState> = {};
  for (const id of Object.keys(env.doors)) doors[id] = doorStateAt(shot, env, id, frame);

  // Props resting before this frame are fixed; resolve them first so hands can target them.
  const prelim = evaluateActors(shot, env, frame, []);
  const props = propStates(shot, env, frame, prelim);
  const resting = props.filter((p) => !p.held);
  const actors = resting.length > 0 ? evaluateActors(shot, env, frame, resting) : prelim;

  const lights: Record<string, number> = {};
  for (const [id, l] of Object.entries(env.lights)) {
    const mult = sampleKeys((shot.lights?.[id] ?? []) as Key[], frame, 1);
    const doorGap = l.door ? Math.min(1, (doors[l.door]?.geom.gap ?? 0) * 1.6) : 1;
    lights[id] = l.intensity * mult * doorGap;
  }
  return {
    shot,
    env,
    frame,
    actors,
    props,
    doors,
    lights,
    camera: sampleCamera(shot.camera, frame),
    exposure: sampleKeys((shot.exposure ?? []) as Key[], frame, 1),
  };
};

export const shotAt = <S extends { shots: ShotSpec[] }>(film: S, frame: number): ShotSpec | undefined =>
  film.shots.find((s) => frame >= s.start && frame < s.end);
