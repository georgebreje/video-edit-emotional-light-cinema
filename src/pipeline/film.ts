// Episode film template (story data with word anchors) → timed FilmSpec + timeline. Pure, no I/O.
import { FilmSpec, ShotSpec } from "../scene/spec";
import { validateFilm } from "../scene/validate";
import { AlignedWord } from "./align";
import { AnchorRef, isAnchorRef, msToFrame, resolveAnchor } from "./anchors";
import { TimedCaption } from "./captions";

/**
 * film.template.json: a FilmSpec in which any frame value may be an AnchorRef instead of a number,
 * shot/clip "end" may be omitted (it runs to the next start), and durationFrames is derived from the audio.
 */
export interface FilmTemplate {
  id: string;
  shots: unknown[];
  /** Frame (or anchor) used for the thumbnail still. */
  thumbnail?: number | AnchorRef;
  /** Caption block top in px (safe area y 220..1500). */
  captionTop?: number;
}

export interface TimelineInput {
  fps: number;
  width: number;
  height: number;
  audioDurationMs: number;
  finalHoldMs: number;
  words: readonly AlignedWord[];
  captions: readonly TimedCaption[];
  /** True when word times are estimates (animatic only). Final render refuses an estimated timeline. */
  estimated: boolean;
  hashes: { scriptSha256: string; audioSha256: string | null; alignmentSha256: string };
}

export interface Timeline {
  fps: number;
  durationFrames: number;
  audioDurationMs: number;
  finalHoldMs: number;
  estimated: boolean;
  scriptSha256: string;
  audioSha256: string | null;
  alignmentSha256: string;
  thumbnailFrame: number;
  scenes: { beatId: string; startFrame: number; endFrame: number }[];
  anchors: { path: string; anchor: string; word: string; ms: number; frame: number }[];
}

export interface ResolvedEpisode {
  film: FilmSpec;
  timeline: Timeline;
  errors: string[];
  warnings: string[];
}

/** Replace every AnchorRef in the template with a frame number; records each binding. */
const resolveRefs = (
  node: unknown,
  path: string,
  words: readonly AlignedWord[],
  fps: number,
  out: { errors: string[]; warnings: string[]; anchors: Timeline["anchors"] },
): unknown => {
  if (isAnchorRef(node)) {
    const r = resolveAnchor(words, node);
    if (typeof r === "string") {
      out.errors.push(`${path}: ${r}`);
      return NaN;
    }
    if (r.warning) out.warnings.push(`${path}: ${r.warning}`);
    const frame = msToFrame(r.ms, fps);
    out.anchors.push({ path, anchor: node.spoken, word: words[r.wordIndex]!.text, ms: Math.round(r.ms), frame });
    return frame;
  }
  if (Array.isArray(node)) return node.map((x, k) => resolveRefs(x, `${path}[${k}]`, words, fps, out));
  if (node && typeof node === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node)) o[k] = resolveRefs(v, `${path}.${k}`, words, fps, out);
    return o;
  }
  return node;
};

export const resolveEpisode = (template: FilmTemplate, input: TimelineInput): ResolvedEpisode => {
  const { fps } = input;
  const out = { errors: [] as string[], warnings: [] as string[], anchors: [] as Timeline["anchors"] };
  const durationFrames = Math.ceil(((input.audioDurationMs + input.finalHoldMs) / 1000) * fps);
  const shots = resolveRefs(template.shots, "shots", input.words, fps, out) as ShotSpec[];
  const thumb = template.thumbnail === undefined ? undefined : (resolveRefs(template.thumbnail, "thumbnail", input.words, fps, out) as number);

  // Fill omitted ends: a clip runs to the next clip's start (or the shot end); a shot runs to the next shot.
  shots.forEach((s, k) => {
    if (s.end === undefined) s.end = k + 1 < shots.length ? shots[k + 1]!.start : durationFrames;
    for (const a of s.actors ?? []) {
      const clips = [...a.clips].sort((x, y) => x.start - y.start);
      clips.forEach((c, j) => {
        if (c.end === undefined) c.end = j + 1 < clips.length ? clips[j + 1]!.start : s.end;
      });
    }
  });

  // Cuts must not fall inside a heard word.
  for (const s of shots.slice(1)) {
    const t = (s.start / fps) * 1000;
    const w = input.words.find((x) => x.startMs !== null && x.endMs !== null && x.startMs < t && t < x.endMs);
    if (w) out.errors.push(`shot ${s.id}: cut at frame ${s.start} (${Math.round(t)} ms) falls inside the word "${w.text}"; use edge "before"`);
  }

  const film: FilmSpec = {
    id: template.id,
    fps,
    width: input.width,
    height: input.height,
    durationFrames,
    shots,
    ...(template.captionTop !== undefined ? { captionTop: template.captionTop } : {}),
    captions: input.captions.map((c) => ({
      startFrame: msToFrame(c.startMs, fps),
      endFrame: Math.min(durationFrames, msToFrame(c.endMs, fps)),
      lines: c.lines,
    })),
  };
  if (!out.errors.length) out.errors.push(...validateFilm(film));
  const lastSpeech = Math.max(0, ...input.words.map((w) => w.endMs ?? 0));
  const timeline: Timeline = {
    fps,
    durationFrames,
    audioDurationMs: input.audioDurationMs,
    finalHoldMs: input.finalHoldMs,
    estimated: input.estimated,
    ...input.hashes,
    thumbnailFrame: thumb ?? Math.min(durationFrames - 1, msToFrame(lastSpeech, fps)),
    scenes: shots.map((s) => ({ beatId: s.id, startFrame: s.start, endFrame: s.end })),
    anchors: out.anchors,
  };
  if (!(timeline.thumbnailFrame >= 0 && timeline.thumbnailFrame < durationFrames)) {
    out.errors.push(`thumbnail frame ${timeline.thumbnailFrame} is outside the film (0..${durationFrames - 1})`);
  }
  return { film, timeline, errors: out.errors, warnings: out.warnings };
};
