import React from "react";
import { clamp01, r2 } from "../../core/math";
import { PALETTE, SHADES, mixHex } from "../../core/tokens";
import { Door } from "../../render/Door";
import { Glow } from "../../render/Light";
import { LIVING_ROOM } from "../layouts";
import { EnvSlotProps, EnvironmentView, LinearV, Vignette } from "./common";

const L = LIVING_ROOM;
const front = L.doors.front!;
const hall = L.doors.hall!;
const hallLeft = hall.hingeX - hall.width;
const WALL = L.wallBaseY;

const Outside: React.FC = () => (
  <g>
    <rect x={front.hingeX} y={front.top} width={front.width} height={WALL - front.top} fill="url(#lr-night)" />
    <rect x={front.hingeX} y={WALL - 40} width={front.width} height={40} fill={mixHex(SHADES.floorDark, PALETTE.midnight, 0.4)} />
    {/* distant hedge line outside, matte */}
    <path d={`M ${front.hingeX} ${WALL - 120} C ${front.hingeX + 60} ${WALL - 170} ${front.hingeX + 140} ${WALL - 150} ${front.hingeX + front.width} ${WALL - 175} L ${front.hingeX + front.width} ${WALL - 40} L ${front.hingeX} ${WALL - 40} Z`} fill={mixHex(PALETTE.midnight, PALETTE.forest, 0.35)} />
  </g>
);

const Hallway: React.FC<{ actors?: React.ReactNode }> = ({ actors }) => (
  <g>
    <rect x={hallLeft} y={hall.top} width={hall.width} height={WALL - hall.top} fill="url(#lr-hall)" />
    <rect x={hallLeft} y={WALL - 34} width={hall.width} height={34} fill={mixHex(PALETTE.earth, PALETTE.warmth, 0.3)} />
    {actors}
  </g>
);

