// npm run fixture:e2e [-- --full] [-- --asr whisper]
// End-to-end check on the FIXTURE episode: offline fixture voice, then the single build command (CONTINUE).
// Default renders the 540×960 preview; --full renders the 1080×1920 final + thumbnail. Outputs in out/fixture/EP-FIXTURE/.
// --asr whisper transcribes the fixture voice with local Whisper (+ signal timing correction) instead of using the
// synthesizer's timings, then compares every word start with that ground truth (timing-check.json).
// Outputs in out/fixture/EP-FIXTURE-whisper/.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { synthesizeFixtureVoice } from "./lib/fixture-voice";
import { alignWords } from "../src/pipeline/align";
import { scriptWords } from "../src/pipeline/text";
import { readJson, writeJson } from "./lib/episode";

const full = process.argv.includes("--full");
const whisper = process.argv.includes("whisper");
const SRC = path.resolve("tests/fixtures/EP-FIXTURE");
const DIR = path.resolve(whisper ? "out/fixture/EP-FIXTURE-whisper" : "out/fixture/EP-FIXTURE");
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
for (const f of ["script.txt", "film.template.json", "captions.override.json"]) fs.copyFileSync(path.join(SRC, f), path.join(DIR, f));

const audio = path.join(DIR, "voiceover.FIXTURE.wav");
const voice = synthesizeFixtureVoice(fs.readFileSync(path.join(DIR, "script.txt"), "utf8").trim(), audio, "Microsoft David Desktop", -2);
const timings = path.join(DIR, "asr.FIXTURE.json");
writeJson(timings, voice);
console.log(`FIXTURE voice: ${voice.words.length} words (${voice.source})`);

const run = (script: string, ...extra: string[]) =>
  execFileSync(process.execPath, [path.resolve("node_modules/tsx/dist/cli.mjs"), script, "EP-FIXTURE", "--dir", DIR, "--audio", audio, ...extra], { stdio: "inherit" });
// The whole of CONTINUE in one command (npm run build): voice → validate → align → timeline → mix → typecheck → render → qa → package.
run("scripts/build.ts", "--asr", whisper ? "whisper" : `fixture:${timings}`, ...(full ? [] : ["--preview"]));
if (whisper) {
  const truth = alignWords(scriptWords(fs.readFileSync(path.join(DIR, "script.txt"), "utf8")), voice.words).words;
  const got = readJson<{ words: { i: number; text: string; startMs: number | null; edges?: { start: string } }[] }>(path.join(DIR, "alignment.json")).words;
  const rows = got.map((w, k) => ({ i: w.i, text: w.text, edge: w.edges?.start ?? null, startMs: w.startMs, truthStartMs: truth[k]!.startMs, errorMs: w.startMs === null || truth[k]!.startMs === null ? null : w.startMs - truth[k]!.startMs! }));
  const abs = (sel: typeof rows) => sel.map((r) => Math.abs(r.errorMs ?? 1e9)).sort((a, b) => a - b);
  const stat = (x: number[]) => (x.length ? { median: x[x.length >> 1], max: x[x.length - 1] } : null);
  const check = { note: "word starts vs System.Speech synthesizer word starts (ground truth)", all: stat(abs(rows)), pauseEdges: stat(abs(rows.filter((r) => r.edge === "pause"))), innerEdges: stat(abs(rows.filter((r) => r.edge === "inner"))), words: rows };
  writeJson(path.join(DIR, "timing-check.json"), check);
  console.log(`timing vs ground truth: all ${JSON.stringify(check.all)}, pause edges ${JSON.stringify(check.pauseEdges)}, inner ${JSON.stringify(check.innerEdges)}`);
}
