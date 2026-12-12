// Reconcile an ASR transcript (real word timings) with the known script. Pure, no I/O.
// Times are only ever copied from ASR words; nothing is estimated or interpolated here.
import { ScriptWord, normWord } from "./text";

export interface AsrWord {
  text: string;
  startMs: number;
  endMs: number;
  confidence: number | null;
}

export type WordStatus = "match" | "substituted" | "missing";

export interface AlignedWord {
  i: number;
  text: string;
  norm: string;
  punct: string;
  status: WordStatus;
  /** Real times from the ASR word(s) matched to this script word; null when the word was not heard. */
  startMs: number | null;
  endMs: number | null;
  /** What the ASR heard in this slot (substituted words only, or merged tokens). */
  heard?: string;
  /** After signal refinement: whether each edge sits on a measured pause/speech edge or inside continuous speech. */
  edges?: { start: "pause" | "inner"; end: "pause" | "inner" };
}

export interface Alignment {
  words: AlignedWord[];
  /** ASR words with no counterpart in the script (extra or repeated speech). */
  extra: AsrWord[];
  /** Exact matches / script words. */
  matchRatio: number;
  counts: { match: number; substituted: number; missing: number; extra: number };
}

/**
 * Merge ASR tokens that belong to the previous word (leading apostrophe "'s", "'t", or a token without a leading
 * space marker that some decoders emit), and drop empty or punctuation-only tokens.
 */
export const cleanAsr = (words: readonly AsrWord[]): AsrWord[] => {
  const out: AsrWord[] = [];
  for (const w of words) {
    const t = w.text.trim();
    if (!normWord(t)) continue;
    const prev = out[out.length - 1];
    if (prev && /^['’]/.test(t)) {
      out[out.length - 1] = { ...prev, text: prev.text + t, endMs: Math.max(prev.endMs, w.endMs) };
      continue;
    }
    out.push({ ...w, text: t });
  }
  return out;
};

type Op =
  | { k: "match" | "sub"; s: number; a: number; n: 1 }
  | { k: "merge"; s: number; a: number; n: 2 } // two ASR words == one script word ("good night" / "goodnight")
  | { k: "split"; s: number; a: number } // one ASR word == two script words ("cannot" / "can not")
  | { k: "del"; s: number }
  | { k: "ins"; a: number };

/** Edit-distance alignment of script words against ASR words (match 0, merge/split 0, sub/ins/del 1). */
export const alignWords = (script: readonly ScriptWord[], asrRaw: readonly AsrWord[]): Alignment => {
  const asr = cleanAsr(asrRaw);
  const S = script.length;
  const A = asr.length;
  const an = asr.map((w) => normWord(w.text));
  const INF = Number.MAX_SAFE_INTEGER;
  const cost: number[][] = Array.from({ length: S + 1 }, () => new Array<number>(A + 1).fill(INF));
  const back: (Op | null)[][] = Array.from({ length: S + 1 }, () => new Array<Op | null>(A + 1).fill(null));
  cost[0]![0] = 0;
  const relax = (s: number, a: number, c: number, op: Op) => {
    if (c < cost[s]![a]!) {
      cost[s]![a] = c;
      back[s]![a] = op;
    }
  };
  for (let s = 0; s <= S; s++) {
    for (let a = 0; a <= A; a++) {
      const c = cost[s]![a]!;
      if (c === INF) continue;
      if (s < S && a < A) {
        const same = script[s]!.norm === an[a];
        relax(s + 1, a + 1, c + (same ? 0 : 1), { k: same ? "match" : "sub", s, a, n: 1 });
      }
      if (s < S && a + 1 < A && script[s]!.norm === an[a]! + an[a + 1]!) relax(s + 1, a + 2, c, { k: "merge", s, a, n: 2 });
      if (s + 1 < S && a < A && script[s]!.norm + script[s + 1]!.norm === an[a]) relax(s + 2, a + 1, c, { k: "split", s, a });
      if (s < S) relax(s + 1, a, c + 1, { k: "del", s });
      if (a < A) relax(s, a + 1, c + 1, { k: "ins", a });
    }
  }
  // Walk back.
  const ops: Op[] = [];
  let s = S;
  let a = A;
  while (s > 0 || a > 0) {
    const op = back[s]![a];
    if (!op) throw new Error("alignment backtrack failed");
    ops.push(op);
    if (op.k === "match" || op.k === "sub") { s--; a--; }
    else if (op.k === "merge") { s--; a -= 2; }
    else if (op.k === "split") { s -= 2; a--; }
    else if (op.k === "del") s--;
    else a--;
  }
  ops.reverse();

  const words: AlignedWord[] = script.map((w) => ({ ...w, status: "missing", startMs: null, endMs: null }));
  const extra: AsrWord[] = [];
  for (const op of ops) {
    if (op.k === "match" || op.k === "sub") {
      const x = asr[op.a]!;
      words[op.s] = {
        ...words[op.s]!,
        status: op.k === "match" ? "match" : "substituted",
        startMs: x.startMs,
        endMs: x.endMs,
        ...(op.k === "sub" ? { heard: x.text } : {}),
      };
    } else if (op.k === "merge") {
      const x = asr[op.a]!;
      const y = asr[op.a + 1]!;
      words[op.s] = { ...words[op.s]!, status: "match", startMs: x.startMs, endMs: y.endMs, heard: `${x.text} ${y.text}` };
    } else if (op.k === "split") {
      // One ASR word covers two script words. Its real boundaries bound the pair; the inner boundary is not known,
      // so both words carry the full span rather than an invented split point.
      const x = asr[op.a]!;
      for (const k of [op.s, op.s + 1]) words[k] = { ...words[k]!, status: "match", startMs: x.startMs, endMs: x.endMs, heard: x.text };
    } else if (op.k === "ins") extra.push(asr[op.a]!);
  }
  const count = (st: WordStatus) => words.filter((w) => w.status === st).length;
  const counts = { match: count("match"), substituted: count("substituted"), missing: count("missing"), extra: extra.length };
  return { words, extra, matchRatio: S ? counts.match / S : 1, counts };
};