const Back: React.FC<EnvSlotProps> = ({ state, backgroundActors }) => {
  const planks: number[] = [];
  for (let i = -14; i <= 14; i++) planks.push(i);
  const vpY = 560;
  const toBottom = (x: number) => 540 + (x - 540) * ((1920 - vpY) / (WALL - vpY));
  const hallClosedGlow = 1 - Math.min(1, state.doors.hall!.open * 4);
  // The shade is lit by its own bulb: it darkens with the lamp's intensity (lamp switched off → unlit fabric).
  const lampLit = clamp01(state.lights.lamp! / L.lights.lamp!.intensity);
  return (
    <g>
      <defs>
        <LinearV id="lr-wall" stops={[[0, mixHex(SHADES.wallInterior, PALETTE.midnight, 0.45)], [0.55, SHADES.wallInterior], [1, mixHex(SHADES.wallInterior, PALETTE.earth, 0.12)]]} />
        <LinearV id="lr-night" stops={[[0, PALETTE.midnight], [1, SHADES.nightSky]]} />
        <LinearV id="lr-hall" stops={[[0, mixHex(PALETTE.warmth, PALETTE.earth, 0.25)], [0.35, PALETTE.light], [1, PALETTE.warmth]]} />
        <LinearV id="lr-glass" stops={[[0, mixHex(SHADES.coolGlass, PALETTE.midnight, 0.4)], [1, SHADES.coolGlass]]} />
        <LinearV id="lr-floor" stops={[[0, mixHex(SHADES.floorWood, PALETTE.midnight, 0.35)], [0.4, SHADES.floorWood], [1, mixHex(SHADES.floorWood, PALETTE.midnight, 0.3)]]} />
        <LinearV id="lr-shade" stops={[[0, mixHex(PALETTE.light, PALETTE.ivory, 0.35)], [1, PALETTE.light]]} />
        <LinearV id="lr-sofa" stops={[[0, mixHex(SHADES.fabric, PALETTE.warmth, 0.12)], [1, mixHex(SHADES.fabric, PALETTE.midnight, 0.3)]]} />
      </defs>
      <rect x={-200} y={-200} width={1480} height={WALL + 200} fill="url(#lr-wall)" />
      <rect x={-200} y={548} width={1480} height={6} fill={SHADES.trim} opacity={0.55} />

      {/* Front door (open, night outside) */}
      <rect x={front.hingeX - 16} y={front.top - 18} width={front.width + 32} height={WALL - front.top + 18} fill={SHADES.trim} />
      <Door id="lr-front" layout={front} state={state.doors.front!} faceLight={0.25}>
        <Outside />
      </Door>

      {/* Window with curtains, cool night */}
      <rect x={318} y={688} width={254} height={354} fill={SHADES.trim} rx={3} />
      <rect x={330} y={700} width={230} height={330} fill="url(#lr-glass)" />
      <path d="M 330 940 C 380 900 420 930 470 880 C 500 850 540 860 560 830 L 560 1030 L 330 1030 Z" fill={mixHex(PALETTE.midnight, PALETTE.forest, 0.3)} />
      <path d="M 360 760 C 400 790 420 820 470 800 M 420 805 C 430 840 460 860 500 850" stroke={PALETTE.midnight} strokeWidth={5} fill="none" opacity={0.55} />
      <rect x={440} y={700} width={10} height={330} fill={SHADES.trim} />
      <rect x={330} y={860} width={230} height={10} fill={SHADES.trim} />
      <rect x={306} y={1032} width={278} height={16} fill={mixHex(SHADES.trim, PALETTE.midnight, 0.15)} rx={2} />
      <rect x={300} y={672} width={290} height={8} fill={mixHex(PALETTE.midnight, PALETTE.earth, 0.3)} rx={4} />
      <path d="M 300 676 L 352 676 Q 342 900 328 1090 L 296 1090 Z" fill={mixHex(SHADES.fabric, PALETTE.earth, 0.35)} />
      <path d="M 590 676 L 538 676 Q 548 900 562 1090 L 594 1090 Z" fill={mixHex(SHADES.fabric, PALETTE.earth, 0.35)} />

      {/* Picture above sofa */}
      <rect x={684} y={846} width={150} height={112} fill={SHADES.trim} />
      <rect x={694} y={856} width={130} height={92} fill={mixHex(PALETTE.forest, PALETTE.ivory, 0.08)} />
      <path d="M 694 920 C 730 900 760 915 790 896 C 805 888 815 892 824 888 L 824 948 L 694 948 Z" fill={mixHex(PALETTE.forest, PALETTE.midnight, 0.35)} />

      {/* Sofa */}
      <rect x={640} y={1086} width={200} height={130} rx={22} fill="url(#lr-sofa)" />
      <rect x={624} y={1184} width={232} height={80} rx={16} fill={mixHex(SHADES.fabric, PALETTE.midnight, 0.12)} />
      <rect x={612} y={1140} width={42} height={128} rx={18} fill={mixHex(SHADES.fabric, PALETTE.warmth, 0.08)} />
      <rect x={826} y={1140} width={42} height={128} rx={18} fill={mixHex(SHADES.fabric, PALETTE.midnight, 0.2)} />
      <rect x={738} y={1190} width={4} height={60} fill={PALETTE.midnight} opacity={0.3} />
      <rect x={630} y={1266} width={10} height={36} fill={PALETTE.midnight} opacity={0.75} />
      <rect x={846} y={1266} width={10} height={36} fill={PALETTE.midnight} opacity={0.75} />

      {/* Floor lamp (key light) */}
      <ellipse cx={606} cy={WALL - 4} rx={30} ry={7} fill={mixHex(PALETTE.midnight, PALETTE.earth, 0.25)} />
      <rect x={603} y={940} width={6} height={WALL - 944} fill={mixHex(PALETTE.midnight, PALETTE.earth, 0.3)} />
      <path d="M 582 862 L 630 862 L 658 948 L 554 948 Z" fill="url(#lr-shade)" />
      {lampLit < 1 ? (
        <path
          d="M 582 862 L 630 862 L 658 948 L 554 948 Z"
          fill={mixHex(SHADES.fabric, PALETTE.midnight, 0.35)}
          opacity={r2((1 - lampLit) * 100) / 100}
        />
      ) : null}

      {/* Hallway door: warm hall beyond, with whoever stands there */}
      <rect x={hallLeft - 16} y={hall.top - 18} width={hall.width + 32} height={WALL - hall.top + 18} fill={SHADES.trim} />
      <Door id="lr-hall" layout={hall} state={state.doors.hall!} faceLight={0.5}>
        <Hallway actors={backgroundActors} />
      </Door>
      {/* light leaking under the closed hall door */}
      <rect x={hallLeft + 4} y={WALL - 5} width={hall.width - 8} height={5} fill={PALETTE.light} opacity={r2(0.7 * hallClosedGlow * 100) / 100} />

      {/* Baseboard (interrupted by doorways) */}
      <rect x={-200} y={WALL - 24} width={front.hingeX - 16 + 200} height={24} fill={mixHex(SHADES.trim, PALETTE.midnight, 0.2)} />
      <rect x={front.hingeX + front.width + 16} y={WALL - 24} width={hallLeft - 16 - (front.hingeX + front.width + 16)} height={24} fill={mixHex(SHADES.trim, PALETTE.midnight, 0.2)} />
      <rect x={hall.hingeX + 16} y={WALL - 24} width={200} height={24} fill={mixHex(SHADES.trim, PALETTE.midnight, 0.2)} />

      {/* Floor with perspective boards */}
      <rect x={-200} y={WALL} width={1480} height={1920 - WALL + 200} fill="url(#lr-floor)" />
      {planks.map((i) => {
        const x = 540 + i * 84;
        return <path key={i} d={`M ${x} ${WALL} L ${r2(toBottom(x))} 1920`} stroke={PALETTE.midnight} strokeWidth={2} opacity={0.2} />;
      })}
      {/* Rug */}
      <path d="M 170 1392 L 930 1392 L 1010 1606 L 90 1606 Z" fill={mixHex(SHADES.fabric, PALETTE.earth, 0.55)} />
      <path d="M 196 1404 L 904 1404 L 976 1592 L 124 1592 Z" fill="none" stroke={mixHex(PALETTE.warmth, PALETTE.earth, 0.55)} strokeWidth={4} opacity={0.55} />

      {/* Background-depth actors who have stepped into the room (along the back wall, e.g. at the lamp). The part of
          a body still inside the hallway is drawn above, through the doorway only; the part left of the hall door's
          frame is drawn here, in front of the wall, so walking out of the hallway is continuous. */}
      {backgroundActors ? (
        <g>
          <defs>
            <clipPath id="lr-room-actors">
              <rect x={-400} y={0} width={hallLeft - 16 + 400} height={1920} />
            </clipPath>
          </defs>
          <g clipPath="url(#lr-room-actors)">{backgroundActors}</g>
        </g>
      ) : null}
    </g>
  );
};

