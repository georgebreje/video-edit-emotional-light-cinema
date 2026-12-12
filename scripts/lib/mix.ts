// Mix record: which voice file build/narration.norm.wav was normalised from.
import fs from "node:fs";
import path from "node:path";
import { EpisodePaths, readJson, rel, writeJson } from "./episode";
import { sha256File } from "./media";

export const mixPaths = (p: EpisodePaths) => ({
  narration: path.join(p.build, "narration.norm.wav"),
  record: path.join(p.build, "mix.json"),
});

interface MixRecord {
  audioSha256: string;
  narration: string;
  narrationSha256: string;
  tracks: string[];
  loudnormPass1: Record<string, string>;
  mixedAt: string;
}

export const writeMix = (p: EpisodePaths, loudnorm: Record<string, string>): void => {
  const m = mixPaths(p);
  const rec: MixRecord = {
    audioSha256: sha256File(p.audio),
    narration: rel(m.narration),
    narrationSha256: sha256File(m.narration),
    tracks: ["narration"],
    loudnormPass1: loudnorm,
    mixedAt: new Date().toISOString(),
  };
  writeJson(m.record, rec);
};

/** The recorded mix, if it was made from the current voice file and the narration file is intact. */
export const freshMix = (p: EpisodePaths): MixRecord | null => {
  const m = mixPaths(p);
  if (!fs.existsSync(m.record) || !fs.existsSync(m.narration) || !fs.existsSync(p.audio)) return null;
  const rec = readJson<MixRecord>(m.record);
  return rec.audioSha256 === sha256File(p.audio) && rec.narrationSha256 === sha256File(m.narration) ? rec : null;
};
