// npm run mix -- <EP-xxx> [--dir <folder>] [--audio <file>]
// Audio mix: two-pass loudnorm of the narration (the only track; no music, ambience or SFX by default) into
// build/narration.norm.wav, recorded in build/mix.json. render:episode reuses it while the voice is unchanged.
import fs from "node:fs";
import { normalizeNarration } from "./lib/audio";
import { episodePaths, fail, parseArgs, rel } from "./lib/episode";
import { mixPaths, writeMix } from "./lib/mix";

try {
  const p = episodePaths(parseArgs());
  if (!fs.existsSync(p.audio)) fail(`voice file not found: ${p.audio}`);
  const m = mixPaths(p);
  fs.mkdirSync(p.build, { recursive: true });
  const loudnorm = normalizeNarration(p.audio, m.narration);
  writeMix(p, loudnorm);
  console.log(`mix: narration only, loudnorm ${loudnorm.pass2_i} LUFS / ${loudnorm.pass2_tp} dBTP before trim ${loudnorm.trim_db} dB → ${rel(m.narration)}`);
} catch (e) {
  fail((e as Error).message);
}
