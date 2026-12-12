// Resumable stage runner for CONTINUE. Runs stages in order, stops at the first failure, and skips a stage whose
// recorded input key is unchanged and whose outputs still exist. Upstream outputs are downstream inputs, so a stage
// that re-runs (and changes its outputs) makes every dependent stage stale automatically.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { EpisodeStatus, StageRecord } from "../../src/pipeline/episode-state";

export class StageError extends Error {
  constructor(
    message: string,
    /**
     * blocked: the episode cannot go on until something is fixed. awaiting-voice: the owner's voice file is missing
     * (not a failure). incomplete: the agent still has deliverables to write (e.g. social copy).
     */
    readonly kind: "blocked" | "awaiting-voice" | "incomplete" = "blocked",
  ) {
    super(message);
  }
}

export interface Stage {
  name: string;
  /** Episode status while this stage runs. */
  status: EpisodeStatus;
  /** Input key; omitted = the stage always runs (cheap checks). */
  key?: () => string;
  outputs?: string[];
  run: () => void | Promise<void>;
}

export type StageState = "fresh" | "stale" | "never-run" | "always";

export const stageState = (s: Stage, rec: StageRecord | undefined, exists: (f: string) => boolean = (f) => fs.existsSync(f)): StageState => {
  if (!s.key) return "always";
  if (!rec) return "never-run";
  return rec.key === s.key() && (s.outputs ?? []).every((o) => exists(o)) ? "fresh" : "stale";
};

export interface RunHooks {
  /** Called before each stage (run or skipped). */
  onStage: (s: Stage, action: "run" | "skip") => void;
  /** Called after each successful stage with its new record (undefined for always-run stages). */
  onDone: (s: Stage, rec: StageRecord | undefined) => void;
  /** Called once when a stage fails; its old record must be dropped. */
  onFail: (s: Stage, err: StageError) => void;
}

export interface RunResult {
  ran: string[];
  skipped: string[];
  failed: { stage: string; error: string; kind: StageError["kind"] } | null;
  lastSuccessful: string | null;
}

export const runStages = async (
  stages: readonly Stage[],
  records: Readonly<Record<string, StageRecord>>,
  hooks: RunHooks,
  opts: { force?: boolean; exists?: (f: string) => boolean; now?: () => string } = {},
): Promise<RunResult> => {
  const exists = opts.exists ?? ((f: string) => fs.existsSync(f));
  const now = opts.now ?? (() => new Date().toISOString());
  const res: RunResult = { ran: [], skipped: [], failed: null, lastSuccessful: null };
  for (const s of stages) {
    if (!opts.force && stageState(s, records[s.name], exists) === "fresh") {
      hooks.onStage(s, "skip");
      res.skipped.push(s.name);
      res.lastSuccessful = s.name;
      continue;
    }
    hooks.onStage(s, "run");
    try {
      await s.run();
    } catch (e) {
      const err = e instanceof StageError ? e : new StageError((e as Error).message);
      hooks.onFail(s, err);
      res.failed = { stage: s.name, error: err.message, kind: err.kind };
      return res;
    }
    // The key is taken after the run: inputs are by definition unchanged by the stage itself.
    // Recorded paths are repo-relative (portable manifests); freshness uses the stage's own output paths.
    const outputs = (s.outputs ?? []).map((o) => path.relative(process.cwd(), o).replaceAll("\\", "/"));
    const rec = s.key ? { key: s.key(), completedAt: now(), outputs } : undefined;
    hooks.onDone(s, rec);
    res.ran.push(s.name);
    res.lastSuccessful = s.name;
  }
  return res;
};

/** Hash of files (path + content; a missing file hashes as "missing") and options. */
export const inputKey = (files: readonly string[], options: unknown = null): string => {
  const h = crypto.createHash("sha256");
  for (const f of files) {
    h.update(path.relative(process.cwd(), f).replaceAll("\\", "/"));
    h.update("\0");
    h.update(fs.existsSync(f) ? fs.readFileSync(f) : Buffer.from("missing"));
    h.update("\0");
  }
  h.update(JSON.stringify(options));
  return h.digest("hex");
};

/** Every file under the given folders (sorted), for code hashes. */
export const filesUnder = (...dirs: string[]): string[] => {
  const out: string[] = [];
  const walk = (d: string) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else out.push(f);
    }
  };
  for (const d of dirs) {
    if (fs.existsSync(d) && fs.statSync(d).isFile()) out.push(d);
    else walk(d);
  }
  return out.sort();
};
