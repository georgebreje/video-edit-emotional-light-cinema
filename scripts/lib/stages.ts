// The CONTINUE stages (WORKFLOW.md B): voice → validate → align → timeline → mix → typecheck → render → qa → package.
// Each stage is a separate helper script run as a child process, so every step can also be run on its own.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { probeAudio } from "./audio";
import { EpisodePaths, readJson, rel } from "./episode";
import { mixPaths } from "./mix";
import { Stage, StageError, filesUnder, inputKey } from "./pipeline";
import { sha256File } from "./media";

export interface BuildOptions {
  preview: boolean;
  asr: string;
  model: string | null;
  minMatch: number;
  refine: string;
  holdMs: number | null;
}

const TSX = path.resolve("node_modules/tsx/dist/cli.mjs");

/** Run a helper script; on failure the stage error carries its ERROR lines (the reason the owner sees). */
export const runHelper = (script: string, args: string[]): void => {
  const r = spawnSync(process.execPath, [TSX, script, ...args], { stdio: ["ignore", "inherit", "pipe"], encoding: "utf8" });
  if (r.stderr) process.stderr.write(r.stderr);
  if (r.status !== 0) {
    const errs = (r.stderr ?? "").split(/\r?\n/).filter((l) => l.startsWith("ERROR ")).map((l) => l.slice(6));
    throw new StageError(errs.length ? errs.join("; ") : `${script} exited with code ${r.status}`);
  }
};

const CODE = {
  align: () => filesUnder("src/pipeline", "scripts/align.ts", "scripts/lib/asr.ts", "scripts/lib/audio.ts"),
  timeline: () => filesUnder("src", "scripts/timeline.ts", "config/style.tokens.json"),
  render: () => filesUnder("src", "config/style.tokens.json", "package-lock.json", "remotion.config.ts", "scripts/render-episode.ts", "scripts/lib/render.ts", "scripts/lib/audio.ts", "scripts/lib/mix.ts"),
  qa: () => filesUnder("src/pipeline", "scripts/qa.ts", "scripts/lib/audio.ts", "scripts/lib/media.ts"),
  typecheck: () => filesUnder("src", "scripts", "tests", "tsconfig.json", "package-lock.json"),
};

export const SOCIAL_FILES = ["facebook.txt", "instagram.txt", "tiktok.txt", "youtube.txt"] as const;

