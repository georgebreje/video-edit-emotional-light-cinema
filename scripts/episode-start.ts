// npm run episode:start [-- --topic "<owner topic>"]
// START (WORKFLOW.md A), first step: creates the one active episode folder + manifest (DRAFT). If an episode is
// already active it shows that episode's state instead of creating a duplicate. Refuses before ENGINE_READY.
import fs from "node:fs";
import path from "node:path";
import { nextEpisodeId } from "../src/pipeline/episode-state";
import { ConceptRegistry } from "../src/pipeline/start-check";
import { episodePaths, fail, parseArgs, readJson, rel } from "./lib/episode";
import { createManifest, readManifest, readState, writeState } from "./lib/state";

const args = parseArgs();
const topic = typeof args.flags.topic === "string" ? args.flags.topic : null;
const s = readState();
if (s.engineStatus !== "ENGINE_READY") fail(`engine is ${s.engineStatus}, not ENGINE_READY: finish BOOTSTRAP first (next: ${s.nextAction})`);

if (s.activeEpisode) {
  const p = episodePaths({ positional: [s.activeEpisode], flags: {} });
  const m = readManifest(p);
  console.log(`${s.activeEpisode} is already active (${m?.status ?? s.episodeStatus}); not creating another episode.`);
  console.log(`next: ${m?.nextAction ?? s.nextAction}`);
  process.exit(0);
}

const folders = fs.existsSync("episodes") ? fs.readdirSync("episodes").filter((f) => fs.statSync(path.join("episodes", f)).isDirectory()) : [];
const reg = readJson<ConceptRegistry>("state/concept-registry.json");
const id = nextEpisodeId([...folders, ...reg.entries.map((e) => e.id)]);
fs.mkdirSync(path.join("episodes", id), { recursive: true });
writeState({ ...s, activeEpisode: id, episodeStatus: "DRAFT" });
const p = episodePaths({ positional: [id], flags: {} });
const m = createManifest(p, topic);
console.log(`created ${rel(p.dir)}/ (${m.status})${topic ? ` for topic: ${topic}` : ""}`);
console.log(
  [
    "Phase A, in order (one agent, sequential roles; read each prompt first):",
    "  1. prompts/creative-director.md: 3 concepts, scored; idea.md; add the chosen one to state/concept-registry.json (status active) BEFORE the script",
    "  2. prompts/scriptwriter.md: script.txt (spoken English only, 45–85 words)",
    "  3. prompts/storyboard-director.md + prompts/animation-director.md: storyboard.json and film.template.json (word anchors, registered motions only)",
    `  4. npm run episode:await-voice -- ${id}   (checks everything above, then sets AWAITING_VOICE and prints the script)`,
    `  optional: npm run animatic -- ${id}   (silent draft from ESTIMATED timings, review only)`,
  ].join("\n"),
);
