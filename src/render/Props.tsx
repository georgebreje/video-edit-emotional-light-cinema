import React from "react";
import { r2 } from "../core/math";
import { PALETTE, mixHex } from "../core/tokens";
import { propDims } from "../props/props";
import { PropState } from "../scene/evaluate";

/** Briefcase seen from its broad side; origin = bottom centre. */
export const Briefcase: React.FC<{ state: PropState; dim?: number }> = ({ state, dim = 0 }) => {
  const d = propDims("briefcase");
  const { x, y } = state.bottom;
  const body = mixHex(mixHex(PALETTE.earth, PALETTE.midnight, 0.35), PALETTE.midnight, dim);
  const edge = mixHex(body, PALETTE.midnight, 0.35);
  const top = y - d.height;
  const hw = d.width / 2;
  const hh = d.handleH;
  return (
    <g>
      {/* handle */}
      <path
        d={`M ${r2(x - hw * 0.28)} ${r2(top + 1)} L ${r2(x - hw * 0.24)} ${r2(top - hh)} Q ${r2(x)} ${r2(top - hh * 1.25)} ${r2(x + hw * 0.24)} ${r2(top - hh)} L ${r2(x + hw * 0.28)} ${r2(top + 1)}`}
        fill="none"
        stroke={edge}
        strokeWidth={r2(hh * 0.42)}
        strokeLinecap="round"
      />
      <rect x={r2(x - hw)} y={r2(top)} width={r2(d.width)} height={r2(d.height)} rx={r2(d.height * 0.09)} fill={body} />
      {/* lid seam and clasps: quiet detail for readability at phone size */}
      <rect x={r2(x - hw)} y={r2(top + d.height * 0.22)} width={r2(d.width)} height={r2(d.height * 0.035)} fill={edge} opacity={0.7} />
      <rect x={r2(x - hw * 0.62)} y={r2(top + d.height * 0.16)} width={r2(d.width * 0.07)} height={r2(d.height * 0.14)} rx={2} fill={mixHex(PALETTE.warmth, PALETTE.midnight, 0.45)} />
      <rect x={r2(x + hw * 0.62 - d.width * 0.07)} y={r2(top + d.height * 0.16)} width={r2(d.width * 0.07)} height={r2(d.height * 0.14)} rx={2} fill={mixHex(PALETTE.warmth, PALETTE.midnight, 0.45)} />
    </g>
  );
};
