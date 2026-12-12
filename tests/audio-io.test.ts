// Integration tests with the real local ffmpeg/ffprobe. Audio here is a synthetic FIXTURE, not narration.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decodeMono, measureLoudness, measureSync, muxNarration, normalizeNarration, probeAudio } from "../scripts/lib/audio";
import { speechBounds } from "../src/pipeline/signal";

const RATE = 16000;
let dir = "";
const f = (name: string) => path.join(dir, name);

/** Seeded speech-like bursts (band noise × syllable envelope + voiced tone), 6 s, mono. */
const writeFixture = (file: string) => {
  let seed = 11;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) - 0.5;
  const x = new Float32Array(6 * RATE);
  const bursts: [number, number][] = [[0.6, 1.5], [1.8, 2.9], [3.4, 4.2], [4.5, 5.4]];
  for (const [a, b] of bursts) for (let i = Math.round(a * RATE); i < Math.round(b * RATE); i++) {
    const t = i / RATE;
    x[i] = 0.25 * rnd() * (0.5 + 0.5 * Math.sin(2 * Math.PI * 5 * t)) + 0.12 * Math.sin(2 * Math.PI * (150 + 30 * Math.sin(3 * t)) * t);
  }
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "f32le", "-ar", String(RATE), "-ac", "1", "-i", "-", "-c:a", "pcm_s16le", file], {
    input: Buffer.from(x.buffer),
  });
};

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "elc-audio-"));
  writeFixture(f("voice.FIXTURE.wav"));
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("audio I/O (ffmpeg)", () => {
  it("probes and decodes the voice, finds speech bounds", () => {
    const p = probeAudio(f("voice.FIXTURE.wav"));
    expect(p.durationMs).toBe(6000);
    const b = speechBounds(decodeMono(f("voice.FIXTURE.wav")), RATE)!;
    expect(Math.abs(b.startMs - 600)).toBeLessThanOrEqual(20);
    expect(Math.abs(b.endMs - 5400)).toBeLessThanOrEqual(20);
  });

  it("rejects a file without audio", () => {
    fs.writeFileSync(f("broken.mp3"), "not audio");
    expect(() => probeAudio(f("broken.mp3"))).toThrow();
  });

  it("two-pass loudnorm reaches -16 LUFS with true peak below -1 dBTP", () => {
    normalizeNarration(f("voice.FIXTURE.wav"), f("norm.wav"));
    const l = measureLoudness(f("norm.wav"));
    expect(Math.abs(l.integratedLufs + 16)).toBeLessThanOrEqual(0.2);
    expect(l.truePeakDbtp).toBeLessThanOrEqual(-1);
  });

  it("measures 0 ms for aligned audio and catches a deliberate 120 ms delay", () => {
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", f("norm.wav"), "-af", "adelay=120:all=1", f("late.wav")]);
    const src = decodeMono(f("voice.FIXTURE.wav"));
    const ok = measureSync(decodeMono(f("norm.wav")), src, RATE, 600, 5400);
    const late = measureSync(decodeMono(f("late.wav")), src, RATE, 600, 5400);
    expect(ok.worstMs).toBeLessThanOrEqual(1);
    expect(late.lags.every((x) => Math.abs(x.lagMs - 120) <= 2)).toBe(true);
    expect(late.worstMs).toBeGreaterThan(33);
  });

  it("packages narration with a silent video: AAC, padded to the video length", () => {
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=black:s=108x192:r=30:d=7",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", f("silent.mp4")]);
    muxNarration(f("silent.mp4"), f("norm.wav"), f("out.mp4"));
    const p = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", f("out.mp4")], { encoding: "utf8" }));
    const a = p.streams.find((s: { codec_type: string }) => s.codec_type === "audio");
    expect(a.codec_name).toBe("aac");
    expect(Math.abs(Number(p.format.duration) - 7)).toBeLessThanOrEqual(0.1);
    const sync = measureSync(decodeMono(f("out.mp4")), decodeMono(f("voice.FIXTURE.wav")), RATE, 600, 5400);
    expect(sync.worstMs).toBeLessThanOrEqual(1000 / 30);
  });
});
