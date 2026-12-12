// Phase A gate (START → AWAITING_VOICE): script rules, storyboard anchors, film template anchors, concept novelty.
// Pure: callers pass parsed files. Every error names the file and the thing to fix.
import { ENVIRONMENTS } from "../env/layouts";
import { isMotionName } from "../motion/motions";
import { AlignedWord } from "./align";
import { AnchorRef, findPhrase, isAnchorRef } from "./anchors";
import { ScriptWord, normWord, scriptWords } from "./text";

export const SCRIPT_WORDS = { min: 45, max: 85 };

export interface ScriptCheck {
  words: ScriptWord[];
  errors: string[];
}

/** script.txt: spoken English only (no labels, directions, SSML or brackets), 45–85 words. */
export const checkScript = (text: string): ScriptCheck => {
  const errors: string[] = [];
  const words = scriptWords(text);
  if (/[[\]<>{}()]/.test(text)) errors.push("script.txt contains brackets, parentheses or tags; it must be spoken text only");
  if (/^\s*[A-Z][A-Za-z .'-]{0,24}:\s/m.test(text)) errors.push("script.txt has a speaker label (e.g. 'NARRATOR:'); remove it");
  if (/\*|#|_{2,}/.test(text)) errors.push("script.txt contains markup characters (* # __)");
  if (words.length < SCRIPT_WORDS.min || words.length > SCRIPT_WORDS.max)
    errors.push(`script.txt has ${words.length} words; target ${SCRIPT_WORDS.min}–${SCRIPT_WORDS.max}`);
  return { words, errors };
};

/** Script words shaped like aligned words (no times) so anchor phrases can be looked up before any audio exists. */
const asAligned = (words: readonly ScriptWord[]): AlignedWord[] =>
  words.map((w) => ({ ...w, status: "match", startMs: null, endMs: null }));

export interface StoryboardLike {
  episodeId: string;
  title: string;
  beats: {
    id: string;
    anchor: string;
    environment: string;
    actors: string[];
    actions: { actor: string; motion: string; at?: { word?: string } }[];
  }[];
}

/** Every beat anchor is a verbatim phrase of the script; environments and motions exist in the registries. */
export const checkStoryboard = (sb: StoryboardLike, id: string, words: readonly ScriptWord[]): string[] => {
  const errs: string[] = [];
  const aw = asAligned(words);
  if (sb.episodeId !== id) errs.push(`storyboard.json episodeId is ${sb.episodeId}, expected ${id}`);
  const seen = new Set<string>();
  for (const b of sb.beats) {
    if (seen.has(b.id)) errs.push(`storyboard.json beat ${b.id}: duplicate id`);
    seen.add(b.id);
    const at = findPhrase(aw, b.anchor);
    // Ambiguity is fine at planning level (the film template picks the occurrence); absence is not.
    if (typeof at === "string" && !at.includes("ambiguous")) errs.push(`storyboard.json beat ${b.id}: ${at}`);
    if (!ENVIRONMENTS[b.environment]) errs.push(`storyboard.json beat ${b.id}: environment '${b.environment}' is not implemented (${Object.keys(ENVIRONMENTS).join(", ")})`);
    for (const a of b.actions) {
      if (!isMotionName(a.motion)) errs.push(`storyboard.json beat ${b.id}: motion '${a.motion}' is not in the motion registry; add a reusable motion with tests first`);
      if (!b.actors.includes(a.actor)) errs.push(`storyboard.json beat ${b.id}: action for '${a.actor}' who is not in the beat's actors`);
      if (a.at?.word) {
        const inPhrase = b.anchor.split(/\s+/).map(normWord).includes(normWord(a.at.word));
        if (!inPhrase) errs.push(`storyboard.json beat ${b.id}: action word '${a.at.word}' is not in the anchor phrase "${b.anchor}"`);
      }
    }
  }
  return errs;
};

/** Collect every AnchorRef in a film template, with its JSON path. */
export const collectAnchors = (node: unknown, path = ""): { path: string; ref: AnchorRef }[] => {
  if (isAnchorRef(node)) return [{ path, ref: node }];
  if (Array.isArray(node)) return node.flatMap((x, k) => collectAnchors(x, `${path}[${k}]`));
  if (node && typeof node === "object") return Object.entries(node).flatMap(([k, v]) => collectAnchors(v, path ? `${path}.${k}` : k));
  return [];
};

/** Template anchors resolve to script words (timing is checked later, against real audio). */
export const checkTemplateAnchors = (template: unknown, words: readonly ScriptWord[]): string[] => {
  const aw = asAligned(words);
  const errs: string[] = [];
  const all = collectAnchors(template);
  if (!all.length) errs.push("film.template.json has no word anchors; key moments must be bound to spoken words");
  for (const { path, ref } of all) {
    const at = findPhrase(aw, ref.spoken, ref.occurrence);
    if (typeof at === "string") {
      errs.push(`film.template.json ${path}: ${at}`);
      continue;
    }
    if (ref.word !== undefined) {
      const len = ref.spoken.split(/\s+/).map(normWord).filter(Boolean).length;
      if (!aw.slice(at, at + len).some((w) => w.norm === normWord(ref.word!))) errs.push(`film.template.json ${path}: word "${ref.word}" is not in "${ref.spoken}"`);
    }
  }
  return errs;
};

export interface ConceptEntry {
  id: string;
  status: string;
  format: string;
  perspective: string;
  hook: string;
  device: string;
  signatureLight: string;
  actors: string[];
  environments: string[];
  props: string[];
  payoff: string;
  scores: Record<string, number> | null;
  rejected: unknown[];
}
export interface ConceptRegistry {
  entries: ConceptEntry[];
  alreadyUsed: { devices: string[]; hooks: string[]; environments: string[]; perspectives: string[]; payoffLines: string[] };
}

/** Statuses whose settings may be reused (owner decision 2026-12-12, WORKFLOW.md A1). */
export const SETTING_REUSE_ALLOWED = new Set(["benchmark", "example"]);
const SCORE_KEYS = ["clarity", "distinctiveness", "emotionalStakes", "feasibility"];
const same = (a: string, b: string) => a.trim().toLowerCase().replace(/\s+/g, " ") === b.trim().toLowerCase().replace(/\s+/g, " ");

/** The concept for `id` is registered (active, scored, with rejected alternatives) and differs from past entries. */
export const checkConcept = (reg: ConceptRegistry, id: string, templateEnvironments: readonly string[]): string[] => {
  const errs: string[] = [];
  const k = reg.entries.findIndex((e) => e.id === id);
  if (k < 0) return [`state/concept-registry.json has no entry for ${id}; add the chosen concept before the script (WORKFLOW.md A1)`];
  const e = reg.entries[k]!;
  if (e.status !== "active") errs.push(`concept ${id} has status '${e.status}', expected 'active'`);
  if (!e.scores || SCORE_KEYS.some((s) => typeof e.scores![s] !== "number")) errs.push(`concept ${id}: scores must give ${SCORE_KEYS.join(", ")} (1–5)`);
  if (e.rejected.length < 2) errs.push(`concept ${id}: record the two rejected candidates (found ${e.rejected.length})`);
  for (const env of templateEnvironments) if (!e.environments.includes(env)) errs.push(`concept ${id}: film uses environment ${env}, not listed in the concept's environments`);
  const others = reg.entries.filter((x) => x.id !== id);
  for (const o of others) {
    if (same(o.device, e.device)) errs.push(`concept ${id}: same central device as ${o.id}`);
    if (same(o.hook, e.hook)) errs.push(`concept ${id}: same hook as ${o.id}`);
    if (!SETTING_REUSE_ALLOWED.has(o.status)) {
      const shared = e.environments.filter((x) => o.environments.includes(x));
      if (shared.length) errs.push(`concept ${id}: setting ${shared.join(", ")} already used by ${o.id}`);
    }
  }
  const prev = reg.entries.slice(0, k).reverse()[0] ?? others[others.length - 1];
  if (prev) {
    if (prev.perspective === e.perspective) errs.push(`concept ${id}: same perspective (${e.perspective}) as the most recent entry ${prev.id}`);
    if (same(prev.payoff, e.payoff)) errs.push(`concept ${id}: same ending as the most recent entry ${prev.id}`);
  }
  if (!reg.alreadyUsed.devices.some((d) => same(d, e.device))) errs.push(`concept registry alreadyUsed.devices does not list ${id}'s device yet`);
  if (!reg.alreadyUsed.hooks.some((d) => same(d, e.hook))) errs.push(`concept registry alreadyUsed.hooks does not list ${id}'s hook yet`);
  return errs;
};
