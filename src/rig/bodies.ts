import { PALETTE } from "../core/tokens";

export type ActorId = "father" | "mother" | "child";
export const ACTOR_IDS: readonly ActorId[] = ["father", "mother", "child"];

/** Reference standing height (px at scale 1) of the father; others derive from ratios. */
export const FATHER_HEIGHT = 620;
/** Character bible starting ratios (adjustable for a believable rig). */
export const HEIGHT_RATIO: Record<ActorId, number> = { father: 1.0, mother: 0.9, child: 0.54 };

export type HairStyle = "short" | "bob" | "tuft";

/**
 * Body dimensions in px. Side-profile silhouette rig: "depth" values are the
 * front-to-back thickness of the torso as seen from the side.
 */
export interface Body {
  id: ActorId;
  height: number;
  color: string;
  headRx: number;
  headRy: number;
  neck: number;
  neckW: number;
  torso: number;
  chestDepth: number;
  waistDepth: number;
  hipDepth: number;
  thigh: number;
  shin: number;
  ankleH: number;
  footLen: number;
  upperArm: number;
  forearm: number;
  handR: number;
  thighW: [number, number];
  shinW: [number, number];
  upperArmW: [number, number];
  forearmW: [number, number];
  hair: HairStyle;
  /** Hem extension of the top garment below the hip joint (coat / tunic). */
  hem: number;
}

interface Proportions {
  headRx: number; headRy: number; neck: number; neckW: number; torso: number;
  chestDepth: number; waistDepth: number; hipDepth: number;
  thigh: number; shin: number; ankleH: number; footLen: number;
  upperArm: number; forearm: number; handR: number;
  thighW: [number, number]; shinW: [number, number];
  upperArmW: [number, number]; forearmW: [number, number];
  hair: HairStyle; hem: number;
}

// Fractions of each character's own height. Sum of
// legs*0.985 + ankle + torso + neck + 2*headRy ≈ 0.97–0.99.
const PROPORTIONS: Record<ActorId, Proportions> = {
  father: {
    headRx: 0.06, headRy: 0.07, neck: 0.04, neckW: 0.05, torso: 0.29,
    chestDepth: 0.135, waistDepth: 0.115, hipDepth: 0.12,
    thigh: 0.245, shin: 0.235, ankleH: 0.04, footLen: 0.13,
    upperArm: 0.185, forearm: 0.165, handR: 0.026,
    thighW: [0.086, 0.06], shinW: [0.058, 0.042], upperArmW: [0.056, 0.045], forearmW: [0.045, 0.034],
    hair: "short", hem: 0.055,
  },
  mother: {
    headRx: 0.06, headRy: 0.072, neck: 0.045, neckW: 0.042, torso: 0.285,
    chestDepth: 0.13, waistDepth: 0.105, hipDepth: 0.15,
    thigh: 0.245, shin: 0.235, ankleH: 0.038, footLen: 0.115,
    upperArm: 0.18, forearm: 0.16, handR: 0.024,
    thighW: [0.078, 0.052], shinW: [0.05, 0.034], upperArmW: [0.046, 0.038], forearmW: [0.038, 0.029],
    hair: "bob", hem: 0.1,
  },
  child: {
    headRx: 0.1, headRy: 0.112, neck: 0.03, neckW: 0.07, torso: 0.27,
    chestDepth: 0.18, waistDepth: 0.18, hipDepth: 0.17,
    thigh: 0.205, shin: 0.195, ankleH: 0.045, footLen: 0.14,
    upperArm: 0.175, forearm: 0.15, handR: 0.04,
    thighW: [0.1, 0.08], shinW: [0.078, 0.062], upperArmW: [0.068, 0.058], forearmW: [0.058, 0.05],
    hair: "tuft", hem: 0.05,
  },
};

const ACTOR_COLOR: Record<ActorId, string> = {
  father: PALETTE.father,
  mother: PALETTE.mother,
  child: PALETTE.child,
};

export const makeBody = (id: ActorId, fatherHeight = FATHER_HEIGHT): Body => {
  const h = fatherHeight * HEIGHT_RATIO[id];
  const p = PROPORTIONS[id];
  const s = (x: number) => x * h;
  const pair = (a: [number, number]): [number, number] => [s(a[0]), s(a[1])];
  return {
    id,
    height: h,
    color: ACTOR_COLOR[id],
    headRx: s(p.headRx), headRy: s(p.headRy), neck: s(p.neck), neckW: s(p.neckW), torso: s(p.torso),
    chestDepth: s(p.chestDepth), waistDepth: s(p.waistDepth), hipDepth: s(p.hipDepth),
    thigh: s(p.thigh), shin: s(p.shin), ankleH: s(p.ankleH), footLen: s(p.footLen),
    upperArm: s(p.upperArm), forearm: s(p.forearm), handR: s(p.handR),
    thighW: pair(p.thighW), shinW: pair(p.shinW), upperArmW: pair(p.upperArmW), forearmW: pair(p.forearmW),
    hair: p.hair, hem: s(p.hem),
  };
};

export const legLength = (b: Body): number => b.thigh + b.shin;
/** Hip-joint height above the ground when standing relaxed (knees very slightly soft). */
export const standHipHeight = (b: Body): number => legLength(b) * 0.985 + b.ankleH;
/** Height of the top of the head above the ground when standing upright. */
export const standingTop = (b: Body): number => standHipHeight(b) + b.torso + b.neck + 2 * b.headRy;