const FloorLight: React.FC<EnvSlotProps> = ({ state }) => {
  const spill = state.lights.hallSpill ?? 0;
  const freeX = state.doors.hall!.geom.quad[1]!.x;
  return (
    <g>
      <Glow id="lr-lampPool" light={L.lights.lampPool!} intensity={state.lights.lampPool!} strength={0.6} />
      <Glow id="lr-moon" light={L.lights.moon!} intensity={state.lights.moon!} strength={0.8} />
      {spill > 0.01 ? (
        <g style={{ mixBlendMode: "screen" }} opacity={r2(Math.min(1, spill) * 100) / 100}>
          <defs>
            <LinearV id="lr-spill" stops={[[0, PALETTE.light, 0.7], [1, PALETTE.light, 0]]} />
            <filter id="lr-spill-soft" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="16" />
            </filter>
          </defs>
          <path filter="url(#lr-spill-soft)" d={`M ${hallLeft} ${WALL} L ${r2(freeX)} ${WALL} L ${r2(freeX + 40)} 1640 L ${r2(hallLeft - 260)} 1640 Z`} fill="url(#lr-spill)" />
        </g>
      ) : null}
    </g>
  );
};

// Foreground kept empty on purpose: an earlier armchair-edge silhouette read as an unexplained blob.
const Front: React.FC<EnvSlotProps> = () => null;

const Atmosphere: React.FC<EnvSlotProps> = ({ state }) => (
  <g>
    <Glow id="lr-lamp" light={L.lights.lamp!} intensity={state.lights.lamp!} strength={0.5} />
    <Glow
      id="lr-hallglow"
      light={{ ...L.lights.hallSpill!, x: 960, y: 1000, rx: 320, ry: 460 }}
      intensity={state.lights.hallSpill!}
      strength={0.3}
    />
    <Vignette strength={0.6} />
  </g>
);

export const LivingRoomView: EnvironmentView = { Back, FloorLight, Front, Atmosphere };
