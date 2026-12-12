import React from "react";
import { r2 } from "../../core/math";
import { PALETTE, SHADES, mixHex } from "../../core/tokens";
import { Door } from "../../render/Door";
import { Glow } from "../../render/Light";
import { FRONT_DOOR } from "../layouts";
import { EnvSlotProps, EnvironmentView, LinearV, Vignette } from "./common";

const L = FRONT_DOOR;
const door = L.doors.front!;
const doorLeft = door.hingeX - door.width;

const Window: React.FC = () => {
  const x0 = 112;
  const x1 = 378;
  const y0 = 862;
  const y1 = 1196;
  const cx = (x0 + x1) / 2;
  const trim = SHADES.trim;
  const curtain = mixHex(PALETTE.earth, PALETTE.warmth, 0.25);
  return (
    <g>
      <rect x={x0 - 12} y={y0 - 12} width={x1 - x0 + 24} height={y1 - y0 + 24} fill={trim} rx={3} />
      <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="url(#fd-window-glass)" />
      {/* soft curtains, gathered */}
      <path d={`M ${x0} ${y0} L ${x0 + 70} ${y0} Q ${x0 + 52} ${y0 + 160} ${x0 + 34} ${y1} L ${x0} ${y1} Z`} fill={curtain} opacity={0.85} />
      <path d={`M ${x1} ${y0} L ${x1 - 70} ${y0} Q ${x1 - 52} ${y0 + 160} ${x1 - 34} ${y1} L ${x1} ${y1} Z`} fill={curtain} opacity={0.85} />
      {/* interior hint: a lamp shade silhouette, out of focus */}
      <path d={`M ${cx - 28} ${y1 - 120} L ${cx + 28} ${y1 - 120} L ${cx + 40} ${y1 - 70} L ${cx - 40} ${y1 - 70} Z`} fill={mixHex(PALETTE.light, PALETTE.ivory, 0.3)} opacity={0.75} />
      <rect x={cx - 4} y={y1 - 70} width={8} height={70} fill={mixHex(PALETTE.earth, PALETTE.warmth, 0.3)} opacity={0.6} />
      {/* mullions */}
      <rect x={cx - 5} y={y0} width={10} height={y1 - y0} fill={trim} />
      <rect x={x0} y={(y0 + y1) / 2 - 5} width={x1 - x0} height={10} fill={trim} />
      <rect x={x0 - 22} y={y1 + 10} width={x1 - x0 + 44} height={16} fill={mixHex(trim, PALETTE.midnight, 0.2)} rx={2} />
    </g>
  );
};

const Lantern: React.FC<{ glow: number }> = ({ glow }) => {
  const x = L.lights.porch!.x;
  const y = L.lights.porch!.y;
  const metal = mixHex(PALETTE.midnight, PALETTE.earth, 0.25);
  return (
    <g>
      <rect x={x - 4} y={y - 70} width={8} height={40} fill={metal} />
      <path d={`M ${x - 26} ${y - 36} L ${x + 26} ${y - 36} L ${x + 18} ${y - 50} L ${x - 18} ${y - 50} Z`} fill={metal} />
      <rect x={x - 20} y={y - 36} width={40} height={64} fill={mixHex(PALETTE.warmth, PALETTE.light, glow)} rx={3} />
      <rect x={x - 2} y={y - 36} width={4} height={64} fill={metal} opacity={0.8} />
      <path d={`M ${x - 24} ${y + 28} L ${x + 24} ${y + 28} L ${x + 16} ${y + 38} L ${x - 16} ${y + 38} Z`} fill={metal} />
    </g>
  );
};

const Interior: React.FC = () => (
  <g>
    <rect x={doorLeft} y={door.top} width={door.width} height={door.bottom - door.top} fill="url(#fd-interior)" />
    <rect x={doorLeft} y={door.bottom - 70} width={door.width} height={70} fill={mixHex(PALETTE.earth, PALETTE.warmth, 0.35)} />
    {/* far interior doorway edge for depth */}
    <rect x={doorLeft + door.width * 0.62} y={door.top + 90} width={10} height={door.bottom - door.top - 160} fill={mixHex(PALETTE.warmth, PALETTE.earth, 0.5)} opacity={0.6} />
  </g>
);

