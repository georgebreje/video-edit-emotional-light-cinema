// Media helpers: ffprobe / ffmpeg wrappers and hashing. Local tools only, no network.
import { execFileSync, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";

export const sha256File = (file: string): string =>
  crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

export interface ProbeStream {
  codec_type: string;
  codec_name: string;
  width?: number;
  height?: number;
  pix_fmt?: string;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  nb_frames?: string;
  duration?: string;
  sample_rate?: string;
  channels?: number;
}
export interface Probe {
  streams: ProbeStream[];
  format: { duration: string; size: string; format_name: string };
}

export const ffprobe = (file: string): Probe =>
  JSON.parse(
    execFileSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-count_frames", "-of", "json", file], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    }),
  ) as Probe;

export const ffmpeg = (args: string[]): void => {
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "inherit" });
};

/** Contact sheet: one tile every `every` frames, scaled tiles, grid cols×rows. */
export const contactSheet = (video: string, out: string, every: number, cols: number, rows: number, tileW: number): void => {
  ffmpeg([
    "-i", video,
    "-vf", `select='not(mod(n\\,${every}))',scale=${tileW}:-1,tile=${cols}x${rows}:padding=6:margin=6:color=0x0A161D`,
    "-frames:v", "1", "-update", "1", out,
  ]);
};

/** Extract exact frames (0-based frame numbers) from an encoded video as PNG. */
export const extractFrames = (video: string, frames: number[], outPattern: (f: number) => string): void => {
  for (const f of frames) {
    // FFmpeg ≥7 removed -vsync; -fps_mode passthrough is the replacement.
    ffmpeg(["-i", video, "-vf", `select='eq(n\\,${f})'`, "-fps_mode", "passthrough", "-frames:v", "1", "-update", "1", outPattern(f)]);
  }
};

/** ffmpeg prints small values in scientific notation (e.g. 7.71605e-06): the exponent must be parsed. */
export const parseYavg = (log: string): number[] =>
  [...log.matchAll(/lavfi\.signalstats\.YAVG=([0-9.]+(?:[eE][-+]?[0-9]+)?)/g)].map((m) => Number(m[1]));

export interface DiffStats {
  /** Number of frame-to-frame differences measured (frames − 1). */
  count: number;
  /** Mean absolute luma difference between consecutive frames (0–255 scale). */
  mean: number;
  max: number;
  /** Frame index (second frame of the pair) where the largest change occurs — expected at cuts. */
  maxAt: number;
  /** Indices of the largest changes, descending. */
  top: { frame: number; diff: number }[];
  /** Longest run of consecutive near-identical frames (possible freeze). */
  longestStill: number;
}

/**
 * Consecutive-frame luma difference (ffmpeg tblend + signalstats). Real measurement, used to find cuts,
 * pops (isolated spikes) and freezes. Parses ffmpeg's metadata log from stderr.
 */
export const frameDiffStats = (video: string): DiffStats => {
  const res = spawnSync(
    "ffmpeg",
    [
      "-hide_banner", "-i", video,
      "-vf", "scale=270:-1,format=gray,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG",
      "-f", "null", "-",
    ],
    { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
  );
  if (res.status !== 0) throw new Error(`ffmpeg frame diff failed: ${res.stderr}`);
  const vals: number[] = [];
  for (const v of parseYavg(res.stderr)) vals.push(v);
  if (vals.length === 0) throw new Error("ffmpeg produced no signalstats output");
  // tblend output frame i corresponds to the difference between input frames i and i+1.
  const indexed = vals.map((diff, i) => ({ frame: i + 1, diff }));
  const top = [...indexed].sort((a, b) => b.diff - a.diff).slice(0, 8);
  let longestStill = 0;
  let run = 0;
  for (const v of vals) {
    run = v < 0.05 ? run + 1 : 0;
    longestStill = Math.max(longestStill, run);
  }
  return {
    count: vals.length,
    mean: vals.reduce((s, v) => s + v, 0) / vals.length,
    max: top[0]!.diff,
    maxAt: top[0]!.frame,
    top,
    longestStill,
  };
};
