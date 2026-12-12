// Correct ASR word timings with the measured signal. Pure, deterministic, no I/O.
//
// Why: whisper.cpp token timestamps know the words but not the pauses. They routinely start the word after a pause
// at the end of the previous word (errors > 1 s measured on the fixture), which would move cuts and anchors.
// What is measured, not guessed: the pauses (silences) and the speech span. What is decided: which word gap each
// pause belongs to (dynamic programming over ASR gap times, punctuation and speaking rate). Inside a stretch of
// continuous speech, word boundaries are placed from the ASR's relative timing and letter counts ("inner" edges).
// Every decision is returned so the alignment report can show it.
import type { AlignedWord } from "./align";
import { silences as findSilences, speechBounds, toDb } from "./signal";

export interface RefineOptions {
  /** Silence threshold relative to the 10 ms RMS peak (dB below peak). */
  silenceBelowPeakDb: number;
  /** Shortest pause treated as a pause. */
  minSilenceMs: number;
}

export const DEFAULT_REFINE_OPTIONS: RefineOptions = { silenceBelowPeakDb: 30, minSilenceMs: 150 };

export interface PauseDecision {
  startMs: number;
  endMs: number;
  /** Index (script word i) of the word the pause follows, or null when the pause was judged to be inside speech. */
  afterWord: number | null;
  afterText: string | null;
  cost: number;
}

export interface Refinement {
  words: AlignedWord[];
  speech: { startMs: number; endMs: number };
  pauses: PauseDecision[];
  /** Words whose start moved by more than 1 frame (33 ms) from the ASR value. */
  moved: { i: number; text: string; asrStartMs: number; startMs: number; asrEndMs: number; endMs: number }[];
  /** Words still lying mostly inside a measured pause (should be empty). */
  inSilence: { i: number; text: string }[];
  totalCost: number;
}

const PUNCT_COST = (punct: string): number => (/[.!?…]/.test(punct) ? 0 : /[,;:—–]/.test(punct) ? 0.15 : 1);
const ignoreCost = (lenMs: number): number => 0.4 + (lenMs / 1000) * 2;
const letters = (w: AlignedWord): number => Math.max(1, w.norm.length) + 1;

