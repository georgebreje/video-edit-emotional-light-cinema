// npm run render:episode -- <EP-xxx> [--draft] [--dir <folder>] [--audio <file>]
// Silent render of film.json → two-pass loudnorm narration → mux (package) → thumbnail still.
// --draft writes preview.mp4 at 540×960; otherwise final.mp4 at 1080×1920 + thumbnail.png.
// Refuses estimated or stale timelines.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Timeline } from "../src/pipeline/film";
import { FilmSpec } from "../src/scene/spec";
import { validateFilm } from "../src/scene/validate";
import { muxNarration, normalizeNarration } from "./lib/audio";
import { freshMix, mixPaths, writeMix } from "./lib/mix";
import { prepareFilm, renderFrame, renderSilent } from "./lib/render";
import { episodePaths, fail, parseArgs, readJson, rel, staleness, writeJson } from "./lib/episode";
import { sha256File } from "./lib/media";

const main = async () => {
  const args = parseArgs();
  const p = episodePaths(args);
  const draft = args.flags.draft === true;
  const timeline = readJson<Timeline>(p.timeline);
  const film = readJson<FilmSpec>(p.film);
  const errs: string[] = [];
  if (timeline.estimated || film.estimated) errs.push("timeline/film is estimated (animatic); final/preview renders need real alignment");
  errs.push(...staleness(p, timeline, "timeline.json"));
  const alignSha = crypto.createHash("sha256").update(fs.readFileSync(p.alignment)).digest("hex");
  if (timeline.alignmentSha256 !== alignSha) errs.push("timeline.json was built from a different alignment.json; re-run timeline");
  if (film.durationFrames !== timeline.durationFrames) errs.push("film.json and timeline.json disagree on duration; re-run timeline");
  errs.push(...validateFilm(film));
  if (errs.length) fail(errs);

  fs.mkdirSync(p.build, { recursive: true });
  const silent = path.join(p.build, draft ? "preview.silent.mp4" : "final.silent.mp4");
  const narration = mixPaths(p).narration;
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
  const f = await prepareFilm(film);
  await renderSilent(f, silent, draft ? 0.5 : 1, draft ? "render draft" : "render");
  // The mix stage (npm run mix) normally made the narration already; re-make it only if the voice changed since.
  let mix = freshMix(p);
  if (!mix) {
    writeMix(p, normalizeNarration(p.audio, narration));
    mix = freshMix(p)!;
  } else console.log(`reusing ${rel(narration)} (mix.json matches the voice file)`);
  const loudnorm = mix.loudnormPass1;
  muxNarration(silent, narration, out);
  if (!draft) await renderFrame(f, timeline.thumbnailFrame, p.thumbnail);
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
