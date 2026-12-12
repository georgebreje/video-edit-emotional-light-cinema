// npm run qa -- <EP-xxx> [--draft] [--dir <folder>] [--audio <file>]
// Automated QA of the packaged MP4. Prints one OK/FAIL line per check (measured value vs threshold),
// writes qa.json + quality-report.md, exports phone-size key frames, exits 1 on any FAIL.
// Visual and listening review are NOT automated: the report marks them pending until done.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { AlignedWord } from "../src/pipeline/align";
import { DEFAULT_CAPTION_OPTIONS } from "../src/pipeline/captions";
import { Timeline } from "../src/pipeline/film";
import { rmsWindows, speechBounds, toDb } from "../src/pipeline/signal";
import { endsPhrase, isWeak, normWord } from "../src/pipeline/text";
import { FilmSpec } from "../src/scene/spec";
import { validateFilm } from "../src/scene/validate";
import { decodeMono, measureLoudness, measureSync } from "./lib/audio";
import { episodePaths, fail, parseArgs, readJson, rel, staleness, writeJson } from "./lib/episode";
import { contactSheet, extractFrames, ffmpeg, ffprobe, frameDiffStats, sha256File } from "./lib/media";
import { validateAgainst } from "./lib/schemas";

interface Check { id: string; status: "OK" | "FAIL" | "INFO"; measured: string; threshold: string }
const checks: Check[] = [];
const check = (id: string, pass: boolean, measured: string, threshold: string) => checks.push({ id, status: pass ? "OK" : "FAIL", measured, threshold });
const info = (id: string, measured: string, threshold = "—") => checks.push({ id, status: "INFO", measured, threshold });

const RATE = 16000;

