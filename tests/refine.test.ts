import { describe, expect, it } from "vitest";
import { AsrWord, alignWords } from "../src/pipeline/align";
import { resolveAnchor } from "../src/pipeline/anchors";
import { refineTimings } from "../src/pipeline/refine";
import { scriptWords } from "../src/pipeline/text";

// FIXTURE signals and timings: synthetic, seeded, not narration.
const RATE = 16000;
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32 - 0.5;
};
/** Noise bursts (speech stretches) over -60 dB room tone. */
const signal = (lengthMs: number, speech: [number, number][]) => {
  const rnd = seeded(3);
  const x = new Float32Array(Math.round((lengthMs / 1000) * RATE));
  for (let i = 0; i < x.length; i++) x[i] = rnd() * 0.002;
  for (const [a, b] of speech)
    for (let i = Math.round((a / 1000) * RATE); i < Math.round((b / 1000) * RATE); i++) x[i] = rnd() * 0.6 * (0.6 + 0.4 * Math.sin(i / 300));
  return x;
};
const asr = (rows: [string, number, number][]): AsrWord[] => rows.map(([text, s, e]) => ({ text: ` ${text}`, startMs: s, endMs: e, confidence: 0.9 }));

describe("signal timing correction", () => {
  // True speech: "He came home late." 200–1300 | pause | "The light was on." 2400–3400 | pause | "Inside," 4500–5100.
  const pcm = signal(6000, [[200, 1300], [2400, 3400], [4500, 5100]]);
  const script = scriptWords("He came home late. The light was on. Inside,");
  // Whisper-like error: words after a pause start where the previous word ended; a word smeared across the pause.
  const raw = asr([
    ["He", 200, 400], ["came", 400, 800], ["home", 800, 2000], ["late.", 2000, 2450],
    ["The", 2450, 2600], ["light", 2600, 2950], ["was", 2950, 3150], ["on.", 3150, 3400],
    ["Inside,", 3400, 5100],
  ]);

  it("moves every pause to the word it follows and starts words after pauses at the measured onset", () => {
    const r = refineTimings(alignWords(script, raw).words, pcm, RATE);
    expect(r.pauses.map((p) => p.afterText)).toEqual(["late.", "on."]);
    const w = Object.fromEntries(r.words.map((x) => [x.norm, x]));
    expect(w.late!.endMs).toBeCloseTo(1300, -2);
    expect(w.the!.startMs).toBeCloseTo(2400, -2);
    expect(w.inside!.startMs).toBeCloseTo(4500, -2);
    expect(w.inside!.endMs).toBeCloseTo(5100, -2);
    expect(r.inSilence).toEqual([]);
    expect(w.the!.edges).toEqual({ start: "pause", end: "inner" });
    expect(w.came!.edges).toEqual({ start: "inner", end: "inner" });
    // Inner boundaries stay ordered and inside their stretch.
    expect(w.he!.startMs! < w.came!.startMs! && w.came!.startMs! < w.home!.startMs! && w.home!.startMs! < w.late!.startMs!).toBe(true);
    expect(w.late!.startMs!).toBeLessThan(1300);
  });

  it("prefers a pause after punctuation to one inside a phrase", () => {
    // Here the ASR puts the "home|late" gap at the pause start; only "late." carries punctuation.
    const smeared = raw.map((x) => (x.text === " home" ? { ...x, endMs: 1300 } : x.text === " late." ? { ...x, startMs: 1300, endMs: 2450 } : x));
    const r = refineTimings(alignWords(script, smeared).words, pcm, RATE);
    expect(r.pauses[0]!.afterText).toBe("late.");
  });

  it("leaves unheard words untimed", () => {
    const partial = raw.filter((x) => x.text.trim() !== "light");
    const r = refineTimings(alignWords(script, partial).words, pcm, RATE);
    const light = r.words.find((x) => x.norm === "light")!;
    expect(light.status).toBe("missing");
    expect(light.startMs).toBeNull();
  });

  it("anchors on an inner edge warn; pause edges do not", () => {
    const r = refineTimings(alignWords(script, raw).words, pcm, RATE);
    const inner = resolveAnchor(r.words, { spoken: "came" });
    const pause = resolveAnchor(r.words, { spoken: "Inside" });
    expect(typeof inner !== "string" && inner.warning).toMatch(/continuous speech/);
    expect(typeof pause !== "string" && pause.warning).toBeFalsy();
  });
});
