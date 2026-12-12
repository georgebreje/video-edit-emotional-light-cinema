import { describe, expect, it } from "vitest";
import { crossCorrelationLag, speechBounds } from "../src/pipeline/signal";

// FIXTURE signals: synthetic, seeded, not narration.
const RATE = 16000;
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32 - 0.5;
};

/** "Speech-like" bursts: band noise modulated at syllable rate, with a quiet breath and room tone around them. */
const fixture = (lengthS: number, bursts: [number, number][], breathAt?: number) => {
  const rnd = seeded(7);
  const x = new Float32Array(Math.round(lengthS * RATE));
  for (let i = 0; i < x.length; i++) x[i] = rnd() * 0.002; // room tone ≈ -60 dB
  for (const [a, b] of bursts) {
    for (let i = Math.round(a * RATE); i < Math.round(b * RATE); i++) {
      const t = i / RATE;
      x[i] = x[i]! + rnd() * 0.5 * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t)) + 0.2 * Math.sin(2 * Math.PI * 180 * t);
    }
  }
  if (breathAt !== undefined) for (let i = Math.round(breathAt * RATE); i < Math.round((breathAt + 0.25) * RATE); i++) x[i] = x[i]! + rnd() * 0.02;
  return x;
};

describe("speech bounds", () => {
  it("finds the real onset after a breath, and the end of speech", () => {
    const x = fixture(4, [[1.0, 1.8], [2.1, 3.2]], 0.6);
    const b = speechBounds(x, RATE)!;
    expect(Math.abs(b.startMs - 1000)).toBeLessThanOrEqual(20);
    expect(Math.abs(b.endMs - 3200)).toBeLessThanOrEqual(20);
  });
  it("returns null on silence", () => {
    expect(speechBounds(new Float32Array(RATE), RATE)).toBeNull();
  });
});

describe("cross-correlation sync", () => {
  it("recovers a known offset in either direction, to the sample", () => {
    const src = fixture(3, [[0.4, 1.1], [1.5, 2.6]]);
    for (const shift of [0, 37, -120, 533]) {
      const sig = new Float32Array(src.length);
      for (let i = 0; i < src.length; i++) {
        const j = i - shift;
        sig[i] = j >= 0 && j < src.length ? src[j]! * 0.7 : 0;
      }
      const r = crossCorrelationLag(sig, src, 800);
      expect(r.lag).toBe(shift);
      expect(r.score).toBeGreaterThan(0.5);
    }
  });
});
