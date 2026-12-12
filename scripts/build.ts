// npm run build -- <EP-xxx> [--preview] [--force] [--asr whisper|fixture:<file>] [--model small.en] [--min-match 0.95]
//                            [--refine auto|on|off] [--hold-ms 800] [--dir <folder>] [--audio <file>]
// CONTINUE (WORKFLOW.md B) as one command: voice → validate → align → timeline → mix → typecheck → render → qa → package.
// Stops at the first failure and records it in manifest.json (and production-state.json for the active episode).
// Resumable: a stage whose inputs (files, options, code) are unchanged and whose outputs exist is skipped, so a
// repeated CONTINUE does nothing and never re-renders a delivered final. --preview renders the 540×960 draft only.
// Exit codes: 0 done, 1 failed/blocked, 2 waiting for the owner's voice file, 3 deliverables still to write.
import fs from "node:fs";
import path from "node:path";
import { EpisodeManifest } from "../src/pipeline/episode-state";
import { episodePaths, fail, parseArgs, readJson, rel } from "./lib/episode";
import { runStages, stageState } from "./lib/pipeline";
import { episodeStages, parseBuildOptions } from "./lib/stages";
import { createManifest, isProductionFolder, readManifest, saveManifest, transition } from "./lib/state";
import { sha256File } from "./lib/media";

const main = async () => {
  const args = parseArgs();
  const p = episodePaths(args);
  const o = parseBuildOptions(args.flags);
  const force = args.flags.force === true;

  let m = readManifest(p);
  if (!m) {
    if (isProductionFolder(p)) fail(`${rel(p.dir)}/manifest.json not found: start the episode with npm run episode:start, then npm run episode:await-voice -- ${p.id}`);
    // Test / fixture folders get a manifest on first build.
    m = createManifest(p, null);
    m = transition(p, m, "AWAITING_VOICE", "test folder: manifest created by build");
  }
  if (m.status === "DRAFT") fail(`${p.id} is DRAFT: phase A is not finished. Run npm run episode:await-voice -- ${p.id} first.`);
  if (m.status === "PUBLISHED") fail(`${p.id} is PUBLISHED; changes need a REVISE as a new version, not a rebuild`);
  if (m.scriptSha256 && fs.existsSync(p.script) && m.scriptSha256 !== sha256File(p.script))
    console.warn(`WARN script.txt changed since the voice was requested; the voice must match the new script (alignment will check)`);

  // Recorded so STATUS judges freshness with the same voice file and flags (dir is where the manifest lives).
  const { dir: _d, force: _f, ...buildOptions } = args.flags;
  if (typeof buildOptions.audio === "string") buildOptions.audio = rel(p.audio);
  m = saveManifest(p, { ...m, buildOptions });

  const isFixture = () => (fs.existsSync(p.alignment) ? readJson<{ fixture: boolean }>(p.alignment).fixture : false);
  const stages = episodeStages(p, o, isFixture);
  const done = new Set(["REVIEW_REQUIRED", "READY", ...(o.preview ? ["ANIMATING"] : [])]);
  const states = stages.map((s) => ({ s, st: stageState(s, m!.stages[s.name]) }));
  if (!force && done.has(m.status) && fs.existsSync(p.audio) && states.every((x) => x.st === "fresh" || x.st === "always")) {
    console.log(`${p.id} is ${m.status} and every stage is fresh: nothing to do (no re-render).`);
    for (const x of states) console.log(`  ${x.st.padEnd(9)} ${x.s.name}`);
    console.log(`next: ${m.nextAction}`);
    return;
  }
  if (m.status === "READY") {
    console.warn(`WARN ${p.id} was READY but its inputs changed: the owner's approval no longer covers the new output`);
    m = { ...m, ownerApproval: { approved: false, at: null, note: `withdrawn ${new Date().toISOString()}: inputs changed after approval` } };
  }

  console.log(`CONTINUE ${p.id} (${o.preview ? "preview 540×960" : "final 1080×1920"})${force ? " --force" : ""}`);
  const res = await runStages(stages, m.stages, {
    onStage: (s, action) => {
      if (m!.status !== s.status) m = transition(p, m!, s.status, `stage ${s.name}${action === "skip" ? " (fresh, skipped)" : ""}`);
      console.log(action === "skip" ? `= ${s.name}: fresh, skipped` : `> ${s.name}`);
    },
    onDone: (s, rec) => {
      const stagesNext = { ...m!.stages };
      if (rec) stagesNext[s.name] = rec;
      m = saveManifest(p, { ...m!, stages: stagesNext, lastSuccessfulStage: s.name, blocker: null });
    },
    onFail: (s, err) => {
      const stagesNext = { ...m!.stages };
      delete stagesNext[s.name];
      m = { ...m!, stages: stagesNext };
      if (err.kind === "awaiting-voice") m = transition(p, m, "AWAITING_VOICE", err.message, { blocker: null });
      else if (err.kind === "incomplete") m = transition(p, m, "QA", err.message, { blocker: err.message });
      else m = transition(p, m, "BLOCKED", `stage ${s.name} failed`, { blocker: `${s.name}: ${err.message}` });
    },
  }, { force });

  if (res.failed) {
    console.error(`\nSTOPPED at ${res.failed.stage} (last successful: ${res.lastSuccessful ?? "none"}): ${res.failed.error}`);
    console.error(`status ${m.status}: ${m.nextAction}`);
    process.exit(res.failed.kind === "awaiting-voice" ? 2 : res.failed.kind === "incomplete" ? 3 : 1);
  }

  const al = readJson<{ fixture: boolean; provider: string; audioSha256: string; audio: { durationMs: number } }>(p.alignment);
  const patch: Partial<EpisodeManifest> = {
    fixture: al.fixture,
    audioSha256: al.audioSha256,
    audioDurationMs: al.audio.durationMs,
    alignmentProvider: al.provider,
    blocker: null,
  };
  if (o.preview) {
    m = transition(p, m, "ANIMATING", "preview rendered and automated preview QA passed; visual inspection pending", {
      ...patch,
      outputs: { ...m.outputs, preview: rel(p.preview), previewQa: rel(path.join(p.qaDir, "quality-report-preview.md")) },
    });
  } else {
    const qa = readJson<{ automated: string; visualReview: string; listeningReview: string }>(p.qaJson);
    const versions = fs.existsSync(path.join(p.dir, "versions")) ? fs.readdirSync(path.join(p.dir, "versions")).filter((f) => f.startsWith("final.")).length : 0;
    const outputs: Record<string, string> = {};
    for (const f of [p.final, p.thumbnail, p.captions, p.srt, p.timeline, p.qualityReport, p.alignmentReport]) outputs[path.basename(f)] = rel(f);
    for (const f of ["facebook.txt", "instagram.txt", "tiktok.txt", "youtube.txt"]) if (fs.existsSync(path.join(p.dir, f))) outputs[f] = rel(path.join(p.dir, f));
    m = transition(p, m, "REVIEW_REQUIRED", al.fixture ? "FIXTURE run complete (engine test, never READY)" : "automated QA passed; visual inspection and owner playback pending", {
      ...patch,
      version: versions + 1,
      outputs,
      qa: { automated: qa.automated, visualReview: qa.visualReview, listeningReview: qa.listeningReview, report: rel(p.qualityReport) },
    });
  }
  console.log(`\n${p.id}: ${m.status} (ran ${res.ran.join(", ") || "nothing"}; skipped ${res.skipped.join(", ") || "nothing"})`);
  console.log(`next: ${m.nextAction}`);
};

main().catch((e) => fail((e as Error).message));
