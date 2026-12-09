import { Vec } from "../src/core/math";
import { Joints } from "../src/rig/solve";

/** Flatten all joints of a solved character into named points (for continuity checks). */
export const jointPoints = (j: Joints): Record<string, Vec> => ({
  pelvis: j.pelvis,
  chest: j.chest,
  head: j.headCenter,
  kneeNear: j.legs.near.knee,
  kneeFar: j.legs.far.knee,
  ankleNear: j.legs.near.ankle,
  ankleFar: j.legs.far.ankle,
  elbowNear: j.arms.near.elbow,
  elbowFar: j.arms.far.elbow,
  wristNear: j.arms.near.wrist,
  wristFar: j.arms.far.wrist,
});
