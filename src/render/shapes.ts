import { Vec, r2 } from "../core/math";

const P = (p: Vec) => `${r2(p.x)} ${r2(p.y)}`;

/** Tapered capsule from a (radius ra) to b (radius rb). */
export const capsule = (a: Vec, b: Vec, ra: number, rb: number): string => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = Math.hypot(dx, dy);
  if (l < 1e-6) {
    const r = Math.max(ra, rb);
    return `M ${r2(a.x - r)} ${r2(a.y)} a ${r2(r)} ${r2(r)} 0 1 0 ${r2(2 * r)} 0 a ${r2(r)} ${r2(r)} 0 1 0 ${r2(-2 * r)} 0 Z`;
  }
  const nx = -dy / l;
  const ny = dx / l;
  const p1 = { x: a.x + nx * ra, y: a.y + ny * ra };
  const p2 = { x: b.x + nx * rb, y: b.y + ny * rb };
  const p3 = { x: b.x - nx * rb, y: b.y - ny * rb };
  const p4 = { x: a.x - nx * ra, y: a.y - ny * ra };
  return `M ${P(p1)} L ${P(p2)} A ${r2(rb)} ${r2(rb)} 0 0 0 ${P(p3)} L ${P(p4)} A ${r2(ra)} ${r2(ra)} 0 0 0 ${P(p1)} Z`;
};

/** Closed smooth path through points (centripetal-ish Catmull-Rom → cubic Bézier). */
export const smoothClosed = (pts: Vec[], tension = 0.5): string => {
  const n = pts.length;
  if (n < 3) return "";
  const at = (i: number) => pts[((i % n) + n) % n]!;
  let d = `M ${P(at(0))}`;
  for (let i = 0; i < n; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1 = { x: p1.x + ((p2.x - p0.x) * tension) / 3, y: p1.y + ((p2.y - p0.y) * tension) / 3 };
    const c2 = { x: p2.x - ((p3.x - p1.x) * tension) / 3, y: p2.y - ((p3.y - p1.y) * tension) / 3 };
    d += ` C ${P(c1)} ${P(c2)} ${P(p2)}`;
  }
  return d + " Z";
};

export const polygon = (pts: Vec[]): string => `M ${pts.map(P).join(" L ")} Z`;

/** Bilinear point inside a quad [q0 top-left(hinge), q1 top-right, q2 bottom-right, q3 bottom-left]. */
export const quadPoint = (q: Vec[], u: number, v: number): Vec => {
  const [q0, q1, q2, q3] = q as [Vec, Vec, Vec, Vec];
  const top = { x: q0.x + (q1.x - q0.x) * u, y: q0.y + (q1.y - q0.y) * u };
  const bot = { x: q3.x + (q2.x - q3.x) * u, y: q3.y + (q2.y - q3.y) * u };
  return { x: top.x + (bot.x - top.x) * v, y: top.y + (bot.y - top.y) * v };
};
export const subQuad = (q: Vec[], u0: number, u1: number, v0: number, v1: number): Vec[] => [
  quadPoint(q, u0, v0),
  quadPoint(q, u1, v0),
  quadPoint(q, u1, v1),
  quadPoint(q, u0, v1),
];