export const refineTimings = (
  words: readonly AlignedWord[],
  pcm: Float32Array,
  rate: number,
  opts: RefineOptions = DEFAULT_REFINE_OPTIONS,
): Refinement => {
  const out = words.map((w) => ({ ...w }));
  const timed = out.filter((w) => w.startMs !== null && w.endMs !== null);
  const bounds = speechBounds(pcm, rate);
  if (!bounds || timed.length === 0) {
    return { words: out, speech: { startMs: 0, endMs: 0 }, pauses: [], moved: [], inSilence: [], totalCost: 0 };
  }
  const S = bounds.startMs;
  const E = bounds.endMs;
  const peakLin = 10 ** (bounds.peakDb / 20);
  const thrDb = toDb(peakLin) - opts.silenceBelowPeakDb;
  const pauses = findSilences(pcm, rate, thrDb, opts.minSilenceMs).filter(([a, b]) => a > S && b < E);
  const n = timed.length;
  const m = pauses.length;

  // ASR time of each word gap g (between timed[g-1] and timed[g]), g = 1..n-1.
  const gapTime = (g: number) => (timed[g - 1]!.endMs! + timed[g]!.startMs!) / 2;
  const totalLetters = timed.reduce((s, w) => s + letters(w), 0);
  const speechMs = E - S - pauses.reduce((s, [a, b]) => s + (b - a), 0);
  const globalRate = totalLetters / Math.max(1, speechMs);
  const prefLetters = [0];
  for (const w of timed) prefLetters.push(prefLetters[prefLetters.length - 1]! + letters(w));
  const prefIgnore = [0];
  for (const [a, b] of pauses) prefIgnore.push(prefIgnore[prefIgnore.length - 1]! + ignoreCost(b - a));

  // Node k: pause k (1..m) used at gap g; node 0 = speech start (gap 0); node m+1 = speech end (gap n).
  const nodeStart = (k: number) => (k === 0 ? S : k === m + 1 ? E : pauses[k - 1]![0]);
  const nodeEnd = (k: number) => (k === 0 ? S : k === m + 1 ? E : pauses[k - 1]![1]);
  // Cost of the speech segment between node k1 (gap g1) and node k2 (gap g2): words g1..g2-1, pauses between ignored.
  const segCost = (k1: number, g1: number, k2: number, g2: number): number => {
    const t0 = nodeEnd(k1);
    const t1 = nodeStart(k2);
    let ignoredMs = 0;
    for (let k = k1 + 1; k < k2; k++) ignoredMs += pauses[k - 1]![1] - pauses[k - 1]![0];
    const dur = Math.max(1, t1 - t0 - ignoredMs);
    const segRate = (prefLetters[g2]! - prefLetters[g1]!) / dur;
    return Math.abs(Math.log(segRate / globalRate)) * 0.5 + (prefIgnore[k2 - 1]! - prefIgnore[k1]!);
  };
  const useCost = (k: number, g: number): number => {
    const [a, b] = pauses[k - 1]!;
    return Math.abs(gapTime(g) - (a + b) / 2) / 1000 + PUNCT_COST(timed[g - 1]!.punct);
  };

  const INF = Number.POSITIVE_INFINITY;
  // best[k][g]: minimal cost with pause k used at gap g (k=0,g=0 start).
  const best: number[][] = Array.from({ length: m + 2 }, () => new Array(n + 1).fill(INF));
  const from: ([number, number] | null)[][] = Array.from({ length: m + 2 }, () => new Array(n + 1).fill(null));
  best[0]![0] = 0;
  for (let k = 1; k <= m + 1; k++) {
    const gs = k === m + 1 ? [n] : Array.from({ length: n - 1 }, (_, x) => x + 1);
    for (const g of gs) {
      const own = k === m + 1 ? 0 : useCost(k, g);
      for (let k1 = 0; k1 < k; k1++) {
        for (let g1 = 0; g1 < g; g1++) {
          if (best[k1]![g1] === INF) continue;
          const c = best[k1]![g1]! + segCost(k1, g1, k, g) + own;
          if (c < best[k]![g]!) { best[k]![g] = c; from[k]![g] = [k1, g1]; }
        }
      }
    }
  }

  // Backtrack the chosen pauses → segments.
  const chosen: { k: number; g: number }[] = [];
  let cur: [number, number] | null = [m + 1, n];
  while (cur) { chosen.unshift({ k: cur[0], g: cur[1] }); cur = from[cur[0]]![cur[1]]!; }
  const usedAt = new Map<number, number>(); // pause k → gap g
  for (const c of chosen) if (c.k >= 1 && c.k <= m) usedAt.set(c.k, c.g);

  // Inner boundaries (no pause between the words): half the ASR's relative position inside the stretch, half the
  // letter count. Measured on two System.Speech voices against synthesizer ground truth (2026-12-12): starts within
  // median 35-45 ms, worst 190 ms. Snapping to energy dips did not lower the worst case, so it is not done.
  for (let s = 0; s + 1 < chosen.length; s++) {
    const g1 = chosen[s]!.g;
    const g2 = chosen[s + 1]!.g;
    const t0 = nodeEnd(chosen[s]!.k);
    const t1 = nodeStart(chosen[s + 1]!.k);
    const seg = timed.slice(g1, g2);
    if (seg.length === 0) continue;
    const a0 = seg[0]!.startMs!;
    const span = Math.max(1, seg[seg.length - 1]!.endMs! - a0);
    const segLetters = seg.reduce((x, w) => x + letters(w), 0);
    let acc = 0;
    const cuts: number[] = [];
    for (let j = 1; j < seg.length; j++) {
      acc += letters(seg[j - 1]!);
      const rel = Math.min(1, Math.max(0, 0.5 * ((seg[j]!.startMs! - a0) / span) + 0.5 * (acc / segLetters)));
      const lo = (cuts.length ? cuts[cuts.length - 1]! : t0) + 40;
      cuts.push(Math.min(t1 - 40, Math.max(lo, Math.round((t0 + rel * (t1 - t0)) / 10) * 10)));
    }
    seg.forEach((w, j) => {
      w.startMs = j === 0 ? t0 : cuts[j - 1]!;
      w.endMs = j === seg.length - 1 ? t1 : cuts[j]!;
      w.edges = { start: j === 0 ? "pause" : "inner", end: j === seg.length - 1 ? "pause" : "inner" };
    });
  }

  const asrById = new Map(words.map((w) => [w.i, w]));
  const moved = timed
    .filter((w) => Math.abs(w.startMs! - asrById.get(w.i)!.startMs!) > 33 || Math.abs(w.endMs! - asrById.get(w.i)!.endMs!) > 33)
    .map((w) => ({ i: w.i, text: w.text, asrStartMs: asrById.get(w.i)!.startMs!, startMs: w.startMs!, asrEndMs: asrById.get(w.i)!.endMs!, endMs: w.endMs! }));
  const inSilence = timed
    .filter((w) => {
      const len = w.endMs! - w.startMs!;
      const quiet = pauses.reduce((x, [a, b]) => x + Math.max(0, Math.min(b, w.endMs!) - Math.max(a, w.startMs!)), 0);
      return len <= 0 || quiet / len > 0.5;
    })
    .map((w) => ({ i: w.i, text: w.text }));
  const pauseList: PauseDecision[] = pauses.map(([a, b], x) => {
    const g = usedAt.get(x + 1);
    return {
      startMs: a,
      endMs: b,
      afterWord: g === undefined ? null : timed[g - 1]!.i,
      afterText: g === undefined ? null : timed[g - 1]!.text,
      cost: Number((g === undefined ? ignoreCost(b - a) : useCost(x + 1, g)).toFixed(3)),
    };
  });
  return { words: out, speech: { startMs: S, endMs: E }, pauses: pauseList, moved, inSilence, totalCost: Number(best[m + 1]![n]!.toFixed(3)) };
};
