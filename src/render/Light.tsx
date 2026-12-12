import React from "react";
import { r2 } from "../core/math";
import { PALETTE, mixHex } from "../core/tokens";
import { LightLayout } from "../env/layouts";

export const lightColor = (c: LightLayout["color"]): string =>
  c === "light" ? PALETTE.light : c === "warmth" ? PALETTE.warmth : mixHex(PALETTE.ivory, PALETTE.forest, 0.5);

/**
 * Physical light falloff as a soft radial gradient composited with `screen`.
 * Intensity is pre-multiplied by the evaluator (door gaps, keyframes).
 */
export const Glow: React.FC<{ id: string; light: LightLayout; intensity: number; strength?: number }> = ({
  id,
  light,
  intensity,
  strength = 0.55,
}) => {
  if (intensity <= 0.001) return null;
  const color = lightColor(light.color);
  const gid = `glow-${id}`;
  return (
    <g style={{ mixBlendMode: "screen" }} opacity={r2(Math.min(1, intensity * strength) * 100) / 100}>
      <defs>
        <radialGradient id={gid} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor={color} stopOpacity={0.9} />
          <stop offset="0.25" stopColor={color} stopOpacity={0.42} />
          <stop offset="0.6" stopColor={color} stopOpacity={0.1} />
          <stop offset="1" stopColor={color} stopOpacity={0} />
        </radialGradient>
      </defs>
      <ellipse cx={light.x} cy={light.y} rx={light.rx} ry={light.ry} fill={`url(#${gid})`} />
    </g>
  );
};

/** Soft ground shadow (contact / ambient occlusion). */
export const GroundShadow: React.FC<{ id: string; x: number; y: number; rx: number; ry: number; opacity: number }> = ({
  id,
  x,
  y,
  rx,
  ry,
  opacity,
}) => {
  if (opacity <= 0.005 || rx <= 0) return null;
  const gid = `gs-${id}`;
  return (
    <g opacity={r2(opacity * 100) / 100}>
      <defs>
        <radialGradient id={gid} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor={PALETTE.midnight} stopOpacity={0.95} />
          <stop offset="0.55" stopColor={PALETTE.midnight} stopOpacity={0.55} />
          <stop offset="1" stopColor={PALETTE.midnight} stopOpacity={0} />
        </radialGradient>
      </defs>
      <ellipse cx={r2(x)} cy={r2(y)} rx={r2(rx)} ry={r2(ry)} fill={`url(#${gid})`} />
    </g>
  );
};
