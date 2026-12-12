// Engine + episode state on disk: state/production-state.json and episodes/<id>/manifest.json (both written atomically).
import fs from "node:fs";
import path from "node:path";
import { EpisodeManifest, EpisodeStatus, newManifest, setStatus } from "../../src/pipeline/episode-state";
import { EpisodePaths, readJson, rel, writeJson } from "./episode";

export const STATE_FILE = path.resolve("state/production-state.json");

export interface ProductionState {
  engineStatus: string;
  activeEpisode: string | null;
  episodeStatus: EpisodeStatus | null;
  nextAction: string;
  blocker: string | null;
  episodes?: { id: string; status: EpisodeStatus; manifest: string }[];
  [k: string]: unknown;
}

export const readState = (file = STATE_FILE): ProductionState => readJson<ProductionState>(file);
export const writeState = (s: ProductionState, file = STATE_FILE): void => writeJson(file, s);

export const manifestPath = (p: EpisodePaths): string => path.join(p.dir, "manifest.json");
export const readManifest = (p: EpisodePaths): EpisodeManifest | null =>
  fs.existsSync(manifestPath(p)) ? readJson<EpisodeManifest>(manifestPath(p)) : null;

/** Production episodes live in episodes/<id>/; anything else (fixtures, tests) never touches the production state. */
export const isProductionFolder = (p: EpisodePaths): boolean =>
  path.resolve(p.dir) === path.resolve("episodes", p.id);

export const now = (): string => new Date().toISOString();

/** Status → what the owner or agent does next. */
export const nextActionFor = (m: EpisodeManifest, p: EpisodePaths): string => {
  switch (m.status) {
    case "DRAFT":
      return `write idea.md, script.txt, storyboard.json and film.template.json in ${rel(p.dir)}/, register the concept, then run: npm run episode:await-voice -- ${m.id}`;
    case "AWAITING_VOICE":
      return `owner: save the voice as ${p.audio}, then send CONTINUE (npm run build -- ${m.id})`;
    case "BLOCKED":
      return `fix the blocker, then run: npm run build -- ${m.id}${m.blocker ? ` (blocker: ${m.blocker})` : ""}`;
    case "ANIMATING":
      return `inspect ${rel(path.join(p.qaDir, "contact-sheet-preview.png"))} and ${rel(path.join(p.qaDir, "phone-preview"))}/, repair if needed, then run: npm run build -- ${m.id}`;
    case "QA":
      return m.blocker ?? `finish QA, then run: npm run build -- ${m.id}`;
    case "REVIEW_REQUIRED":
      return m.fixture
        ? "FIXTURE voice: engine test only; never READY"
        : `owner: watch ${rel(p.final)} with sound and reply; on approval the agent runs: npm run episode:approve -- ${m.id}`;
    case "READY":
      return `owner: publish manually; after publication run: npm run episode:published -- ${m.id} --url <link>`;
    case "PUBLISHED":
      return "done; record performance only from data the owner provides";
    default:
      return `run: npm run build -- ${m.id}`;
  }
};

/** Persist the manifest and mirror the episode status into production-state.json when it is the active episode. */
export const saveManifest = (p: EpisodePaths, m: EpisodeManifest): EpisodeManifest => {
  const next = { ...m, nextAction: nextActionFor(m, p) };
  writeJson(manifestPath(p), next);
  if (!isProductionFolder(p) || !fs.existsSync(STATE_FILE)) return next;
  const s = readState();
  const list = (s.episodes ?? []).filter((e) => e.id !== m.id);
  list.push({ id: m.id, status: m.status, manifest: rel(manifestPath(p)) });
  list.sort((a, b) => a.id.localeCompare(b.id));
  const active = s.activeEpisode === m.id;
  writeState({
    ...s,
    episodes: list,
    ...(active ? { episodeStatus: m.status, nextAction: next.nextAction } : {}),
  });
  return next;
};

export const transition = (p: EpisodePaths, m: EpisodeManifest, to: EpisodeStatus, note: string, patch: Partial<EpisodeManifest> = {}): EpisodeManifest => {
  return saveManifest(p, { ...setStatus(m, to, now(), note), ...patch });
};

export const createManifest = (p: EpisodePaths, topic: string | null): EpisodeManifest => {
  return saveManifest(p, newManifest(p.id, now(), topic));
};
