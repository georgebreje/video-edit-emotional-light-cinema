import React from "react";
import { Vec, lerp, r2 } from "../core/math";
import { PALETTE, mixHex } from "../core/tokens";
import { Body } from "../rig/bodies";
import { Joints, LegJoints, ArmJoints } from "../rig/solve";
import { capsule, smoothClosed } from "./shapes";

export type CharacterLayer = "far" | "body" | "near";

export interface CharacterShade {
  /** World position of the dominant (key) light. */
  key: Vec;
  /** 0..1 warmth of the lit side. */
  warmth: number;
  /** 0..1 how dark the unlit side gets. */
  shadow: number;
}

interface Palette {
  coat: string;
  legs: string;
  skin: string;
  hair: string;
  shoe: string;
}
const paletteFor = (body: Body, far: boolean): Palette => {
  const dim = (c: string) => (far ? mixHex(c, PALETTE.midnight, 0.32) : c);
  const base = body.color;
  return {
    coat: dim(base),
    legs: dim(mixHex(base, PALETTE.midnight, body.id === "child" ? 0.12 : 0.2)),
    skin: dim(mixHex(base, PALETTE.ivory, 0.1)),
    hair: dim(mixHex(base, PALETTE.midnight, body.id === "mother" ? 0.48 : 0.56)),
    shoe: dim(mixHex(base, PALETTE.midnight, 0.62)),
  };
};

// ---------------------------------------------------------------- part builders (return path strings)
interface Part {
  d: string;
  fill: string;
}

const legParts = (b: Body, leg: LegJoints, facing: 1 | -1, pal: Palette): Part[] => [
  { d: capsule(leg.hip, leg.knee, b.thighW[0] / 2, b.thighW[1] / 2), fill: pal.legs },
  { d: capsule(leg.knee, leg.ankle, b.shinW[0] / 2, b.shinW[1] / 2), fill: pal.legs },
  { d: footPath(b, leg.ankle, leg.pitch, facing), fill: pal.shoe },
];

const footPath = (b: Body, ankle: Vec, pitch: number, facing: 1 | -1): string => {
  const L = b.footLen;
  const a = b.ankleH;
  // Local shoe outline (facing right, ankle at origin, +y down).
  const local: Vec[] = [
    { x: -0.2 * L, y: a },
    { x: 0.3 * L, y: a * 1.02 },
    { x: 0.74 * L, y: a },
    { x: 0.8 * L, y: a * 0.55 },
    { x: 0.6 * L, y: a * 0.05 },
    { x: 0.22 * L, y: -0.32 * a },
    { x: 0.0 * L, y: -0.75 * a },
    { x: -0.16 * L, y: -0.45 * a },
    { x: -0.24 * L, y: 0.45 * a },
  ];
  const c = Math.cos(pitch);
  const s = Math.sin(pitch);
  const world = local.map((p) => ({
    x: ankle.x + facing * (p.x * c - p.y * s),
    y: ankle.y + p.x * s + p.y * c,
  }));
  return smoothClosed(world, 0.6);
};

const armParts = (b: Body, arm: ArmJoints, pal: Palette): Part[] => {
  const dx = arm.wrist.x - arm.elbow.x;
  const dy = arm.wrist.y - arm.elbow.y;
  const l = Math.hypot(dx, dy) || 1;
  const hc = { x: arm.wrist.x + (dx / l) * b.handR * 0.75, y: arm.wrist.y + (dy / l) * b.handR * 0.75 };
  return [
    { d: capsule(arm.shoulder, arm.elbow, b.upperArmW[0] / 2, b.upperArmW[1] / 2), fill: pal.coat },
    { d: capsule(arm.elbow, arm.wrist, b.forearmW[0] / 2, b.forearmW[1] / 2), fill: pal.coat },
    { d: capsule(arm.wrist, hc, b.forearmW[1] / 2, b.handR), fill: pal.skin },
  ];
};

/** Side-profile torso silhouette built along the spine, with garment hem below the hip. */
const torsoPath = (j: Joints): string => {
  const b = j.body;
  const f = j.facing;
  const fwd = { x: f * Math.cos(j.lean), y: Math.sin(j.lean) };
  const along = (t: number) => ({
    x: lerp(j.pelvis.x, j.chest.x, t),
    y: lerp(j.pelvis.y, j.chest.y, t),
  });
  const at = (t: number, depth: number): Vec => {
    const p = along(t);
    return { x: p.x + fwd.x * depth, y: p.y + fwd.y * depth };
  };
  const torsoLen = Math.hypot(j.chest.x - j.pelvis.x, j.chest.y - j.pelvis.y) || b.torso;
  const hemT = -b.hem / torsoLen;
  const flare = b.id === "mother" ? 1.1 : 0.96;
  const pts: Vec[] = [
    at(hemT, -b.hipDepth * 0.5 * flare),
    at(0.0, -b.hipDepth * 0.58),
    at(0.36, -b.waistDepth * 0.5),
    at(0.72, -b.chestDepth * 0.5),
    at(0.96, -b.chestDepth * 0.36),
    at(1.05, -b.chestDepth * 0.08),
    at(1.03, b.chestDepth * 0.2),
    at(0.92, b.chestDepth * 0.44),
    at(0.7, b.chestDepth * 0.55),
    at(0.42, b.waistDepth * 0.5),
    at(0.08, b.hipDepth * 0.46),
    at(hemT, b.hipDepth * 0.5 * flare),
    at(hemT - 0.015, 0),
  ];
  return smoothClosed(pts, 0.55);
};

