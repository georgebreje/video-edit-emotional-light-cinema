// npm run render:episode -- <EP-xxx> [--draft] [--dir <folder>] [--audio <file>]
// Silent render of film.json → two-pass loudnorm narration → mux (package) → thumbnail still.
// --draft writes preview.mp4 at 540×960; otherwise final.mp4 at 1080×1920 + thumbnail.png.
// Refuses estimated or stale timelines.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { Timeline } from "../src/pipeline/film";
import { FilmSpec } from "../src/scene/spec";
import { validateFilm } from "../src/scene/validate";
import { muxNarration, normalizeNarration } from "./lib/audio";
import { episodePaths, fail, parseArgs, readJson, rel, staleness, writeJson } from "./lib/episode";
import { sha256File } from "./lib/media";

const main = async () => {
  const args = parseArgs();
  const p = episodePaths(args);
  const draft = args.flags.draft === true;
  const timeline = readJson<Timeline>(p.timeline);
  const film = readJson<FilmSpec>(p.film);
  const errs: string[] = [];
  if (timeline.estimated) errs.push("timeline.json is estimated (animatic); final/preview renders need real alignment");
  errs.push(...staleness(p, timeline, "timeline.json"));
  const alignSha = crypto.createHash("sha256").update(fs.readFileSync(p.alignment)).digest("hex");
  if (timeline.alignmentSha256 !== alignSha) errs.push("timeline.json was built from a different alignment.json; re-run timeline");
  if (film.durationFrames !== timeline.durationFrames) errs.push("film.json and timeline.json disagree on duration; re-run timeline");
  errs.push(...validateFilm(film));
  if (errs.length) fail(errs);

  fs.mkdirSync(p.build, { recursive: true });
  const silent = path.join(p.build, draft ? "preview.silent.mp4" : "final.silent.mp4");
  const narration = path.join(p.build, "narration.norm.wav");
  const out = draft ? p.preview : p.final;
  if (!draft && fs.existsSync(out)) {
    // Never overwrite a delivered version without keeping it.
    const keep = path.join(p.dir, "versions");
    fs.mkdirSync(keep, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    fs.renameSync(out, path.join(keep, `final.${stamp}.mp4`));
    if (fs.existsSync(p.thumbnail)) fs.renameSync(p.thumbnail, path.join(keep, `thumbnail.${stamp}.png`));
    console.log(`kept previous final in ${rel(keep)}`);
  }

  const t0 = Date.now();
  const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts") });
  const inputProps = { film: film as unknown as Record<string, unknown> };
  const composition = await selectComposition({ serveUrl, id: "Episode", inputProps });
  let last = -10;
  await renderMedia({
    serveUrl,
    composition,
    inputProps,
    codec: "h264",
    pixelFormat: "yuv420p",
    crf: 18,
    imageFormat: "png",
    scale: draft ? 0.5 : 1,
    outputLocation: silent,
    overwrite: true,
    muted: true,
    onProgress: ({ progress }) => {
      const pct = Math.floor(progress * 100);
      if (pct >= last + 10) { last = pct; console.log(`[render${draft ? " draft" : ""}] ${pct}%`); }
    },
  });
  const loudnorm = normalizeNarration(p.audio, narration);
  muxNarration(silent, narration, out);
  if (!draft) {
    await renderStill({ serveUrl, composition, inputProps, frame: timeline.thumbnailFrame, output: p.thumbnail, imageFormat: "png", overwrite: true });
  }
  const record = {
    output: rel(out),
    sha256: sha256File(out),
    draft,
    renderedAt: new Date().toISOString(),
    seconds: (Date.now() - t0) / 1000,
    timelineSha256: sha256File(p.timeline),
    filmSha256: sha256File(p.film),
    narration: { file: rel(narration), loudnormPass1: loudnorm },
    thumbnail: draft ? null : { file: rel(p.thumbnail), frame: timeline.thumbnailFrame },
  };
  writeJson(path.join(p.build, draft ? "render-preview.json" : "render-final.json"), record);
  console.log(`wrote ${rel(out)}${draft ? "" : ` + ${rel(p.thumbnail)}`} in ${record.seconds.toFixed(1)} s`);
};

main().catch((e) => fail((e as Error).message));
