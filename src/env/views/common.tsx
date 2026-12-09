import React from "react";
import { ShotState } from "../../scene/evaluate";
import { PALETTE } from "../../core/tokens";

export interface EnvSlotProps {
  state: ShotState;
  /** Background-depth actors are rendered inside the environment (e.g. behind a door panel). */
  backgroundActors?: React.ReactNode;
}

export interface EnvironmentView {
  Back: React.FC<EnvSlotProps>;
  FloorLight: React.FC<EnvSlotProps>;
  Front: React.FC<EnvSlotProps>;
  Atmosphere: React.FC<EnvSlotProps>;
}

export const LinearV: React.FC<{ id: string; stops: [number, string, number?][] }> = ({ id, stops }) => (
  <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
    {stops.map(([o, c, a], i) => (
      <stop key={i} offset={o} stopColor={c} stopOpacity={a ?? 1} />
    ))}
  </linearGradient>
);

export const Vignette: React.FC<{ strength?: number }> = ({ strength = 0.6 }) => (
  <g>
    <defs>
      <radialGradient id="vignette" cx="50%" cy="54%" r="75%">
        <stop offset="0.55" stopColor={PALETTE.midnight} stopOpacity={0} />
        <stop offset="1" stopColor={PALETTE.midnight} stopOpacity={strength} />
      </radialGradient>
    </defs>
    <rect x={-200} y={-200} width={1480} height={2320} fill="url(#vignette)" />
  </g>
);
