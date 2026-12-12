import { ENVIRONMENTS } from "../env/layouts";
import { MOTIONS, isMotionName } from "../motion/motions";
import { ACTOR_IDS } from "../rig/bodies";
import { FilmSpec } from "./spec";

/** Structural validation of an untrusted FilmSpec. Returns a list of human-readable errors (empty = valid). */
export const validateFilm = (film: FilmSpec): string[] => {
  const errs: string[] = [];
  const e = (m: string) => errs.push(m);
  if (!Number.isInteger(film.durationFrames) || film.durationFrames < 1) e("durationFrames must be a positive integer");
  if (film.fps !== 30) e("fps must be 30");
  if (!(film.width > 0 && film.height > 0)) e("width/height must be positive");

  // Shots must tile [0, durationFrames) exactly, in order.
  let cursor = 0;
  for (const s of film.shots) {
    if (s.start !== cursor) e(`shot ${s.id}: starts at ${s.start}, expected ${cursor} (gap/overlap)`);
    if (!(s.end > s.start)) e(`shot ${s.id}: end must be > start`);
    cursor = s.end;
    const env = ENVIRONMENTS[s.environment];
    if (!env) {
      e(`shot ${s.id}: unknown environment '${s.environment}'`);
      continue;
    }
    const ids = new Set<string>();
    for (const a of s.actors) {
      if (ids.has(a.id)) e(`shot ${s.id}: duplicate actor id '${a.id}'`);
      ids.add(a.id);
      if (!ACTOR_IDS.includes(a.kind)) e(`shot ${s.id}: actor ${a.id} has unknown kind '${a.kind}'`);
      if (a.facing !== 1 && a.facing !== -1) e(`shot ${s.id}: actor ${a.id} facing must be 1 or -1`);
      let last = -Infinity;
      for (const c of [...a.clips].sort((x, y) => x.start - y.start)) {
        if (!isMotionName(c.motion)) e(`shot ${s.id}: ${a.id} uses unknown motion '${c.motion}'`);
        else {
          try {
            MOTIONS[c.motion].parse(c.params);
          } catch (err) {
            e(`shot ${s.id}: ${a.id} ${c.motion}@${c.start}: ${(err as Error).message}`);
          }
        }
        if (!(Number.isInteger(c.start) && Number.isInteger(c.end) && c.end > c.start)) {
          e(`shot ${s.id}: ${a.id} ${c.motion} needs integer start < end`);
        }
        if (c.start < last) e(`shot ${s.id}: ${a.id} clips overlap at ${c.start}`);
        last = c.end;
        // Anchor/door targets must resolve.
        const p = (c.params ?? {}) as Record<string, unknown>;
        for (const k of ["target", "targetFar", "near", "far"]) {
          const t = p[k] as { kind?: string; actor?: string; door?: string } | undefined;
          if (!t || typeof t !== "object") continue;
          if (t.kind === "anchor" && t.actor && !s.actors.some((x) => x.id === t.actor)) {
            e(`shot ${s.id}: ${a.id} ${c.motion} targets missing actor '${t.actor}'`);
          }
        }
        if (typeof p.door === "string" && !env.doors[p.door]) e(`shot ${s.id}: no door '${p.door}' in ${env.name}`);
      }
    }
    for (const d of Object.keys(s.doors ?? {})) if (!env.doors[d]) e(`shot ${s.id}: no door '${d}' in ${env.name}`);
    for (const l of Object.keys(s.lights ?? {})) if (!env.lights[l]) e(`shot ${s.id}: no light '${l}' in ${env.name}`);
    for (const pr of s.props ?? []) {
      if (pr.heldBy && !s.actors.some((x) => x.id === pr.heldBy!.actor)) e(`shot ${s.id}: prop ${pr.id} holder missing`);
    }
  }
  if (cursor !== film.durationFrames) e(`shots cover ${cursor} frames, durationFrames is ${film.durationFrames}`);

  // Captions: ordered, non-overlapping, inside the film, ≤ 2 lines, no empty text.
  let capEnd = 0;
  for (const c of film.captions ?? []) {
    if (c.startFrame < capEnd) e(`caption at ${c.startFrame} overlaps previous cue`);
    if (!(c.endFrame > c.startFrame)) e(`caption at ${c.startFrame}: end must be > start`);
    if (c.endFrame > film.durationFrames) e(`caption at ${c.startFrame} ends after the film`);
    if (c.lines.length < 1 || c.lines.length > 2) e(`caption at ${c.startFrame}: must have 1–2 lines`);
    if (c.lines.some((l) => l.length === 0 || l.some((w) => !w.text.trim()))) e(`caption at ${c.startFrame}: empty text`);
    capEnd = c.endFrame;
  }
  if (film.captionTop !== undefined && !(film.captionTop >= 220 && film.captionTop <= 1380)) {
    e(`captionTop ${film.captionTop} is outside the caption safe area (220..1380 for a two-line block)`);
  }
  return errs;
};
