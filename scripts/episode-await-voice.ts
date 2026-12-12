// npm run episode:await-voice -- <EP-xxx> [--dir <folder>]
// End of START (WORKFLOW.md A4). Checks the phase A files, then sets AWAITING_VOICE and prints the script verbatim,
// the exact voice path and the voice direction. Exit 1 with every problem listed if anything is missing or wrong.
import fs from "node:fs";
import path from "node:path";
import { checkConcept, checkScript, checkStoryboard, checkTemplateAnchors, ConceptRegistry, StoryboardLike } from "../src/pipeline/start-check";
import { resolveEstimated } from "./lib/animatic";
import { episodePaths, fail, parseArgs, readJson, rel } from "./lib/episode";
import { sha256File } from "./lib/media";
import { validateAgainst } from "./lib/schemas";
import { readManifest, transition } from "./lib/state";

const VOICE_DIRECTION =
  "warm, intimate, measured; close and full-voiced at conversational level, never whispered or breathy. Do not use voice prompts such as \"softly\", \"whispers\" or \"quietly\".";

const p = episodePaths(parseArgs());
const m = readManifest(p);
if (!m) fail(`${rel(p.dir)}/manifest.json not found; run npm run episode:start`);
if (m!.status !== "DRAFT" && m!.status !== "AWAITING_VOICE") fail(`${p.id} is ${m!.status}; script changes after the voice stage go through REVISE`);

const errs: string[] = [];
const file = (f: string) => path.join(p.dir, f);
const need = (f: string) => {
  if (!fs.existsSync(f) || !fs.readFileSync(f, "utf8").trim()) {
    errs.push(`missing ${rel(f)}`);
    return false;
  }
  return true;
};

if (need(file("idea.md"))) {
  const idea = fs.readFileSync(file("idea.md"), "utf8");
  for (const k of ["hook", "payoff", "direction"]) if (!new RegExp(k, "i").test(idea)) errs.push(`idea.md does not record the ${k} (WORKFLOW.md A2)`);
}
let words: ReturnType<typeof checkScript>["words"] = [];
if (need(p.script)) {
  const s = checkScript(fs.readFileSync(p.script, "utf8"));
  words = s.words;
  errs.push(...s.errors);
}
let title: string | null = null;
if (need(file("storyboard.json")) && words.length) {
  const sb = readJson<StoryboardLike>(file("storyboard.json"));
  const se = validateAgainst("storyboard", sb);
  errs.push(...se.map((e) => `storyboard.json: ${e}`));
  if (!se.length) errs.push(...checkStoryboard(sb, p.id, words));
  title = sb.title ?? null;
}
let environments: string[] = [];
if (need(p.template) && words.length) {
  const template = readJson<{ shots: { environment: string }[] }>(p.template);
  environments = [...new Set(template.shots.map((s) => s.environment))];
  const anchorErrs = checkTemplateAnchors(template, words);
  errs.push(...anchorErrs);
  if (!anchorErrs.length) {
    // Structure check of the whole film against estimated timings (the real timings come from the voice).
    // Errors that only depend on where the estimate puts words (a cut inside a word, clips that overlap at the
    // estimated pace) are warnings here: the real voice decides, and timeline re-checks them against it. Structural
    // errors (unknown motion, door, light, actor, bad params) block. Fixed frame numbers mixed with anchors are the
    // usual cause; prefer anchors.
    const e = resolveEstimated(p);
    const timingOnly = (x: string) => /falls inside the word|overlap|end must be > start|integer start < end|shots cover|expected \d+ \(gap/.test(x);
    for (const w of [...e.resolved.warnings, ...e.resolved.errors.filter(timingOnly)]) console.warn(`WARN film.template.json (estimated timing): ${w}`);
    errs.push(...e.captionErrors.map((x) => `captions (estimated timing): ${x}`), ...e.resolved.errors.filter((x) => !timingOnly(x)).map((x) => `film.template.json: ${x}`));
  }
  const assets = readJson<{ implemented: { environments: Record<string, unknown> } }>("state/asset-registry.json");
  for (const env of environments) if (!assets.implemented.environments[env]) errs.push(`environment ${env} is not in state/asset-registry.json (implemented)`);
}
errs.push(...checkConcept(readJson<ConceptRegistry>("state/concept-registry.json"), p.id, environments));

if (errs.length) {
  console.error(`${p.id} is not ready for the voice (${errs.length} problem${errs.length > 1 ? "s" : ""}):`);
  fail(errs);
}

transition(p, m!, "AWAITING_VOICE", "phase A checks passed; waiting for the owner's voice file", {
  scriptSha256: sha256File(p.script),
  title,
  blocker: null,
});
const script = fs.readFileSync(p.script, "utf8").trim();
console.log(
  [
    `${p.id}${title ? ` "${title}"` : ""}: AWAITING_VOICE`,
    "",
    "Copy exactly this text into ElevenLabs (nothing else):",
    "-----",
    script,
    "-----",
    `${words.length} words. Voice direction: ${VOICE_DIRECTION}`,
    "",
    `Save the MP3 export at exactly:\n  ${path.resolve(p.audio)}`,
    "then send CONTINUE.",
  ].join("\n"),
);
