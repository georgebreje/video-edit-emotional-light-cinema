import { Vec, lerp, lerpVec } from "../core/math";
import { Body, standHipHeight } from "./bodies";

export type Facing = 1 | -1;
export type Side = "near" | "far";
export const SIDES: readonly Side[] = ["near", "far"];

/** Ankle position in world space + foot pitch (radians, + = toe down). */
export interface FootPose {
  x: number;
  y: number;
  pitch: number;
}

/** What a hand is aimed at. Resolved in stage 2 of the solve, after all torsos are known. */
export type TargetRef =
  | { kind: "point"; x: number; y: number }
  | { kind: "anchor"; actor: string; anchor: AnchorName; dx?: number; dy?: number }
  | { kind: "door"; door: string }
  | { kind: "prop"; prop: string };

export type AnchorName =
  | "chestFront"
  | "back"
  | "upperBack"
  | "neckBack"
  | "shoulder"
  | "kneeTopFront"
  | "headBack";

/**
 * Arm intent. FK angles are in facing-local space:
 *   shoulder: angle of upper arm from straight down, + = forward.
 *   elbow: additional forearm rotation, + = forearm swings forward/up.
 */
export type ArmPose =
  | { mode: "fk"; shoulder: number; elbow: number }
  | { mode: "target"; target: TargetRef }
  | { mode: "blend"; a: ArmPose; b: ArmPose; w: number };

export interface Pose {
  facing: Facing;
  /** Hip joint, world space. */
  pelvis: Vec;
  /** Torso lean, radians. + = top of torso moves forward. */
  lean: number;
  /** Head pitch relative to torso, radians. + = nod forward/down. */
  head: number;
  feet: { near: FootPose; far: FootPose };
  arms: { near: ArmPose; far: ArmPose };
}

export const fk = (shoulder: number, elbow: number): ArmPose => ({ mode: "fk", shoulder, elbow });
export const REST_ARM_NEAR = fk(0.06, 0.14);
export const REST_ARM_FAR = fk(0.02, 0.18);

/** Blend two arm intents; collapses trivial cases so pose trees stay shallow. */
export const blendArm = (a: ArmPose, b: ArmPose, w: number): ArmPose => {
  if (w <= 0) return a;
  if (w >= 1) return b;
  if (a.mode === "fk" && b.mode === "fk") {
    return fk(lerp(a.shoulder, b.shoulder, w), lerp(a.elbow, b.elbow, w));
  }
  return { mode: "blend", a, b, w };
};

export const restPose = (body: Body, x: number, groundY: number, facing: Facing): Pose => {
  const ankleY = groundY - body.ankleH;
  const spread = body.footLen * 0.28;
  return {
    facing,
    pelvis: { x, y: groundY - standHipHeight(body) },
    lean: 0.02,
    head: 0.02,
    feet: {
      near: { x: x + facing * spread * 0.6, y: ankleY, pitch: 0 },
      far: { x: x - facing * spread * 0.4, y: ankleY, pitch: 0 },
    },
    arms: { near: REST_ARM_NEAR, far: REST_ARM_FAR },
  };
};

const lerpFoot = (a: FootPose, b: FootPose, t: number): FootPose => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  pitch: lerp(a.pitch, b.pitch, t),
});

export const blendPose = (a: Pose, b: Pose, t: number): Pose => {
  if (a.facing !== b.facing) {
    throw new Error("blendPose: facing differs; turns must be authored, never snapped");
  }
  return {
    facing: a.facing,
    pelvis: lerpVec(a.pelvis, b.pelvis, t),
    lean: lerp(a.lean, b.lean, t),
    head: lerp(a.head, b.head, t),
    feet: { near: lerpFoot(a.feet.near, b.feet.near, t), far: lerpFoot(a.feet.far, b.feet.far, t) },
    arms: { near: blendArm(a.arms.near, b.arms.near, t), far: blendArm(a.arms.far, b.arms.far, t) },
  };
};

/** Toe tip of a foot in world space (used for ground-contact checks). */
export const toeTip = (body: Body, foot: FootPose, facing: Facing): Vec => {
  const lx = body.footLen * 0.78;
  const ly = body.ankleH;
  const c = Math.cos(foot.pitch);
  const s = Math.sin(foot.pitch);
  return { x: foot.x + facing * (lx * c - ly * s), y: foot.y + lx * s + ly * c };
};
/** Heel bottom of a foot in world space. */
export const heelPoint = (body: Body, foot: FootPose, facing: Facing): Vec => {
  const lx = -body.footLen * 0.2;
  const ly = body.ankleH;
  const c = Math.cos(foot.pitch);
  const s = Math.sin(foot.pitch);
  return { x: foot.x + facing * (lx * c - ly * s), y: foot.y + lx * s + ly * c };
};