/** Deliverables check (WORKFLOW.md B4). Returns what is missing or wrong; empty = complete. */
export const checkDeliverables = (p: EpisodePaths, fixture: boolean): string[] => {
  const errs: string[] = [];
  const need = (f: string) => {
    if (!fs.existsSync(f) || fs.statSync(f).size === 0) errs.push(`missing ${rel(f)}`);
  };
  for (const f of [p.script, p.captions, p.srt, p.timeline, p.final, p.thumbnail, p.qualityReport, p.qaJson]) need(f);
  if (fs.existsSync(p.qaJson) && fs.existsSync(p.final)) {
    const qa = readJson<{ automated: string; videoSha256: string }>(p.qaJson);
    if (qa.automated !== "PASS") errs.push("qa.json: automated QA did not pass");
    if (qa.videoSha256 !== sha256File(p.final)) errs.push("qa.json was made for a different final.mp4; re-run qa");
  }
  if (fixture) return errs; // A FIXTURE run has no story files or social copy (and is never READY).
  need(path.join(p.dir, "idea.md"));
  need(path.join(p.dir, "storyboard.json"));
  const texts: string[] = [];
  for (const f of SOCIAL_FILES) {
    const file = path.join(p.dir, f);
    need(file);
    if (!fs.existsSync(file)) continue;
    const t = fs.readFileSync(file, "utf8").trim();
    texts.push(t);
    const ph = /\b(todo|tbd|lorem|placeholder|fixture|xxx)\b/i.exec(t);
    if (ph) errs.push(`${f}: placeholder text "${ph[0]}"`);
    const tags = t.match(/#\w+/g) ?? [];
    if (tags.length > 5) errs.push(`${f}: ${tags.length} hashtags (use them sparingly, ≤ 5)`);
    if (f === "youtube.txt") {
      const [title, ...rest] = t.split(/\r?\n/);
      if (!title || title.length > 100) errs.push("youtube.txt: first line must be a title of ≤ 100 characters");
      if (!rest.join("").trim()) errs.push("youtube.txt: a description must follow the title line");
    }
  }
  for (let a = 0; a < texts.length; a++)
    for (let b = a + 1; b < texts.length; b++) if (texts[a] === texts[b]) errs.push(`${SOCIAL_FILES[a]} and ${SOCIAL_FILES[b]} are identical; write each for its platform`);
  return errs;
};

export const episodeStages = (p: EpisodePaths, o: BuildOptions, fixture: () => boolean): Stage[] => {
  const common = [p.id, "--dir", p.dir, "--audio", p.audio];
  const video = o.preview ? p.preview : p.final;
  const narration = mixPaths(p);
  // A fixture timings file is an input like the audio; its path is keyed repo-relative so spelling does not matter.
  const asrFile = o.asr.startsWith("fixture:") ? path.resolve(o.asr.slice("fixture:".length)) : null;
  const asrKey = asrFile ? `fixture:${rel(asrFile)}` : o.asr;
  const alignFlags = ["--asr", o.asr, "--min-match", String(o.minMatch), "--refine", o.refine, ...(o.model ? ["--model", o.model] : [])];
  const stages: Stage[] = [
    {
      name: "voice",
      status: "ALIGNING",
      run: () => {
        if (!fs.existsSync(p.audio)) throw new StageError(`voice file not found: ${p.audio}`, "awaiting-voice");
        let d: number;
        try {
          d = probeAudio(p.audio).durationMs;
        } catch (e) {
          throw new StageError(`voice file does not decode: ${(e as Error).message}`);
        }
        if (!(d > 1000)) throw new StageError(`voice file is only ${d} ms long`);
        console.log(`voice: ${rel(p.audio)}, ${(d / 1000).toFixed(2)} s`);
      },
    },
    { name: "validate", status: "ALIGNING", run: () => runHelper("scripts/validate.ts", [...common, "--inputs"]) },
    {
      name: "align",
      status: "ALIGNING",
      key: () => inputKey([p.script, p.audio, p.captionsOverride, ...(asrFile ? [asrFile] : []), ...CODE.align()], { asr: asrKey, model: o.model, minMatch: o.minMatch, refine: o.refine }),
      outputs: [p.alignment, p.captions, p.srt, p.alignmentReport],
      run: () => runHelper("scripts/align.ts", [...common, ...alignFlags]),
    },
    {
      name: "timeline",
      status: "ANIMATING",
      key: () => inputKey([p.alignment, p.captions, p.template, ...CODE.timeline()], { holdMs: o.holdMs }),
      outputs: [p.film, p.timeline],
      run: () => runHelper("scripts/timeline.ts", [...common, ...(o.holdMs !== null ? ["--hold-ms", String(o.holdMs)] : [])]),
    },
    {
      name: "mix",
      status: "RENDERING",
      key: () => inputKey([p.audio, "scripts/mix.ts", "scripts/lib/audio.ts"]),
      outputs: [narration.narration, narration.record],
      run: () => runHelper("scripts/mix.ts", common),
    },
    {
      name: "typecheck",
      status: "RENDERING",
      key: () => inputKey(CODE.typecheck()),
      run: () => {
        const r = spawnSync(process.execPath, [path.resolve("node_modules/typescript/bin/tsc"), "--noEmit"], { stdio: "inherit" });
        if (r.status !== 0) throw new StageError("typecheck failed (tsc --noEmit); fix the code before rendering");
      },
    },
    {
      name: o.preview ? "render-preview" : "render",
      status: "RENDERING",
      key: () => inputKey([p.film, p.timeline, narration.narration, ...CODE.render()]),
      outputs: o.preview ? [p.preview] : [p.final, p.thumbnail],
      run: () => runHelper("scripts/render-episode.ts", [...common, ...(o.preview ? ["--draft"] : [])]),
    },
    {
      name: o.preview ? "qa-preview" : "qa",
      status: "QA",
      key: () => inputKey([video, p.timeline, p.film, p.alignment, p.captions, p.srt, p.audio, ...CODE.qa()], { preview: o.preview }),
      outputs: o.preview ? [path.join(p.qaDir, "qa-preview.json")] : [p.qaJson, p.qualityReport],
      run: () => runHelper("scripts/qa.ts", [...common, ...(o.preview ? ["--draft"] : [])]),
    },
  ];
  if (!o.preview)
    stages.push({
      name: "package",
      status: "QA",
      run: () => {
        const errs = checkDeliverables(p, fixture());
        if (errs.length) throw new StageError(`deliverables incomplete: ${errs.join("; ")}`, "incomplete");
        console.log(`package: all deliverables present${fixture() ? " (FIXTURE: media only)" : ""}`);
      },
    });
  return stages;
};

export const parseBuildOptions = (flags: Record<string, string | true>): BuildOptions => ({
  preview: flags.preview === true,
  asr: typeof flags.asr === "string" ? flags.asr : "whisper",
  model: typeof flags.model === "string" ? flags.model : null,
  minMatch: Number(flags["min-match"] ?? 0.95),
  refine: typeof flags.refine === "string" ? flags.refine : "auto",
  holdMs: flags["hold-ms"] !== undefined ? Number(flags["hold-ms"]) : null,
});
