// npm run animatic -- <EP-xxx> [--dir <folder>]
// Optional draft while the episode awaits its voice: resolves film.template.json from ESTIMATED word timings and
// renders a silent 540×960 *.ANIMATIC-ESTIMATED.mp4 with a visible "estimated timing" label. Review the staging with
// it; never deliver it. Final render, QA and packaging refuse every estimated file. Does not change the episode status.
import fs from "node:fs";
import { contactSheet } from "./lib/media";
import { animaticPaths, resolveEstimated } from "./lib/animatic";
import { episodePaths, fail, parseArgs, rel, writeJson } from "./lib/episode";
import { prepareFilm, renderSilent } from "./lib/render";
import { validateAgainst } from "./lib/schemas";
import { readManifest, saveManifest } from "./lib/state";

const main = async () => {
  const p = episodePaths(parseArgs());
  for (const f of [p.script, p.template]) if (!fs.existsSync(f)) fail(`missing ${rel(f)}`);
  const e = resolveEstimated(p);
  for (const w of e.resolved.warnings) console.warn(`WARN ${w}`);
  const errs = [...e.captionErrors, ...e.resolved.errors, ...validateAgainst("timeline", e.resolved.timeline)];
  if (errs.length) fail(errs);
  const a = animaticPaths(p);
  writeJson(a.alignment, e.alignmentRecord);
  writeJson(a.captions, { estimated: true, note: "ESTIMATED caption timing (animatic only)", cues: e.resolved.film.captions });
  writeJson(a.film, e.resolved.film);
  writeJson(a.timeline, e.resolved.timeline);
  fs.mkdirSync(p.qaDir, { recursive: true });
  const t0 = Date.now();
  await renderSilent(await prepareFilm(e.resolved.film), a.video, 0.5, "animatic");
  const frames = e.resolved.timeline.durationFrames;
  contactSheet(a.video, a.contactSheet, 15, 8, Math.ceil(frames / 15 / 8), 135);
  const m = readManifest(p);
  if (m) saveManifest(p, { ...m, updatedAt: new Date().toISOString(), outputs: { ...m.outputs, animatic: rel(a.video), animaticContactSheet: rel(a.contactSheet) } });
  console.log(`animatic: ${frames} frames (${(frames / 30).toFixed(1)} s ESTIMATED), ${e.resolved.timeline.anchors.length} anchors, rendered in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  console.log(`wrote ${rel(a.video)} (silent, estimated timing; review only, never deliver) and ${rel(a.contactSheet)}`);
};

main().catch((err) => fail((err as Error).message));