const main = async () => {
  const args = parseArgs();
  const p = episodePaths(args);
  const draft = args.flags.draft === true;
  const video = draft ? p.preview : p.final;
  const [W, H] = draft ? [540, 960] : [1080, 1920];
  if (!fs.existsSync(video)) fail(`missing ${rel(video)}; run render:episode first`);
  const timeline = readJson<Timeline>(p.timeline);
  const film = readJson<FilmSpec>(p.film);
  const alignment = readJson<{ words: AlignedWord[]; matchRatio: number; minMatch: number; fixture: boolean; provider: string; audio: { durationMs: number; speechStartMs: number; speechEndMs: number } }>(p.alignment);
  const fps = timeline.fps;

  // ---- data integrity
  const schema = [...validateAgainst("timeline", timeline), ...validateAgainst("captions", readJson(p.captions))];
  check("schemas valid (timeline, captions)", schema.length === 0, schema.length ? schema.slice(0, 3).join("; ") : "valid", "0 errors");
  const filmErrs = validateFilm(film);
  check("film.json structure (shots tile, refs resolve, captions ordered ≤2 lines)", filmErrs.length === 0, filmErrs.slice(0, 3).join("; ") || "valid", "0 errors");
  const stale = staleness(p, timeline, "timeline");
  const alignSha = crypto.createHash("sha256").update(fs.readFileSync(p.alignment)).digest("hex");
  if (timeline.alignmentSha256 !== alignSha) stale.push("alignment.json changed after timeline");
  check("inputs not stale (script/audio/alignment hashes)", stale.length === 0, stale.join("; ") || "hashes match", "match");
  check("timeline uses real alignment (not estimated)", !timeline.estimated && !film.estimated, `timeline ${timeline.estimated}, film ${film.estimated ?? false}`, "false");
  if (alignment.fixture) info("voice source", `FIXTURE (${alignment.provider}); engine test only, never READY`);

  // ---- container / streams
  const probe = ffprobe(video);
  const v = probe.streams.find((s) => s.codec_type === "video");
  const a = probe.streams.find((s) => s.codec_type === "audio");
  check("video codec h264 yuv420p", v?.codec_name === "h264" && v.pix_fmt === "yuv420p", `${v?.codec_name} ${v?.pix_fmt}`, "h264 yuv420p");
  check(`resolution ${W}×${H}`, v?.width === W && v?.height === H, `${v?.width}×${v?.height}`, `${W}×${H}`);
  check("frame rate 30/1", v?.r_frame_rate === "30/1", String(v?.r_frame_rate), "30/1");
  check("frame count = timeline", Number(v?.nb_frames) === timeline.durationFrames, String(v?.nb_frames), String(timeline.durationFrames));
  const dur = Number(probe.format.duration);
  const expected = timeline.durationFrames / fps;
  check("duration within 1 frame + codec tolerance", Math.abs(dur - expected) <= 0.1, `${dur.toFixed(3)} s`, `${expected.toFixed(3)} s ± 0.100`);
  check("AAC audio track present", a?.codec_name === "aac", String(a?.codec_name ?? "none"), "aac");

  // ---- audio content
  const out = decodeMono(video, RATE);
  const src = decodeMono(p.audio, RATE);
  const ob = speechBounds(out, RATE);
  check("audio not silent", !!ob && ob.peakDb > -30, ob ? `peak ${ob.peakDb.toFixed(1)} dBFS` : "silent", "> -30 dBFS");
  const loud = measureLoudness(video);
  check("integrated loudness", Math.abs(loud.integratedLufs + 16) <= 1, `${loud.integratedLufs.toFixed(1)} LUFS`, "-16 ± 1 LUFS");
  check("true peak", loud.truePeakDbtp <= -1.0, `${loud.truePeakDbtp.toFixed(1)} dBTP`, "≤ -1.0 dBTP");
  info("loudness range", `${loud.lra.toFixed(1)} LU`);

  // Sync: correlate windows of the source voice against the packaged audio across the narration (also catches drift).
  const sp = alignment.audio;
  const { lags, worstMs: worst, weakestScore: weakest } = measureSync(out, src, RATE, sp.speechStartMs, sp.speechEndMs);
  check("voice sync by cross-correlation (max offset)", lags.length > 0 && worst <= 1000 / fps, `${worst} ms over ${lags.length} windows [${lags.map((x) => `${x.at}s:${x.lagMs}`).join(", ")}]`, `≤ ${(1000 / fps).toFixed(0)} ms`);
  check("correlation strength (packaged audio is the source voice)", weakest >= 0.5, weakest.toFixed(2), "≥ 0.50");
  info("voice over bed", "N/A: the mix is narration only (no music, ambience or SFX)");
  const holdFrom = Math.round((timeline.audioDurationMs / 1000) * RATE);
  const tail = out.subarray(Math.min(holdFrom, out.length), out.length);
  const tailDb = tail.length ? toDb(Math.max(...rmsWindows(tail, RATE / 100))) : -120;
  check("final hold is silent (no speech after the audio ends)", tailDb < -50, `${tailDb.toFixed(1)} dBFS`, "< -50 dBFS");

  // ---- narration and hook
  check("intelligibility (transcript vs script)", alignment.matchRatio >= alignment.minMatch, `${(alignment.matchRatio * 100).toFixed(1)}%`, `≥ ${(alignment.minMatch * 100).toFixed(0)}%`);
  // Under the threshold a few script words may be unheard: they still appear in the captions, without a time of their own.
  const unheard = alignment.words.filter((w) => w.status !== "match").map((w) => `${w.text}${w.heard ? ` (heard "${w.heard}")` : " (not heard)"}`);
  info("script words not matched in the voice (captions still show them)", unheard.length ? unheard.join(", ") : "none", "listed for review");
  const onset = ob?.startMs ?? Infinity;
  const firstAction = Math.min(...film.shots.flatMap((s) => s.actors.flatMap((x) => x.clips.map((c) => c.start))), Infinity);
  if (onset <= 3000) check("hook: first word within 3 s (measured from the signal)", true, `speech onset ${onset} ms`, "≤ 3000 ms");
  else if (firstAction <= 3 * fps) {
    // A clip starting is not proof that something visible happens (the actor may still be off-screen).
    info("hook: speech starts late, so the hook rests on the visual action", `speech onset ${onset} ms; first clip starts at frame ${firstAction}; CONFIRM IN THE HOOK FRAME`);
  } else check("hook: first word or first visual action within 3 s", false, `speech onset ${onset} ms, first clip frame ${firstAction}`, "≤ 3000 ms or a visible action ≤ frame 90");

  // ---- captions
  const caps = film.captions ?? [];
  const words = alignment.words;
  const capJson = readJson<{ cues: { words: number[]; lines: { text: string }[][] }[] }>(p.captions);
  const badEnds = capJson.cues.filter((c) => {
    const last = words[c.words[c.words.length - 1]!];
    return last && !endsPhrase(last.punct) && isWeak(last.norm) && c !== capJson.cues[capJson.cues.length - 1];
  });
  check("no caption ends on a weak word", badEnds.length === 0, badEnds.map((c) => c.lines.flat().map((w) => w.text).join(" ")).join(" | ") || "none", "none");
  const longLines = capJson.cues.flatMap((c) => c.lines).filter((l) => l.map((w) => w.text).join(" ").length > DEFAULT_CAPTION_OPTIONS.maxLineChars);
  check("caption lines ≤ max characters", longLines.length === 0, `${longLines.length} long lines`, `≤ ${DEFAULT_CAPTION_OPTIONS.maxLineChars} chars`);
  const capOrder = caps.every((c, k) => c.endFrame > c.startFrame && (k === 0 || c.startFrame >= caps[k - 1]!.endFrame) && c.endFrame <= timeline.durationFrames);
  check("caption cues ordered, non-overlapping, inside the film", capOrder, `${caps.length} cues`, "ordered");
  const srtCount = (fs.readFileSync(p.srt, "utf8").match(/-->/g) ?? []).length;
  check("SRT matches caption cues", srtCount === caps.length, `${srtCount} SRT cues`, `${caps.length}`);
  const text = caps.flatMap((c) => c.lines.flat().map((w) => w.text)).join(" ");
  const placeholder = /\b(todo|tbd|lorem|placeholder|debug|fixture|xxx)\b/i.exec(text);
  check("no placeholder/debug text in captions", !placeholder, placeholder ? placeholder[0] : "none", "none");
  const capWords = caps.flatMap((c) => c.lines.flat().map((w) => normWord(w.text))).filter(Boolean);
  check("captions say exactly the script words", capWords.join(" ") === words.map((w) => w.norm).join(" "), `${capWords.length} words`, `${words.length} script words`);
  const top = film.captionTop ?? 300;
  check("caption block inside safe area", top >= 220 && top + 2 * 54 * 1.28 <= 1500, `top ${top}px, bottom ≈ ${Math.round(top + 2 * 54 * 1.28)}px`, "y 220..1500");

  // ---- motion sanity on the encoded video
  const diff = frameDiffStats(video);
  const cuts = new Set(timeline.scenes.slice(1).map((s) => s.startFrame));
  const spikes = diff.top.filter((d) => d.diff > 8 && !cuts.has(d.frame));
  check("no flashes/pops outside planned cuts", spikes.length === 0, spikes.map((d) => `f${d.frame}:${d.diff.toFixed(1)}`).join(", ") || `max ${diff.max.toFixed(2)} @${diff.maxAt}`, "luma diff ≤ 8 except at cuts");
  info("longest still run", `${diff.longestStill} frames`);

  // ---- thumbnail + phone-size frames (for visual review)
  if (!draft) {
    const th = fs.existsSync(p.thumbnail) ? ffprobe(p.thumbnail).streams[0] : undefined;
    check("thumbnail is a 1080×1920 still of the film", th?.width === 1080 && th?.height === 1920, th ? `${th.width}×${th.height} @frame ${timeline.thumbnailFrame}` : "missing", "1080×1920");
  }
  const phoneDir = path.join(p.qaDir, draft ? "phone-preview" : "phone");
  fs.rmSync(phoneDir, { recursive: true, force: true });
  fs.mkdirSync(phoneDir, { recursive: true });
  const last = timeline.durationFrames - 1;
  const hook = Math.min(last, Math.max(0, Math.round((onset / 1000) * fps)) + 6);
  const payoff = Math.min(last, Math.round((alignment.audio.speechEndMs / 1000) * fps));
  const key = new Map<number, string>([[hook, "hook"], [payoff, "payoff"], [Math.min(last, timeline.thumbnailFrame), "thumbnail"]]);
  for (const c of cuts) { key.set(c - 1, `cut-before-f${c}`); key.set(c, `cut-after-f${c}`); }
  const frames = [...key.keys()].sort((x, y) => x - y);
  const full = path.join(phoneDir, "_full");
  fs.mkdirSync(full, { recursive: true });
  extractFrames(video, frames, (f) => path.join(full, `f${String(f).padStart(4, "0")}.png`));
  for (const f of frames) {
    ffmpeg(["-i", path.join(full, `f${String(f).padStart(4, "0")}.png`), "-vf", "scale=300:-1", path.join(phoneDir, `f${String(f).padStart(4, "0")}-${key.get(f)}.png`)]);
  }
  fs.rmSync(full, { recursive: true, force: true });
  contactSheet(video, path.join(p.qaDir, draft ? "contact-sheet-preview.png" : "contact-sheet.png"), 15, 8, Math.ceil(timeline.durationFrames / 15 / 8), 135);
  info("phone-size frames (300 px) for visual review", `${frames.length} in ${rel(phoneDir)}`);

  // ---- outputs
  const failed = checks.filter((c) => c.status === "FAIL");
  const result = {
    episode: p.id,
    video: rel(video),
    videoSha256: sha256File(video),
    checkedAt: new Date().toISOString(),
    automated: failed.length ? "FAIL" : "PASS",
    fixture: alignment.fixture,
    visualReview: "PENDING (agent must inspect contact sheet and phone frames; record findings)",
    listeningReview: "PENDING owner playback",
    checks,
    syncWindows: lags,
    loudness: loud,
    frameDiff: diff,
    phoneFrames: frames.map((f) => ({ frame: f, role: key.get(f) })),
  };
  writeJson(draft ? path.join(p.qaDir, "qa-preview.json") : p.qaJson, result);
  const md = [
    `# Quality report — ${p.id}${alignment.fixture ? " (FIXTURE voice: engine test, never READY)" : ""}`,
    "",
    `File: \`${rel(video)}\` (SHA-256 \`${result.videoSha256.slice(0, 16)}…\`), checked ${result.checkedAt}`,
    "",
    "## Automated checks",
    "",
    "| Check | Result | Measured | Threshold |",
    "|---|---|---|---|",
    ...checks.map((c) => `| ${c.id} | ${c.status} | ${c.measured.replace(/\|/g, "/")} | ${c.threshold} |`),
    "",
    `**Automated result: ${result.automated}** (${failed.length} failed).`,
    "",
    "## Review not automated",
    "",
    `- Visual inspection: ${result.visualReview}. Phone-size frames: \`${rel(phoneDir)}\`; contact sheet: \`${rel(path.join(p.qaDir, draft ? "contact-sheet-preview.png" : "contact-sheet.png"))}\`.`,
    `- Listening / playback: ${result.listeningReview}.`,
    "",
  ].join("\n");
  if (!draft) fs.writeFileSync(p.qualityReport, md);
  else fs.writeFileSync(path.join(p.qaDir, "quality-report-preview.md"), md);
  for (const c of checks) console.log(`  ${c.status.padEnd(4)} ${c.id}: ${c.measured} (${c.threshold})`);
  console.log(failed.length ? `${failed.length} CHECK(S) FAILED` : "ALL AUTOMATED CHECKS PASSED (visual + listening review still pending)");
  process.exit(failed.length ? 1 : 0);
};

main().catch((e) => fail((e as Error).message));
