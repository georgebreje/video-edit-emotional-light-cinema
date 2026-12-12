// Resolve an episode from ESTIMATED word timings (no voice yet). Used by the phase A gate (structure check) and by
// npm run animatic. Never writes the real alignment/captions/timeline files.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { VIDEO } from "../../src/core/tokens";
import { CaptionOverride, buildCaptions } from "../../src/pipeline/captions";
import { Estimate, estimateTimings } from "../../src/pipeline/estimate";
import { FilmTemplate, ResolvedEpisode, resolveEpisode } from "../../src/pipeline/film";
import { scriptWords } from "../../src/pipeline/text";
import { EpisodePaths, readJson } from "./episode";
import { sha256File } from "./media";

export const ANIMATIC_TAG = "ANIMATIC-ESTIMATED";
export const animaticPaths = (p: EpisodePaths) => {
  const j = (f: string) => path.join(p.dir, f);
  return {
    alignment: j(`alignment.${ANIMATIC_TAG}.json`),
    captions: j(`captions.${ANIMATIC_TAG}.json`),
    film: j(`film.${ANIMATIC_TAG}.json`),
    timeline: j(`timeline.${ANIMATIC_TAG}.json`),
    video: j(`animatic.${ANIMATIC_TAG}.mp4`),
    contactSheet: path.join(p.qaDir, `contact-sheet.${ANIMATIC_TAG}.png`),
  };
};

export interface EstimatedEpisode {
  estimate: Estimate;
  alignmentRecord: Record<string, unknown>;
  resolved: ResolvedEpisode;
  captionErrors: string[];
}

export const resolveEstimated = (p: EpisodePaths): EstimatedEpisode => {
  const script = fs.readFileSync(p.script, "utf8");
  const estimate = estimateTimings(scriptWords(script));
  const alignmentRecord = {
    episode: p.id,
    estimated: true,
    note: "ESTIMATED word timings (syllable heuristic, src/pipeline/estimate.ts). Animatic only: never a real alignment.",
    scriptSha256: sha256File(p.script),
    audioSha256: null,
    durationMs: estimate.durationMs,
    words: estimate.words,
  };
  const alignmentSha256 = crypto.createHash("sha256").update(JSON.stringify(alignmentRecord)).digest("hex");
  const override = fs.existsSync(p.captionsOverride) ? readJson<CaptionOverride>(p.captionsOverride) : undefined;
  const caps = buildCaptions(estimate.words, override);
  const resolved = resolveEpisode(readJson<FilmTemplate>(p.template), {
    fps: VIDEO.fps,
    width: VIDEO.width,
    height: VIDEO.height,
    audioDurationMs: estimate.durationMs,
    finalHoldMs: VIDEO.finalHoldMs,
    words: estimate.words,
    captions: caps.captions,
    estimated: true,
    hashes: { scriptSha256: alignmentRecord.scriptSha256, audioSha256: null, alignmentSha256 },
  });
  resolved.film.estimated = true;
  return { estimate, alignmentRecord, resolved, captionErrors: caps.errors };
};
