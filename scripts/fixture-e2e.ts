// npm run fixture:e2e [-- --full]
// End-to-end M4 check on the FIXTURE episode: offline fixture voice → align → timeline → render → package → QA.
// Default renders the 540×960 preview; --full renders the 1080×1920 final + thumbnail. Outputs in out/fixture/EP-FIXTURE/.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { synthesizeFixtureVoice } from "./lib/fixture-voice";
import { writeJson } from "./lib/episode";

const full = process.argv.includes("--full");
const SRC = path.resolve("tests/fixtures/EP-FIXTURE");
const DIR = path.resolve("out/fixture/EP-FIXTURE");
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
run("scripts/align.ts", "--asr", `fixture:${timings}`);
run("scripts/timeline.ts");
run("scripts/render-episode.ts", ...(full ? [] : ["--draft"]));
run("scripts/qa.ts", ...(full ? [] : ["--draft"]));
