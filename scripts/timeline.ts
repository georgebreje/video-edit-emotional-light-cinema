// npm run timeline -- <EP-xxx> [--hold-ms 800] [--dir <folder>] [--audio <file>]
// film.template.json + real alignment → film.json (timed scene graph) + timeline.json. Refuses stale or failed alignment.
import crypto from "node:crypto";
import fs from "node:fs";
import { AlignedWord } from "../src/pipeline/align";
import { TimedCaption } from "../src/pipeline/captions";
import { FilmTemplate, resolveEpisode } from "../src/pipeline/film";
import { VIDEO } from "../src/core/tokens";
import { episodePaths, fail, parseArgs, readJson, rel, staleness, writeJson } from "./lib/episode";
import { validateAgainst } from "./lib/schemas";

interface AlignmentFile {
  scriptSha256: string;
  audioSha256: string;
  audio: { durationMs: number };
  words: AlignedWord[];
  problems: string[];
  estimated: boolean;
}
interface CaptionsFile {
  alignmentSha256: string;
  cues: TimedCaption[];
}

const args = parseArgs();
const p = episodePaths(args);
const holdMs = Number(args.flags["hold-ms"] ?? VIDEO.finalHoldMs);
const alignment = readJson<AlignmentFile>(p.alignment);
const captions = readJson<CaptionsFile>(p.captions);
const template = readJson<FilmTemplate>(p.template);

const errs = [...staleness(p, alignment, "alignment.json")];
if (alignment.problems.length) errs.push(`alignment.json recorded problems; fix the voice/script and re-run align first: ${alignment.problems.join("; ")}`);
const alignmentSha256 = crypto.createHash("sha256").update(fs.readFileSync(p.alignment)).digest("hex");
if (captions.alignmentSha256 !== alignmentSha256) errs.push("captions.json was built from a different alignment.json; re-run align");
if (errs.length) fail(errs);

const r = resolveEpisode(template, {
  fps: VIDEO.fps,
  width: VIDEO.width,
  height: VIDEO.height,
  audioDurationMs: alignment.audio.durationMs,
  finalHoldMs: holdMs,
  words: alignment.words,
  captions: captions.cues,
  estimated: alignment.estimated,
  hashes: { scriptSha256: alignment.scriptSha256, audioSha256: alignment.audioSha256, alignmentSha256 },
});
for (const w of r.warnings) console.warn(`WARN ${w}`);
const schemaErrors = validateAgainst("timeline", r.timeline);
if (r.errors.length || schemaErrors.length) fail([...r.errors, ...schemaErrors]);
writeJson(p.film, r.film);
writeJson(p.timeline, r.timeline);
console.log(
  `timeline: ${r.timeline.durationFrames} frames (${(r.timeline.durationFrames / VIDEO.fps).toFixed(2)} s = audio ${alignment.audio.durationMs} ms + hold ${holdMs} ms), ` +
    `${r.timeline.scenes.length} shots, ${r.timeline.anchors.length} anchors, ${r.film.captions?.length ?? 0} captions, thumbnail @${r.timeline.thumbnailFrame}`,
);
console.log(`wrote ${rel(p.film)}, ${rel(p.timeline)}`);
