// Word-level anchors: tie story data to real spoken words. Pure, no I/O.
// A missing, ambiguous or unheard anchor is an error; there is never a fallback to planned or typed times.
import { AlignedWord } from "./align";
import { normWord } from "./text";

export interface AnchorRef {
  /**
   * Verbatim phrase from script.txt (matching ignores case and punctuation). Named "spoken" so it can never be
   * confused with motion targets, which use { kind: "anchor", anchor: "<body point>" }.
   */
  spoken: string;
  /** Word inside the phrase to bind to (default: the first word). */
  word?: string;
  /** 1-based occurrence when the phrase appears more than once in the script. */
  occurrence?: number;
  /**
   * start: when the word starts (default). end: when it ends.
   * before: inside the pause before the word, for cuts that must not chop speech.
   */
  edge?: "start" | "end" | "before";
  /** Shift in milliseconds (e.g. -300 to start a reach just before the word). */
  offsetMs?: number;
}

export const isAnchorRef = (x: unknown): x is AnchorRef =>
  typeof x === "object" && x !== null && !Array.isArray(x) && typeof (x as { spoken?: unknown }).spoken === "string";

export interface ResolvedAnchor {
  ms: number;
  /** Script word index the anchor is bound to. */
  wordIndex: number;
  warning?: string;
}

/** Find the phrase; returns the index of its first word, or an error. */
export const findPhrase = (words: readonly AlignedWord[], phrase: string, occurrence?: number): number | string => {
  const p = phrase.split(/\s+/).map(normWord).filter(Boolean);
  if (!p.length) return `anchor "${phrase}" is empty`;
  const hits: number[] = [];
  for (let k = 0; k + p.length <= words.length; k++) if (p.every((n, j) => words[k + j]!.norm === n)) hits.push(k);
  if (!hits.length) return `anchor "${phrase}" is not in the script`;
  if (occurrence !== undefined) {
    const h = hits[occurrence - 1];
    return h === undefined ? `anchor "${phrase}" occurrence ${occurrence} does not exist (found ${hits.length})` : h;
  }
  if (hits.length > 1) return `anchor "${phrase}" is ambiguous (${hits.length} occurrences); add "occurrence"`;
  return hits[0]!;
};

export const resolveAnchor = (words: readonly AlignedWord[], ref: AnchorRef): ResolvedAnchor | string => {
  const at = findPhrase(words, ref.spoken, ref.occurrence);
  if (typeof at === "string") return at;
  const len = ref.spoken.split(/\s+/).map(normWord).filter(Boolean).length;
  let k = at;
  if (ref.word !== undefined) {
    const n = normWord(ref.word);
    const j = words.slice(at, at + len).findIndex((w) => w.norm === n);
    if (j < 0) return `anchor "${ref.spoken}": word "${ref.word}" is not in the phrase`;
    k = at + j;
  }
  const w = words[k]!;
  if (w.startMs === null || w.endMs === null) return `anchor "${ref.spoken}": word "${w.text}" was not heard in the audio, so it has no real time`;
  const edge = ref.edge ?? "start";
  let ms: number;
  if (edge === "start") ms = w.startMs;
  else if (edge === "end") ms = w.endMs;
  else {
    // Midpoint of the silence before the word (the previous heard word's end, or 0 at the very start).
    let prevEnd = 0;
    for (let q = k - 1; q >= 0; q--) {
      const e = words[q]!.endMs;
      if (e !== null) {
        prevEnd = e;
        break;
      }
    }
    ms = prevEnd + Math.max(0, w.startMs - prevEnd) / 2;
  }
  ms += ref.offsetMs ?? 0;
  const warnings: string[] = [];
  if (w.status === "substituted") warnings.push(`anchor "${ref.spoken}" bound to "${w.text}", heard as "${w.heard}"`);
  // An edge inside continuous speech is placed, not measured (±~200 ms); pause edges and "before" are measured.
  const side = edge === "end" ? "end" : "start";
  if (w.edges && edge !== "before" && w.edges[side] === "inner")
    warnings.push(`anchor "${ref.spoken}" uses the ${side} of "${w.text}" inside continuous speech (placed ±~200 ms, not measured): check it in the preview, or anchor to a pause`);
  const warning = warnings.length ? warnings.join("; ") : undefined;
  return { ms: Math.max(0, ms), wordIndex: k, ...(warning ? { warning } : {}) };
};

export const msToFrame = (ms: number, fps: number): number => Math.round((ms * fps) / 1000);
