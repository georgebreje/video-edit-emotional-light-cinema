// Owner decisions, recorded by the agent only when the owner explicitly says so:
//   npm run episode:approve   -- <EP-xxx> [--note "<what the owner said>"]   REVIEW_REQUIRED → READY
//   npm run episode:published -- <EP-xxx> --url <link>[,<link>...]          READY → PUBLISHED
// Approval needs a non-fixture episode whose final, QA and deliverables are current. Updates the concept registry.
import { ConceptRegistry } from "../src/pipeline/start-check";
import { episodePaths, fail, parseArgs, readJson, staleness, writeJson } from "./lib/episode";
import { checkDeliverables } from "./lib/stages";
import { now, readManifest, readState, transition, writeState } from "./lib/state";

const action = process.argv[2];
const args = parseArgs(process.argv.slice(3));
const p = episodePaths(args);
const m = readManifest(p);
if (!m) fail(`no manifest for ${p.id}`);
const note = typeof args.flags.note === "string" ? args.flags.note : null;

const setConceptStatus = (status: string) => {
  const file = "state/concept-registry.json";
  const reg = readJson<ConceptRegistry>(file);
  const e = reg.entries.find((x) => x.id === p.id);
  if (!e) return;
  e.status = status;
  writeJson(file, reg);
};

if (action === "approve") {
  if (m!.status !== "REVIEW_REQUIRED") fail(`${p.id} is ${m!.status}; only REVIEW_REQUIRED can be approved`);
  if (m!.fixture) fail(`${p.id} uses a FIXTURE voice; it can never be READY`);
  const errs = [...checkDeliverables(p, false), ...staleness(p, readJson(p.timeline), "timeline.json")];
  if (errs.length) fail(errs);
  const at = now();
  transition(p, m!, "READY", `owner approved${note ? `: ${note}` : ""}`, { ownerApproval: { approved: true, at, note } });
  setConceptStatus("delivered");
  // The episode is finished from production's point of view: the next START may create a new one.
  const s = readState();
  if (s.activeEpisode === p.id) writeState({ ...s, activeEpisode: null, episodeStatus: null, nextAction: `${p.id} READY; owner publishes manually. Next: START for a new episode.` });
  console.log(`${p.id}: READY (approved ${at}). Publish manually; never auto-published.`);
} else if (action === "published") {
  if (m!.status !== "READY") fail(`${p.id} is ${m!.status}; only READY can be marked published`);
  const urls = typeof args.flags.url === "string" ? args.flags.url.split(",").map((u) => u.trim()).filter(Boolean) : [];
  if (!urls.length) fail("give the published link(s) with --url (only after the owner confirms publication)");
  transition(p, m!, "PUBLISHED", `owner confirmed publication${note ? `: ${note}` : ""}`, { publication: { urls, confirmedAt: now() } });
  setConceptStatus("published");
  console.log(`${p.id}: PUBLISHED (${urls.join(", ")})`);
} else fail("usage: episode-owner.ts approve|published <EP-xxx> ...");
