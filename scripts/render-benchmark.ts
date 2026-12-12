// Render the audio-independent visual benchmark (SILENT FIXTURE — no narration) and collect evidence.
// Usage: npm run render:benchmark [-- --draft-only]
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import film from "../src/fixtures/benchmark.film.json";
import { contactSheet, extractFrames, ffprobe, frameDiffStats, sha256File } from "./lib/media";

const OUT = path.resolve("proof/benchmark");
const draftOnly = process.argv.includes("--draft-only");
/** Re-collect evidence from existing MP4s without re-rendering. */
const skipRender = process.argv.includes("--skip-render");

interface Check {
  name: string;
  pass: boolean;
  detail: string;
}

const probeChecks = (file: string, w: number, h: number, frames: number): { checks: Check[]; probe: unknown } => {
  const p = ffprobe(file);
  const v = p.streams.find((s) => s.codec_type === "video");
  const a = p.streams.filter((s) => s.codec_type === "audio");
  const checks: Check[] = [];
  const c = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  c("has video stream", !!v, v ? v.codec_name : "none");
  if (v) {
    c("codec h264", v.codec_name === "h264", v.codec_name);
    c(`resolution ${w}x${h}`, v.width === w && v.height === h, `${v.width}x${v.height}`);
    c("pix_fmt yuv420p", v.pix_fmt === "yuv420p", String(v.pix_fmt));
    c("30 fps", v.r_frame_rate === "30/1", String(v.r_frame_rate));
    c(`frame count ${frames}`, Number(v.nb_frames) === frames, String(v.nb_frames));
    const dur = Number(p.format.duration);
    const expected = frames / 30;
    c("duration within 1 frame (+codec tolerance ≤100ms)", Math.abs(dur - expected) <= 0.1, `${dur.toFixed(3)}s vs ${expected.toFixed(3)}s`);
  }
  c("no audio track (silent fixture by design)", a.length === 0, `${a.length} audio streams`);
  c("file non-empty", fs.statSync(file).size > 50_000, `${fs.statSync(file).size} bytes`);
  return { checks, probe: p };
};

const main = async () => {
  fs.mkdirSync(path.join(OUT, "keyframes"), { recursive: true });
  const t0 = Date.now();
  const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts") });
  const composition = await selectComposition({ serveUrl, id: "Benchmark" });
  const evidence: Record<string, unknown> = {
    generatedAt: new Date().toISOString(),
    note: "SILENT VISUAL FIXTURE. Not narration. Captions are a typography sample, not timed to any audio.",
    film: film.id,
    durationFrames: composition.durationInFrames,
    host: { platform: process.platform, node: process.version, cpus: os.cpus().length },
    renders: [] as unknown[],
  };

  const variants = [
    { name: "draft", scale: 0.5, file: "benchmark-draft-540x960.SILENT-FIXTURE.mp4", w: 540, h: 960 },
    ...(draftOnly ? [] : [{ name: "full", scale: 1, file: "benchmark-1080x1920.SILENT-FIXTURE.mp4", w: 1080, h: 1920 }]),
  ];
  for (const v of variants) {
    const outputLocation = path.join(OUT, v.file);
    const start = Date.now();
    let lastPct = -10;
    if (skipRender && !fs.existsSync(outputLocation)) throw new Error(`--skip-render: missing ${outputLocation}`);
    if (!skipRender) await renderMedia({
      serveUrl,
      composition,
      codec: "h264",
      pixelFormat: "yuv420p",
      crf: 16,
      x264Preset: "slow",
      imageFormat: "png",
      scale: v.scale,
      outputLocation,
      overwrite: true,
      muted: true,
      onProgress: ({ progress }) => {
        const pct = Math.floor(progress * 100);
        if (pct >= lastPct + 10) {
          lastPct = pct;
          console.log(`[${v.name}] ${pct}%`);
        }
      },
    });
    const seconds = (Date.now() - start) / 1000;
    const { checks, probe } = probeChecks(outputLocation, v.w, v.h, composition.durationInFrames);
    const diff = frameDiffStats(outputLocation);
    (evidence.renders as unknown[]).push({
      variant: v.name,
      file: path.relative(process.cwd(), outputLocation).replaceAll("\\", "/"),
      sha256: sha256File(outputLocation),
      renderSeconds: skipRender ? null : seconds,
      reusedExistingRender: skipRender,
      checks,
      frameDiff: diff,
      probe,
    });
    console.log(`[${v.name}] done in ${seconds.toFixed(1)}s`);
    for (const c of checks) console.log(`  ${c.pass ? "PASS" : "FAIL"}  ${c.name}  (${c.detail})`);
    console.log(`  frame diff: mean ${diff.mean.toFixed(3)}, max ${diff.max.toFixed(2)} @${diff.maxAt}, longest still run ${diff.longestStill}`);
  }

  // Visual evidence from the encoded master (what the owner will actually see).
  const master = path.join(OUT, variants[variants.length - 1]!.file);
  contactSheet(master, path.join(OUT, "contact-sheet.png"), 15, 7, 4, 216);
  const keyframes = [0, 40, 60, 92, 112, 128, 150, 164, 165, 200, 236, 253, 268, 285, 302, 322, 342, 352, 360, 376, 400, 419];
  extractFrames(master, keyframes, (f) => path.join(OUT, "keyframes", `f${String(f).padStart(4, "0")}.png`));
  evidence.contactSheet = "proof/benchmark/contact-sheet.png (every 15th frame)";
  evidence.keyframes = keyframes;
  evidence.totalSeconds = (Date.now() - t0) / 1000;
  fs.writeFileSync(path.join(OUT, "evidence.json"), JSON.stringify(evidence, null, 2));
  const failed = (evidence.renders as { checks: Check[] }[]).flatMap((r) => r.checks).filter((c) => !c.pass);
  console.log(failed.length === 0 ? "ALL AUTOMATED CHECKS PASSED" : `${failed.length} CHECK(S) FAILED`);
  process.exit(failed.length === 0 ? 0 : 1);
};

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
