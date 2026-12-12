// npm run status [-- <EP-xxx>] [--dir <folder>]
// STATUS: actual engine + episode state from disk, last successful stage, blocker, stage freshness and next action.
import fs from "node:fs";
import { episodePaths, parseArgs, rel } from "./lib/episode";
import { stageState } from "./lib/pipeline";
import { episodeStages, parseBuildOptions } from "./lib/stages";
import { readManifest, readState } from "./lib/state";

const args = parseArgs();
const s = readState();
console.log(`engine: ${s.engineStatus}${s.engineStatus === "ENGINE_READY" ? "" : ` (milestone ${String(s.bootstrapMilestone ?? "?")})`}`);
if (s.bootstrapMilestones && typeof s.bootstrapMilestones === "object")
  for (const [k, v] of Object.entries(s.bootstrapMilestones as Record<string, string>)) console.log(`  ${k}: ${v}`);
console.log(`last successful check: ${String(s.lastSuccessfulCheck ?? "none")}`);
if (s.blocker) console.log(`engine blocker: ${s.blocker}`);

const id = args.positional[0] ?? s.activeEpisode;
if (!id) {
  console.log("active episode: none");
  console.log(`next: ${s.nextAction}`);
  process.exit(0);
}
const p0 = episodePaths({ positional: [id], flags: args.flags });
const m = readManifest(p0);
const recorded = (m as { buildOptions?: Record<string, string | true> } | null)?.buildOptions ?? {};
const p = typeof recorded.audio === "string" && args.flags.audio === undefined ? episodePaths({ positional: [id], flags: { ...args.flags, audio: recorded.audio } }) : p0;
if (!m) {
  console.log(`${id}: no manifest in ${rel(p.dir)}`);
  process.exit(0);
}
console.log(`\nepisode ${m.id}${m.title ? ` "${m.title}"` : ""}: ${m.status}${m.fixture ? " (FIXTURE voice)" : ""}${id === s.activeEpisode ? " [active]" : ""}`);
console.log(`  updated ${m.updatedAt}; last successful stage: ${m.lastSuccessfulStage ?? "none"}`);
if (m.blocker) console.log(`  blocker: ${m.blocker}`);
console.log(`  voice: ${fs.existsSync(p.audio) ? `present (${rel(p.audio)})` : `missing, expected at ${p.audio}`}`);
if (m.status !== "DRAFT") {
  const o = parseBuildOptions({ ...recorded, ...args.flags });
  console.log(`  stages (${o.preview ? "preview" : "final"}):`);
  for (const st of episodeStages(p, o, () => m.fixture)) console.log(`    ${stageState(st, m.stages[st.name]).padEnd(9)} ${st.name}`);
}
if (m.qa) console.log(`  QA: automated ${m.qa.automated}; visual ${m.qa.visualReview}; listening ${m.qa.listeningReview}`);
if (m.ownerApproval.approved) console.log(`  owner approval: ${m.ownerApproval.at}${m.ownerApproval.note ? ` (${m.ownerApproval.note})` : ""}`);
console.log(`next: ${m.nextAction}`);
