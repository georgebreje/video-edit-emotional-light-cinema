import { Vec, add, lerp, lerpAngle, wrapAngle } from "../core/math";
import { solveTwoBone } from "../core/ik";
import { Body } from "./bodies";
import { AnchorName, ArmPose, Facing, FootPose, Pose, Side, TargetRef } from "./pose";

/** Unit vector at `angle` from straight up, rotated toward `facing`. */
const upDir = (angle: number, facing: Facing): Vec => ({
  x: facing * Math.sin(angle),
  y: -Math.cos(angle),
});
/** Unit vector at `angle` from straight down, rotated toward `facing`. */
const downDir = (angle: number, facing: Facing): Vec => ({
  x: facing * Math.sin(angle),
  y: Math.cos(angle),
});

export interface LegJoints {
  hip: Vec;
  knee: Vec;
  ankle: Vec;
  pitch: number;
  reached: boolean;
}
export interface ArmJoints {
  shoulder: Vec;
  elbow: Vec;
  wrist: Vec;
  /** Resolved FK angles (facing-local) — used for blending and continuity tests. */
  angles: { shoulder: number; elbow: number };
  reached: boolean;
}

/** Stage-1 solve: everything except arms. */
export interface BodyJoints {
  actor: string;
  body: Body;
  facing: Facing;
  scale: number;
  pelvis: Vec;
  /** Spine direction angle from vertical (+ forward). */
  lean: number;
  chest: Vec; // top of spine / shoulder line
  neckTop: Vec;
  headCenter: Vec;
  headAngle: number;
  shoulder: Vec;
  legs: { near: LegJoints; far: LegJoints };
}
export interface Joints extends BodyJoints {
  arms: { near: ArmJoints; far: ArmJoints };
}

const solveLeg = (body: Body, hip: Vec, foot: FootPose, facing: Facing): LegJoints => {
  const ankle = { x: foot.x, y: foot.y };
  const ik = solveTwoBone(hip, ankle, body.thigh, body.shin, facing === 1 ? -1 : 1);
  return { hip, knee: ik.mid, ankle: ik.end, pitch: foot.pitch, reached: ik.reached };
};

/**
 * `breath` is a tiny fractional torso extension (≈ ±0.006) applied before arms are solved,
 * so breathing never breaks hand contact.
 */
export const solveBody = (actor: string, body: Body, pose: Pose, breath = 0, scale = 1): BodyJoints => {
  const f = pose.facing;
  const spine = upDir(pose.lean, f);
  const torsoLen = body.torso * (1 + breath);
  const chest = add(pose.pelvis, { x: spine.x * torsoLen, y: spine.y * torsoLen });
  const headAngle = pose.lean + pose.head;
  const neckDir = upDir(pose.lean + pose.head * 0.5, f);
  const neckTop = add(chest, { x: neckDir.x * body.neck, y: neckDir.y * body.neck });
  const headDir = upDir(headAngle, f);
  const headCenter = add(neckTop, { x: headDir.x * body.headRy * 0.92, y: headDir.y * body.headRy * 0.92 });
  // Shoulder joint sits slightly below the top of the spine.
  const shoulder = add(chest, { x: -spine.x * body.torso * 0.07, y: -spine.y * body.torso * 0.07 });
  return {
    actor,
    body,
    facing: f,
    scale,
    pelvis: pose.pelvis,
    lean: pose.lean,
    chest,
    neckTop,
    headCenter,
    headAngle,
    shoulder,
    legs: {
      near: solveLeg(body, pose.pelvis, pose.feet.near, f),
      far: solveLeg(body, pose.pelvis, pose.feet.far, f),
    },
  };
};

/** Point along the spine (0 = pelvis, 1 = chest) pushed forward(+)/backward(−) by `depth` px. */
const spinePoint = (j: BodyJoints, t: number, depth: number): Vec => {
  const along = { x: lerp(j.pelvis.x, j.chest.x, t), y: lerp(j.pelvis.y, j.chest.y, t) };
  const fwd = { x: j.facing * Math.cos(j.lean), y: Math.sin(j.lean) };
  return { x: along.x + fwd.x * depth, y: along.y + fwd.y * depth };
};