const Back: React.FC<EnvSlotProps> = ({ state }) => {
  const dState = state.doors.front!;
  const sidings: number[] = [];
  for (let y = 604; y < 1440; y += 44) sidings.push(y);
  return (
    <g>
      <defs>
        <LinearV id="fd-sky" stops={[[0, PALETTE.midnight], [1, SHADES.nightSky]]} />
        <LinearV id="fd-wall" stops={[[0, mixHex(SHADES.wallExterior, PALETTE.midnight, 0.35)], [0.6, SHADES.wallExterior], [1, mixHex(SHADES.wallExterior, PALETTE.midnight, 0.2)]]} />
        <LinearV id="fd-window-glass" stops={[[0, PALETTE.light], [0.7, PALETTE.warmth], [1, mixHex(PALETTE.warmth, PALETTE.earth, 0.5)]]} />
        <LinearV id="fd-interior" stops={[[0, mixHex(PALETTE.warmth, PALETTE.earth, 0.3)], [0.45, PALETTE.light], [1, PALETTE.warmth]]} />
        <LinearV id="fd-porch" stops={[[0, mixHex(SHADES.floorDark, PALETTE.earth, 0.25)], [1, SHADES.floorDark]]} />
        <LinearV id="fd-eave-shadow" stops={[[0, PALETTE.midnight, 0.65], [1, PALETTE.midnight, 0]]} />
      </defs>
      <rect x={-200} y={-200} width={1480} height={800} fill="url(#fd-sky)" />
      {/* distant tree masses, matte */}
      <path d="M -80 600 C -60 380 40 300 120 330 C 170 220 300 240 320 360 C 380 360 420 440 410 600 Z" fill={mixHex(PALETTE.forest, PALETTE.midnight, 0.55)} />
      <path d="M 860 600 C 850 470 930 400 1000 430 C 1050 360 1160 380 1170 480 L 1170 600 Z" fill={mixHex(PALETTE.forest, PALETTE.midnight, 0.62)} />
      {/* facade */}
      <rect x={-200} y={560} width={1480} height={890} fill="url(#fd-wall)" />
      {sidings.map((y) => (
        <rect key={y} x={-200} y={y} width={1480} height={2} fill={PALETTE.midnight} opacity={0.22} />
      ))}
      {/* eave */}
      <path d="M -200 500 L 1280 500 L 1280 566 L -200 566 Z" fill={mixHex(PALETTE.midnight, PALETTE.forest, 0.25)} />
      <rect x={-200} y={556} width={1480} height={14} fill={SHADES.trim} />
      <rect x={-200} y={570} width={1480} height={90} fill="url(#fd-eave-shadow)" />
      <Window />
      {/* door frame */}
      <rect x={doorLeft - 18} y={door.top - 20} width={door.width + 36} height={door.bottom - door.top + 20} fill={SHADES.trim} />
      <rect x={doorLeft - 30} y={door.top - 34} width={door.width + 60} height={18} fill={mixHex(SHADES.trim, PALETTE.midnight, 0.15)} />
      <Door id="fd-front" layout={door} state={dState} faceLight={0.35}>
        <Interior />
      </Door>
      <Lantern glow={state.lights.porch! > 0.05 ? 1 : 0} />
      {/* planter */}
      <path d="M 938 1446 L 1012 1446 L 1004 1380 L 946 1380 Z" fill={mixHex(PALETTE.earth, PALETTE.midnight, 0.35)} />
      <path d="M 975 1384 C 930 1350 920 1290 948 1262 C 960 1310 972 1330 975 1384 Z M 975 1384 C 1000 1330 1030 1300 1040 1270 C 1048 1320 1020 1360 975 1384 Z M 975 1384 C 975 1320 985 1260 1000 1236 C 1008 1290 995 1340 975 1384 Z" fill={mixHex(PALETTE.forest, PALETTE.midnight, 0.2)} />
      {/* porch floor, perspective planks */}
      <rect x={-200} y={1440} width={1480} height={200} fill="url(#fd-porch)" />
      {[1452, 1468, 1488, 1512, 1542, 1578, 1620].map((y) => (
        <rect key={y} x={-200} y={y} width={1480} height={2} fill={PALETTE.midnight} opacity={0.28} />
      ))}
      <rect x={-200} y={1440} width={1480} height={8} fill={mixHex(PALETTE.midnight, SHADES.trim, 0.3)} />
      {/* porch lip, step and ground */}
      <rect x={-200} y={1640} width={1480} height={22} fill={SHADES.trim} />
      <rect x={-200} y={1662} width={1480} height={70} fill={mixHex(SHADES.floorDark, PALETTE.midnight, 0.35)} />
      <rect x={-200} y={1732} width={1480} height={400} fill={mixHex(PALETTE.midnight, PALETTE.forest, 0.35)} />
    </g>
  );
};

