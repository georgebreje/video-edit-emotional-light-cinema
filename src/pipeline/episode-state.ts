// Episode state machine and manifest shape (WORKFLOW.md "States"). Pure, no I/O.

export const EPISODE_STATUSES = [
  "DRAFT",
  "AWAITING_VOICE",
  "ALIGNING",
  "ANIMATING",
  "RENDERING",
  "QA",
  "REVIEW_REQUIRED",
  "BLOCKED",
  "READY",
  "PUBLISHED",
] as const;
export type EpisodeStatus = (typeof EPISODE_STATUSES)[number];

/**
 * Allowed transitions. A build (CONTINUE) always restarts at ALIGNING and skips the stages that are still fresh,
 * so every state a build can end in may go back to ALIGNING. REVISE may go back to DRAFT from anywhere but PUBLISHED.
 * READY and PUBLISHED are set only on explicit owner approval / confirmation.
 */
const NEXT: Record<EpisodeStatus, readonly EpisodeStatus[]> = {
  DRAFT: ["DRAFT", "AWAITING_VOICE"],
  AWAITING_VOICE: ["AWAITING_VOICE", "ALIGNING", "DRAFT"],
  ALIGNING: ["ALIGNING", "ANIMATING", "AWAITING_VOICE", "BLOCKED", "DRAFT"],
  ANIMATING: ["ANIMATING", "RENDERING", "ALIGNING", "BLOCKED", "DRAFT"],
  RENDERING: ["RENDERING", "QA", "ALIGNING", "BLOCKED", "DRAFT"],
  QA: ["QA", "ANIMATING", "REVIEW_REQUIRED", "ALIGNING", "BLOCKED", "DRAFT"],
  REVIEW_REQUIRED: ["REVIEW_REQUIRED", "READY", "ALIGNING", "DRAFT"],
  BLOCKED: ["BLOCKED", "ALIGNING", "AWAITING_VOICE", "DRAFT"],
  READY: ["READY", "PUBLISHED", "ALIGNING", "DRAFT"],
  PUBLISHED: ["PUBLISHED"],
};

export const canTransition = (from: EpisodeStatus, to: EpisodeStatus): boolean => NEXT[from].includes(to);

export const assertTransition = (from: EpisodeStatus, to: EpisodeStatus): void => {
  if (!canTransition(from, to)) throw new Error(`illegal episode transition ${from} → ${to}`);
};

export interface StageRecord {
  /** Hash of everything the stage read (files, options, code). The stage is fresh while it is unchanged. */
  key: string;
  completedAt: string;
  outputs: string[];
}

export interface HistoryEntry {
  at: string;
  status: EpisodeStatus;
  note: string;
}

export interface EpisodeManifest {
  id: string;
  title: string | null;
  topic: string | null;
  status: EpisodeStatus;
  createdAt: string;
  updatedAt: string;
  /** True when the voice is a FIXTURE (engine test). A fixture episode can never become READY. */
  fixture: boolean;
  scriptSha256: string | null;
  audioSha256: string | null;
  audioDurationMs: number | null;
  alignmentProvider: string | null;
  fps: number;
  /** Number of final renders made (older ones are kept in versions/). */
  version: number;
  lastSuccessfulStage: string | null;
  blocker: string | null;
  nextAction: string;
  outputs: Record<string, string>;
  qa: { automated: string; visualReview: string; listeningReview: string; report: string | null } | null;
  ownerApproval: { approved: boolean; at: string | null; note: string | null };
  publication: { urls: string[]; confirmedAt: string | null };
  stages: Record<string, StageRecord>;
  /** Flags of the last build (asr, model, min-match, refine, hold-ms, preview), so STATUS judges freshness the same way. */
  buildOptions?: Record<string, string | true>;
  history: HistoryEntry[];
}

export const newManifest = (id: string, now: string, topic: string | null = null): EpisodeManifest => ({
  id,
  title: null,
  topic,
  status: "DRAFT",
  createdAt: now,
  updatedAt: now,
  fixture: false,
  scriptSha256: null,
  audioSha256: null,
  audioDurationMs: null,
  alignmentProvider: null,
  fps: 30,
  version: 0,
  lastSuccessfulStage: null,
  blocker: null,
  nextAction: "",
  outputs: {},
  qa: null,
  ownerApproval: { approved: false, at: null, note: null },
  publication: { urls: [], confirmedAt: null },
  stages: {},
  history: [{ at: now, status: "DRAFT", note: "episode created" }],
});

/** Move the manifest to a new status (validated) and log it. Repeating the same status only logs a changed note. */
export const setStatus = (m: EpisodeManifest, to: EpisodeStatus, now: string, note: string): EpisodeManifest => {
  assertTransition(m.status, to);
  const last = m.history[m.history.length - 1];
  const history = last && last.status === to && last.note === note ? m.history : [...m.history, { at: now, status: to, note }];
  return { ...m, status: to, updatedAt: now, history };
};

/** Next free episode id: one more than the highest EP-NNN in use (episode folders and registry ids). */
export const nextEpisodeId = (used: readonly string[]): string => {
  const n = Math.max(0, ...used.map((u) => /^EP-(\d{3,})$/.exec(u)).filter((m): m is RegExpExecArray => !!m).map((m) => Number(m[1])));
  return `EP-${String(n + 1).padStart(3, "0")}`;
};