export const anchorPoint = (j: BodyJoints, name: AnchorName): Vec => {
  const b = j.body;
  switch (name) {
    case "chestFront":
      return spinePoint(j, 0.72, b.chestDepth * 0.5);
    case "back":
      return spinePoint(j, 0.55, -b.waistDepth * 0.55);
    case "upperBack":
      return spinePoint(j, 0.82, -b.chestDepth * 0.5);
    case "shoulder":
      return j.shoulder;
    case "neckBack": {
      const fwd = { x: j.facing * Math.cos(j.lean), y: Math.sin(j.lean) };
      const mid = { x: lerp(j.chest.x, j.neckTop.x, 0.6), y: lerp(j.chest.y, j.neckTop.y, 0.6) };
      return { x: mid.x - fwd.x * b.neckW * 0.6, y: mid.y - fwd.y * b.neckW * 0.6 };
    }
    case "headBack": {
      const fwd = { x: j.facing * Math.cos(j.headAngle), y: Math.sin(j.headAngle) };
      return { x: j.headCenter.x - fwd.x * b.headRx * 0.9, y: j.headCenter.y - fwd.y * b.headRx * 0.9 };
    }
    case "kneeTopFront": {
      const front =
        j.facing * (j.legs.near.knee.x - j.legs.far.knee.x) >= 0 ? j.legs.near.knee : j.legs.far.knee;
      return { x: front.x, y: front.y - b.thighW[1] * 0.55 };
    }
  }
};

/** World-space queries the solver needs from the environment (doors, props). */
export interface WorldLookup {
  body: (actor: string) => BodyJoints | undefined;
  doorHandle: (door: string) => Vec | undefined;
  propGrip: (prop: string) => Vec | undefined;
}

export const resolveTarget = (t: TargetRef, world: WorldLookup): Vec | undefined => {
  switch (t.kind) {
    case "point":
      return { x: t.x, y: t.y };
    case "anchor": {
      const j = world.body(t.actor);
      if (!j) return undefined;
      const p = anchorPoint(j, t.anchor);
      return { x: p.x + j.facing * (t.dx ?? 0), y: p.y + (t.dy ?? 0) };
    }
    case "door":
      return world.doorHandle(t.door);
    case "prop":
      return world.propGrip(t.prop);
  }
};

const fkArm = (body: Body, shoulder: Vec, facing: Facing, sh: number, el: number) => {
  const d1 = downDir(sh, facing);
  const elbow = add(shoulder, { x: d1.x * body.upperArm, y: d1.y * body.upperArm });
  const d2 = downDir(sh + el, facing);
  const wrist = add(elbow, { x: d2.x * body.forearm, y: d2.y * body.forearm });
  return { elbow, wrist };
};

/** Facing-local angle of a segment from straight down (+ forward). */
const segAngle = (a: Vec, b: Vec, facing: Facing): number =>
  Math.atan2(facing * (b.x - a.x), b.y - a.y);

const resolveArmAngles = (
  body: Body,
  shoulder: Vec,
  facing: Facing,
  arm: ArmPose,
  world: WorldLookup,
): { shoulder: number; elbow: number; reached: boolean } => {
  switch (arm.mode) {
    case "fk":
      return { shoulder: arm.shoulder, elbow: arm.elbow, reached: true };
    case "target": {
      const target = resolveTarget(arm.target, world);
      if (!target) throw new Error(`Unresolved arm target ${JSON.stringify(arm.target)}`);
      const ik = solveTwoBone(shoulder, target, body.upperArm, body.forearm, facing === 1 ? 1 : -1);
      const sh = segAngle(shoulder, ik.mid, facing);
      const fa = segAngle(ik.mid, ik.end, facing);
      return { shoulder: sh, elbow: wrapAngle(fa - sh), reached: ik.reached };
    }
    case "blend": {
      const a = resolveArmAngles(body, shoulder, facing, arm.a, world);
      const b = resolveArmAngles(body, shoulder, facing, arm.b, world);
      return {
        shoulder: lerpAngle(a.shoulder, b.shoulder, arm.w),
        elbow: lerpAngle(a.elbow, b.elbow, arm.w),
        reached: arm.w < 0.999 ? true : b.reached,
      };
    }
  }
};

export const solveArm = (
  bj: BodyJoints,
  side: Side,
  arm: ArmPose,
  world: WorldLookup,
): ArmJoints => {
  const ang = resolveArmAngles(bj.body, bj.shoulder, bj.facing, arm, world);
  const { elbow, wrist } = fkArm(bj.body, bj.shoulder, bj.facing, ang.shoulder, ang.elbow);
  void side;
  return {
    shoulder: bj.shoulder,
    elbow,
    wrist,
    angles: { shoulder: ang.shoulder, elbow: ang.elbow },
    reached: ang.reached,
  };
};

export const solveArms = (bj: BodyJoints, pose: Pose, world: WorldLookup): Joints => ({
  ...bj,
  arms: {
    near: solveArm(bj, "near", pose.arms.near, world),
    far: solveArm(bj, "far", pose.arms.far, world),
  },
});