const FloorLight: React.FC<EnvSlotProps> = ({ state }) => {
  const spill = state.lights.doorSpill ?? 0;
  const gap = state.doors.front!.geom;
  const freeX = gap.quad[1]!.x;
  return (
    <g>
      <Glow id="fd-porchPool" light={L.lights.porchPool!} intensity={state.lights.porchPool!} strength={0.6} />
      <Glow id="fd-windowPool" light={L.lights.windowPool!} intensity={state.lights.windowPool!} strength={0.6} />
      {spill > 0.01 ? (
        <g style={{ mixBlendMode: "screen" }} opacity={r2(Math.min(1, spill) * 100) / 100}>
          <defs>
            <LinearV id="fd-spill" stops={[[0, PALETTE.light, 0.75], [1, PALETTE.light, 0]]} />
            <filter id="fd-spill-soft" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="14" />
            </filter>
          </defs>
          {/* light through the opening between the door's free edge and the frame */}
          <path filter="url(#fd-spill-soft)" d={`M ${r2(doorLeft)} ${door.bottom} L ${r2(freeX)} ${door.bottom} L ${r2(freeX + (freeX - 540) * 0.35)} 1650 L ${r2(doorLeft - 150)} 1650 Z`} fill="url(#fd-spill)" />
        </g>
      ) : null}
    </g>
  );
};

const Front: React.FC<EnvSlotProps> = () => (
  <g>
    {/* foreground shrubs, darker than anything behind them */}
    <path d="M -120 1920 L -120 1760 C -60 1690 20 1700 60 1740 C 110 1680 220 1700 240 1780 C 290 1790 320 1860 300 1920 Z" fill={mixHex(PALETTE.midnight, PALETTE.forest, 0.3)} />
    <path d="M 860 1920 C 850 1830 920 1790 980 1810 C 1020 1760 1130 1770 1160 1850 L 1160 1920 Z" fill={mixHex(PALETTE.midnight, PALETTE.forest, 0.25)} />
  </g>
);

const Atmosphere: React.FC<EnvSlotProps> = ({ state }) => {
  const dg = state.doors.front!.geom;
  return (
    <g>
      <Glow id="fd-porch" light={L.lights.porch!} intensity={state.lights.porch!} strength={0.5} />
      <Glow id="fd-window" light={L.lights.window!} intensity={state.lights.window!} strength={0.5} />
      <Glow
        id="fd-doorglow"
        light={{ ...L.lights.doorSpill!, x: (doorLeft + dg.quad[1]!.x) / 2, y: 1150, rx: 300, ry: 420 }}
        intensity={state.lights.doorSpill!}
        strength={0.35}
      />
      <Vignette strength={0.62} />
    </g>
  );
};

export const FrontDoorView: EnvironmentView = { Back, FloorLight, Front, Atmosphere };
