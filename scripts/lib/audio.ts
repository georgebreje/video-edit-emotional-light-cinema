// Audio I/O with local ffmpeg/ffprobe only: probing, decoding, loudness, two-pass loudnorm, muxing.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import { crossCorrelationLag } from "../../src/pipeline/signal";
import { ffprobe } from "./media";

export interface AudioProbe {
  codec: string;
  durationMs: number;
  sampleRate: number;
  channels: number;
}

/** Probe the first audio stream; throws with a readable message if the file has none or does not decode. */
export const probeAudio = (file: string): AudioProbe => {
  let p;
  try {
    p = ffprobe(file);
  } catch (e) {
    throw new Error(`ffprobe could not read ${file}: ${(e as Error).message.split("\n")[0]}`);
  }
  const a = p.streams.find((s) => s.codec_type === "audio");
  if (!a) throw new Error(`${file} has no audio stream`);
  const durationMs = Math.round(Number(a.duration ?? p.format.duration) * 1000);
  if (!(durationMs > 0)) throw new Error(`${file}: audio duration is not positive`);
  return { codec: a.codec_name, durationMs, sampleRate: Number(a.sample_rate), channels: a.channels ?? 0 };
};

/** Decode to mono float32 at `rate` (whole file, or [fromS, fromS+durS]). Decoding the whole file also proves it decodes. */
export const decodeMono = (file: string, rate = 16000, fromS?: number, durS?: number): Float32Array => {
  const args = ["-v", "error", ...(fromS !== undefined ? ["-ss", String(fromS)] : []), "-i", file,
    ...(durS !== undefined ? ["-t", String(durS)] : []), "-ac", "1", "-ar", String(rate), "-f", "f32le", "-"];
  const buf = execFileSync("ffmpeg", args, { maxBuffer: 1 << 30 });
  return new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
};

/** Write a 16 kHz mono 16-bit WAV (whisper.cpp input format). */
export const toWhisperWav = (file: string, out: string): void => {
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", file, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", out]);
};

export interface Loudness {
  integratedLufs: number;
  truePeakDbtp: number;
  lra: number;
}

/** EBU R128 measurement with ffmpeg's ebur128 filter (true peak enabled). */
export const measureLoudness = (file: string): Loudness => {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-map", "0:a:0", "-af", "ebur128=peak=true", "-f", "null", "-"], {
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
  if (r.status !== 0) throw new Error(`ebur128 failed: ${r.stderr.slice(-400)}`);
  const summary = r.stderr.slice(r.stderr.lastIndexOf("Summary:"));
  const num = (re: RegExp) => {
    const m = summary.match(re);
    if (!m) throw new Error(`ebur128 summary missing ${re}`);
    return Number(m[1]);
  };
  return {
    integratedLufs: num(/I:\s+(-?[\d.]+(?:e[-+]?\d+)?|-inf)\s+LUFS/),
    lra: num(/LRA:\s+(-?[\d.]+)\s+LU/),
    truePeakDbtp: num(/Peak:\s+(-?[\d.]+|-inf)\s+dBFS/),
  };
};

export interface LoudnormTarget {
  i: number;
  tp: number;
  lra: number;
}
// True-peak target 0.5 dB below the -1 dBTP limit: AAC encoding can overshoot slightly.
export const DEFAULT_LOUDNESS: LoudnormTarget = { i: -16, tp: -1.5, lra: 11 };

/**
 * Two-pass loudnorm: measure, then apply with the measured values and linear=true (a single gain, no pumping).
 * Narration filter chain: 70 Hz high-pass only; nothing that changes timing. Output 48 kHz stereo PCM.
 */
export const normalizeNarration = (input: string, out: string, t: LoudnormTarget = DEFAULT_LOUDNESS): Record<string, string> => {
  const pre = "highpass=f=70";
  const probe = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", input, "-af",
    `${pre},loudnorm=I=${t.i}:TP=${t.tp}:LRA=${t.lra}:print_format=json`, "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 28 });
  if (probe.status !== 0) throw new Error(`loudnorm pass 1 failed: ${probe.stderr.slice(-400)}`);
  const json = probe.stderr.slice(probe.stderr.lastIndexOf("{"), probe.stderr.lastIndexOf("}") + 1);
  const m = JSON.parse(json) as Record<string, string>;
  const pass2 = `${out}.pass2.wav`;
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", input, "-af",
    `${pre},loudnorm=I=${t.i}:TP=${t.tp}:LRA=${t.lra}:linear=true:measured_I=${m.input_i}:measured_TP=${m.input_tp}:` +
      `measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset},aresample=48000`,
    "-ac", "2", "-c:a", "pcm_s16le", pass2]);
  // Measured 2026-12-12: pass 2 landed 0.8 dB under target on 16 kHz input. Trim the residual with one static gain,
  // never pushing the true peak above the target.
  const got = measureLoudness(pass2);
  const gain = Math.min(t.i - got.integratedLufs, t.tp - got.truePeakDbtp);
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", pass2, "-af", `volume=${gain.toFixed(2)}dB`, "-c:a", "pcm_s16le", out]);
  fs.rmSync(pass2, { force: true });
  return { ...m, pass2_i: String(got.integratedLufs), pass2_tp: String(got.truePeakDbtp), trim_db: gain.toFixed(2) };
};

/**
 * Package: mux the silent rendered video with the narration, padded with silence to the video length.
 * Video stream is copied untouched; audio is AAC 192k. Narration starts at t = 0 (sync is checked afterwards).
 */
export const muxNarration = (video: string, narration: string, out: string): void => {
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", video, "-i", narration,
    "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-af", "apad", "-shortest",
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", out]);
};

export interface SyncResult {
  lags: { at: number; lagMs: number; score: number }[];
  worstMs: number;
  weakestScore: number;
}

/**
 * Offset of the packaged audio relative to the source voice, measured by cross-correlation on 3 s windows every 4 s
 * between speech start and end (so drift shows up too). Positive lag: the packaged audio is late.
 */
export const measureSync = (packaged: Float32Array, source: Float32Array, rate: number, speechStartMs: number, speechEndMs: number): SyncResult => {
  const win = 3 * rate;
  const search = Math.round(0.5 * rate);
  const lags: SyncResult["lags"] = [];
  for (let t = speechStartMs / 1000; t + 3 <= speechEndMs / 1000 + 0.5 && Math.round(t * rate) + win <= source.length; t += 4) {
    const s0 = Math.round(t * rate);
    const ref = source.subarray(s0, s0 + win);
    const lo = Math.max(0, s0 - search);
    const seg = packaged.subarray(lo, s0 + win + search);
    const r = crossCorrelationLag(seg, ref, search + (s0 - lo));
    lags.push({ at: Number(t.toFixed(2)), lagMs: Math.round(((r.lag - (s0 - lo)) / rate) * 1000), score: Number(r.score.toFixed(2)) });
  }
  return {
    lags,
    worstMs: lags.length ? Math.max(...lags.map((x) => Math.abs(x.lagMs))) : Infinity,
    weakestScore: lags.length ? Math.min(...lags.map((x) => x.score)) : 0,
  };
};
