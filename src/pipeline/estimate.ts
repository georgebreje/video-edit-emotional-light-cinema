// Estimated word timings for the ANIMATIC only (word-count / syllable heuristic). Pure, no I/O.
// These times are never real: everything built from them is marked estimated, and the final render, QA and
// packaging refuse it. The real timings come only from alignment of the owner's voice.
import { AlignedWord } from "./align";
import { ScriptWord, endsSentence } from "./text";

export interface EstimateOptions {
  leadMs: number;
  baseMs: number;
  perSyllableMs: number;
  gapMs: number;
  commaMs: number;
  dashMs: number;
  sentenceMs: number;
  tailMs: number;
}

/** Measured, warm narration: about 125–135 words per minute including pauses. */
export const DEFAULT_ESTIMATE: EstimateOptions = {
  leadMs: 350,
  baseMs: 90,
  perSyllableMs: 190,
  gapMs: 40,
  commaMs: 220,
  dashMs: 300,
  sentenceMs: 480,
  tailMs: 400,
};

/** Rough English syllable count (vowel groups, silent final e). Good enough for an estimate. */
export const syllables = (norm: string): number => {
  const w = norm.replace(/[^a-z]/g, "");
  if (!w) return 1;
  const groups = w.replace(/e$/, "").match(/[aeiouy]+/g);
  return Math.max(1, groups ? groups.length : 1);
};

export interface Estimate {
  words: AlignedWord[];
  /** Estimated length of the narration, including a short tail. */
  durationMs: number;
}

export const estimateTimings = (script: readonly ScriptWord[], o: EstimateOptions = DEFAULT_ESTIMATE): Estimate => {
  let t = o.leadMs;
  const words: AlignedWord[] = script.map((w) => {
    const startMs = t;
    const endMs = startMs + o.baseMs + o.perSyllableMs * syllables(w.norm);
    t = endMs + o.gapMs;
    if (endsSentence(w.punct)) t += o.sentenceMs;
    else if (/[—–]/.test(w.punct)) t += o.dashMs;
    else if (/[,;:]/.test(w.punct)) t += o.commaMs;
    return { i: w.i, text: w.text, norm: w.norm, punct: w.punct, status: "match", startMs, endMs };
  });
  const last = words[words.length - 1];
  return { words, durationMs: (last?.endMs ?? 0) + o.tailMs };
};
