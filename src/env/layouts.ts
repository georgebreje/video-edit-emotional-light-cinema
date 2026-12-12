// Pure layout data for reusable environments. Renderers and the evaluator
// both read these, so door handles / light positions can never drift apart.
import { Vec } from "../core/math";

export interface DoorLayout {
  /** Hinge edge x. */
  hingeX: number;
  top: number;
  bottom: number;
  width: number;
  hinge: "left" | "right";
  /** "away": swings away from camera (edge recedes). "toward": swings into camera space. */
  swing: "away" | "toward";
  maxAngle: number;
  handleHeight: number; // fraction of door height from the bottom
}

export interface LightLayout {
  kind: "glow" | "pool" | "spill";
  x: number;
  y: number;
  rx: number;
  ry: number;
  color: "light" | "warmth" | "cool";
  intensity: number;
  /** Light only exists in proportion to how far this door is open. */
  door?: string;
}

export interface EnvLayout {
  name: string;
  /** Front ground line where main-depth actors stand. */
  groundY: number;
  /** Back-wall base line (background-depth actors stand here). */
  wallBaseY: number;
  doors: Record<string, DoorLayout>;
  lights: Record<string, LightLayout>;
  /** Default key light used for character shading. */
  key: Vec;
  /** Key light for background-depth actors (e.g. someone standing in a lit hallway). */
  keyBackground?: Vec;
}

export const FRONT_DOOR: EnvLayout = {
  name: "FrontDoor",
  groundY: 1480,
  wallBaseY: 1440,
  doors: {
    front: {
      hingeX: 800, top: 740, bottom: 1440, width: 232, hinge: "right", swing: "away",
      maxAngle: 1.25, handleHeight: 0.47,
    },
  },
  lights: {
    porch: { kind: "glow", x: 878, y: 905, rx: 360, ry: 360, color: "light", intensity: 0.85 },
    porchPool: { kind: "pool", x: 860, y: 1490, rx: 330, ry: 70, color: "light", intensity: 0.55 },
    window: { kind: "glow", x: 245, y: 1030, rx: 260, ry: 230, color: "warmth", intensity: 0.45 },
    windowPool: { kind: "pool", x: 250, y: 1500, rx: 260, ry: 55, color: "warmth", intensity: 0.3 },
    doorSpill: { kind: "spill", x: 684, y: 1440, rx: 240, ry: 260, color: "light", intensity: 0.95, door: "front" },
  },
  key: { x: 878, y: 905 },
};

export const LIVING_ROOM: EnvLayout = {
  name: "LivingRoom",
  groundY: 1480,
  wallBaseY: 1320,
  doors: {
    front: {
      hingeX: 40, top: 600, bottom: 1320, width: 220, hinge: "left", swing: "toward",
      maxAngle: 1.3, handleHeight: 0.47,
    },
    hall: {
      hingeX: 1062, top: 630, bottom: 1320, width: 176, hinge: "right", swing: "toward",
      maxAngle: 1.2, handleHeight: 0.47,
    },
  },
  lights: {
    lamp: { kind: "glow", x: 606, y: 905, rx: 420, ry: 420, color: "light", intensity: 0.8 },
    lampPool: { kind: "pool", x: 560, y: 1450, rx: 430, ry: 95, color: "light", intensity: 0.42 },
    moon: { kind: "pool", x: 400, y: 1395, rx: 170, ry: 40, color: "cool", intensity: 0.22 },
    hallSpill: { kind: "spill", x: 974, y: 1320, rx: 330, ry: 300, color: "light", intensity: 0.9, door: "hall" },
  },
  key: { x: 606, y: 905 },
  keyBackground: { x: 1040, y: 720 },
};

export const ENVIRONMENTS: Record<string, EnvLayout> = {
  FrontDoor: FRONT_DOOR,
  LivingRoom: LIVING_ROOM,
};

/** Geometry of a swinging door at an open amount (0..1). Screen-space quad + handle. */
export const doorGeometry = (d: DoorLayout, open: number) => {
  const theta = d.maxAngle * Math.max(0, Math.min(1, open));
  const dir = d.hinge === "right" ? -1 : 1; // direction from hinge to free edge
  const freeX = d.hingeX + dir * d.width * Math.cos(theta);
  const h = d.bottom - d.top;
  // Perspective: the free edge shrinks when receding, grows when coming toward camera.
  const k = (d.swing === "away" ? -0.1 : 0.12) * Math.sin(theta);
  const cy = (d.top + d.bottom) / 2;
  const freeTop = cy - (h / 2) * (1 + k);
  const freeBottom = cy + (h / 2) * (1 + k);
  const handleFrac = 0.88;
  const hx = d.hingeX + dir * d.width * handleFrac * Math.cos(theta);
  const handleYAtEdge = (top: number, bottom: number) => bottom - (bottom - top) * d.handleHeight;
  const edgeHandleY = handleYAtEdge(freeTop, freeBottom);
  const hingeHandleY = handleYAtEdge(d.top, d.bottom);
  const handle = { x: hx, y: hingeHandleY + (edgeHandleY - hingeHandleY) * handleFrac };
  return {
    theta,
    quad: [
      { x: d.hingeX, y: d.top },
      { x: freeX, y: freeTop },
      { x: freeX, y: freeBottom },
      { x: d.hingeX, y: d.bottom },
    ] as Vec[],
    handle,
    /** Normalised visible opening (0 closed → 1 fully open). */
    gap: Math.abs(d.width - d.width * Math.cos(theta)) / d.width,
  };
};
