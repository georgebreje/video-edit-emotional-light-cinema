import React from "react";
import { r2 } from "../core/math";
import { PALETTE, SHADES, mixHex } from "../core/tokens";
import { DoorLayout } from "../env/layouts";
import { DoorState } from "../scene/evaluate";
import { polygon, subQuad } from "./shapes";

/**
 * Reusable hinged door: doorway opening (children = what is visible through it),
 * a perspective-swung panel, inset panels and a handle. Frame trim is drawn by the environment.
 */
export const Door: React.FC<{
  id: string;
  layout: DoorLayout;
  state: DoorState;
  /** 0..1 how lit the visible panel face is (motivated by nearby lights). */
  faceLight: number;
  children?: React.ReactNode;
}> = ({ id, layout, state, faceLight, children }) => {
  const left = layout.hinge === "right" ? layout.hingeX - layout.width : layout.hingeX;
  const w = layout.width;
  const h = layout.bottom - layout.top;
  const q = state.geom.quad;
  // Panel darkens as it turns away from the viewer, brightens slightly when turned toward a lit room.
  const turn = Math.sin(state.geom.theta);
  const base = mixHex(SHADES.doorWood, PALETTE.warmth, 0.18 * faceLight);
  const panel = layout.swing === "away" ? mixHex(base, PALETTE.midnight, 0.55 * turn) : mixHex(base, PALETTE.midnight, 0.25 * turn);
  const inset = mixHex(panel, PALETTE.midnight, 0.22);
  const clip = `door-open-${id}`;
  return (
    <g>
      <defs>
        <clipPath id={clip}>
          <rect x={r2(left)} y={r2(layout.top)} width={r2(w)} height={r2(h)} />
        </clipPath>
      </defs>
      {/* What is seen through the doorway. */}
      <g clipPath={`url(#${clip})`}>{children}</g>
      {/* Panel */}
      <path d={polygon(q)} fill={panel} />
      <path d={polygon(subQuad(q, 0.16, 0.84, 0.07, 0.44))} fill={inset} />
      <path d={polygon(subQuad(q, 0.16, 0.84, 0.53, 0.93))} fill={inset} />
      {/* Thickness edge on the free side while open, for depth. */}
      {state.geom.theta > 0.05 ? (
        <path
          d={polygon([q[1]!, { x: q[1]!.x + (layout.hinge === "right" ? -1 : 1) * 7 * turn, y: q[1]!.y }, { x: q[2]!.x + (layout.hinge === "right" ? -1 : 1) * 7 * turn, y: q[2]!.y }, q[2]!])}
          fill={mixHex(panel, PALETTE.midnight, 0.35)}
        />
      ) : null}
      <circle cx={r2(state.geom.handle.x)} cy={r2(state.geom.handle.y)} r={7} fill={mixHex(PALETTE.warmth, PALETTE.midnight, 0.35)} />
    </g>
  );
};