const headPaths = (j: Joints, pal: Palette): Part[] => {
  const b = j.body;
  const f = j.facing;
  const deg = (j.headAngle * 180) / Math.PI * f;
  const rx = b.headRx;
  const ry = b.headRy;
  const toWorld = (p: Vec): Vec => {
    const a = (deg * Math.PI) / 180;
    const x = p.x * f;
    return {
      x: j.headCenter.x + x * Math.cos(a) - p.y * Math.sin(a),
      y: j.headCenter.y + x * Math.sin(a) + p.y * Math.cos(a),
    };
  };
  // Head: gentle egg (slightly fuller at the back of the skull), no facial features.
  const headLocal: Vec[] = [];
  for (let i = 0; i < 16; i++) {
    const t = (i / 16) * Math.PI * 2;
    const back = Math.cos(t) < 0 ? 1.04 : 0.98;
    const jaw = Math.sin(t) > 0 && Math.cos(t) > 0 ? 0.94 : 1;
    headLocal.push({ x: Math.cos(t) * rx * back * jaw, y: Math.sin(t) * ry });
  }
  const parts: Part[] = [{ d: smoothClosed(headLocal.map(toWorld), 0.5), fill: pal.skin }];
  const H = (pts: [number, number][]) => smoothClosed(pts.map(([x, y]) => toWorld({ x: x * rx, y: y * ry })), 0.55);
  if (b.hair === "short") {
    parts.push({ d: H([[0.62, -0.78], [0.1, -1.06], [-0.62, -0.92], [-1.06, -0.3], [-1.0, 0.25], [-0.72, 0.5], [-0.58, 0.05], [-0.2, -0.55]]), fill: pal.hair });
  } else if (b.hair === "bob") {
    parts.push({ d: H([[0.7, -0.74], [0.15, -1.1], [-0.7, -1.02], [-1.2, -0.35], [-1.2, 0.45], [-0.95, 0.98], [-0.45, 1.02], [-0.5, 0.45], [-0.3, -0.25], [0.2, -0.62]]), fill: pal.hair });
  } else {
    parts.push({ d: H([[0.55, -0.82], [0.0, -1.04], [-0.7, -0.88], [-1.03, -0.2], [-0.82, 0.22], [-0.56, 0.0], [-0.3, -0.48], [0.15, -0.7]]), fill: pal.hair });
    parts.push({ d: H([[-0.12, -0.98], [0.05, -1.22], [0.28, -1.16], [0.12, -1.0]]), fill: pal.hair });
  }
  return parts;
};

const neckPart = (j: Joints, pal: Palette): Part => ({
  d: capsule(j.chest, j.neckTop, j.body.neckW / 2, j.body.neckW * 0.45),
  fill: pal.skin,
});

export const characterParts = (j: Joints, layer: CharacterLayer): Part[] => {
  const b = j.body;
  if (layer === "far") {
    const pal = paletteFor(b, true);
    return [...legParts(b, j.legs.far, j.facing, pal), ...armParts(b, j.arms.far, pal)];
  }
  const pal = paletteFor(b, false);
  if (layer === "near") return armParts(b, j.arms.near, pal);
  return [
    ...legParts(b, j.legs.near, j.facing, pal),
    neckPart(j, pal),
    { d: torsoPath(j), fill: pal.coat },
    ...headPaths(j, pal),
  ];
};

/** One layer of one character, with matte fill and directional light shading (no outlines, no glow). */
export const CharacterLayerView: React.FC<{
  joints: Joints;
  layer: CharacterLayer;
  shade: CharacterShade;
  id: string;
}> = ({ joints, layer, shade, id }) => {
  const parts = characterParts(joints, layer);
  const clipId = `clip-${id}-${layer}`;
  const gradId = `shade-${id}-${layer}`;
  const c = { x: joints.pelvis.x, y: joints.pelvis.y - joints.body.height * 0.25 };
  const dx = shade.key.x - c.x;
  const dy = shade.key.y - c.y;
  const l = Math.hypot(dx, dy) || 1;
  const R = joints.body.height * 0.42;
  const ux = dx / l;
  const uy = dy / l;
  return (
    <g>
      <defs>
        <clipPath id={clipId}>
          {parts.map((p, i) => (
            <path key={i} d={p.d} />
          ))}
        </clipPath>
        <linearGradient
          id={gradId}
          gradientUnits="userSpaceOnUse"
          x1={r2(c.x + ux * R)}
          y1={r2(c.y + uy * R)}
          x2={r2(c.x - ux * R)}
          y2={r2(c.y - uy * R)}
        >
          <stop offset="0" stopColor={PALETTE.light} stopOpacity={0.4 * shade.warmth} />
          <stop offset="0.42" stopColor={PALETTE.warmth} stopOpacity={0.05 * shade.warmth} />
          <stop offset="0.62" stopColor={PALETTE.midnight} stopOpacity={0.12 * shade.shadow} />
          <stop offset="1" stopColor={PALETTE.midnight} stopOpacity={0.55 * shade.shadow} />
        </linearGradient>
      </defs>
      {parts.map((p, i) => (
        <path key={i} d={p.d} fill={p.fill} />
      ))}
      <rect
        x={r2(c.x - joints.body.height)}
        y={r2(c.y - joints.body.height)}
        width={r2(joints.body.height * 2)}
        height={r2(joints.body.height * 2)}
        fill={`url(#${gradId})`}
        clipPath={`url(#${clipId})`}
      />
    </g>
  );
};
