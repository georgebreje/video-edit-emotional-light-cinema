// npm run align -- <EP-xxx> [--asr whisper|fixture:<file.json>] [--model small.en] [--min-match 0.95] [--refine auto|on|off] [--dir <folder>] [--audio <file>]
// Probe + decode the voice, transcribe with real word timings, reconcile with script.txt, build captions + SRT.
// Stops (exit 1) when the transcript does not match the script well enough: no invented timings, ever.
import crypto from "node:crypto";
import fs from "node:fs";
import { alignWords } from "../src/pipeline/align";
import { CaptionOverride, buildCaptions, toSrt } from "../src/pipeline/captions";
import { Refinement, refineTimings } from "../src/pipeline/refine";
import { speechBounds } from "../src/pipeline/signal";
import { scriptWords } from "../src/pipeline/text";
import { transcribe } from "./lib/asr";
import { decodeMono, probeAudio } from "./lib/audio";
import { episodePaths, fail, inputHashes, parseArgs, readJson, rel, writeJson } from "./lib/episode";
import { validateAgainst } from "./lib/schemas";

const main = async () => {
  const args = parseArgs();
  const p = episodePaths(args);
  const provider = typeof args.flags.asr === "string" ? args.flags.asr : "whisper";
  const model = typeof args.flags.model === "string" ? args.flags.model : undefined;
  const minMatch = Number(args.flags["min-match"] ?? 0.95);
  const refineMode = typeof args.flags.refine === "string" ? args.flags.refine : "auto";
  if (!["auto", "on", "off"].includes(refineMode)) fail("--refine must be auto, on or off");
  if (!fs.existsSync(p.script)) fail(`missing ${rel(p.script)}`);
  if (!fs.existsSync(p.audio)) fail(`voice file not found: ${p.audio}. Save the ElevenLabs export there, then run CONTINUE.`);

  const script = fs.readFileSync(p.script, "utf8");
  if (/[[\]<>{}]/.test(script)) fail("script.txt contains brackets/tags; it must be spoken text only");
  const sw = scriptWords(script);
  const probe = probeAudio(p.audio);
  const pcm = decodeMono(p.audio, 16000); // full decode: proves the file decodes end to end
  const decodedMs = Math.round((pcm.length / 16000) * 1000);
  const bounds = speechBounds(pcm, 16000);
  if (!bounds) fail("the voice file is silent");
  console.log(`audio: ${probe.codec} ${probe.sampleRate} Hz ${probe.channels} ch, ${(probe.durationMs / 1000).toFixed(2)} s; speech ${bounds!.startMs}–${bounds!.endMs} ms`);

  fs.mkdirSync(p.build, { recursive: true });
  const asr = await transcribe(provider, p.audio, p.build, model);
  const a = alignWords(sw, asr.words);

  // Whisper knows the words but not the pauses: correct its timings with the measured signal (auto = real ASR only;
  // fixture timings come from the synthesizer and are already exact).
  let refinement: Refinement | null = null;
  if (refineMode === "on" || (refineMode === "auto" && !asr.fixture)) {
    refinement = refineTimings(a.words, pcm, 16000);
    a.words = refinement.words;
  }

  // The first word's start may include a breath: never let it start before the measured speech onset.
  const first = a.words.find((w) => w.startMs !== null);
  let onsetAdjustMs = 0;
  if (!refinement && first && first.startMs! < bounds!.startMs && bounds!.startMs < first.endMs!) {
    onsetAdjustMs = bounds!.startMs - first.startMs!;
    first.startMs = bounds!.startMs;
  }

  const override = fs.existsSync(p.captionsOverride) ? readJson<CaptionOverride>(p.captionsOverride) : undefined;
  const caps = buildCaptions(a.words, override);
  const hashes = inputHashes(p);
  const problems: string[] = [];
  if (a.matchRatio < minMatch) problems.push(`transcript matches ${(a.matchRatio * 100).toFixed(1)}% of script words (< ${(minMatch * 100).toFixed(0)}%)`);
  if (a.counts.extra > Math.max(1, Math.round(sw.length * 0.05))) problems.push(`${a.counts.extra} extra spoken words not in the script`);
  problems.push(...caps.errors);
  if (refinement?.inSilence.length) problems.push(`words still inside a measured pause after timing correction: ${refinement.inSilence.map((w) => w.text).join(", ")}`);

  const alignment = {
    episode: p.id,
    createdAt: new Date().toISOString(),
    ...hashes,
    audioFile: rel(p.audio),
    audio: { ...probe, decodedMs, speechStartMs: bounds!.startMs, speechEndMs: bounds!.endMs, peakDb: Number(bounds!.peakDb.toFixed(1)) },
    provider: asr.provider,
    fixture: asr.fixture,
    estimated: false,
    asrDetails: asr.details,
    matchRatio: Number(a.matchRatio.toFixed(4)),
    minMatch,
    counts: a.counts,
    onsetAdjustMs,
    timingCorrection: refinement
      ? { method: "signal pauses + ASR/letter placement (src/pipeline/refine.ts)", speech: refinement.speech, pauses: refinement.pauses, moved: refinement.moved, totalCost: refinement.totalCost }
      : null,
    words: a.words,
    extra: a.extra,
    asrWords: asr.words,
    problems,
  };
  writeJson(p.alignment, alignment);
  const alignmentSha256 = crypto.createHash("sha256").update(fs.readFileSync(p.alignment)).digest("hex");

  const captions = {
    ...hashes,
    audioSha256: hashes.audioSha256!,
    provider: asr.provider,
    fixture: asr.fixture,
    estimated: false,
    alignmentSha256,
    words: a.words
      .filter((w) => w.startMs !== null && w.endMs !== null)
      .map((w) => ({ i: w.i, text: w.text, startMs: Math.round(w.startMs!), endMs: Math.max(Math.round(w.endMs!), Math.round(w.startMs!) + 1), status: w.status, ...(w.heard ? { heard: w.heard } : {}) })),
    unmatched: a.words.filter((w) => w.status === "missing").map((w) => ({ i: w.i, text: w.text })),
    cues: caps.captions.map((c) => ({ text: c.lines.map((l) => l.map((w) => w.text).join(" ")).join(" / "), ...c })),
  };
  const schemaErrors = validateAgainst("captions", captions);
  problems.push(...schemaErrors);
  writeJson(p.captions, captions);
  fs.writeFileSync(p.srt, toSrt(caps.captions));

  const flagged = a.words.filter((w) => w.status !== "match");
  const report = [
    `# Alignment report — ${p.id}`,
    "",
    `- Provider: ${asr.provider}${asr.fixture ? " (**FIXTURE voice, engine test only**)" : ""}`,
    `- Audio: \`${rel(p.audio)}\`, ${probe.codec}, ${(probe.durationMs / 1000).toFixed(3)} s; decoded ${decodedMs} ms; speech ${bounds!.startMs}–${bounds!.endMs} ms`,
    `- Script SHA-256 \`${hashes.scriptSha256.slice(0, 12)}…\`, audio SHA-256 \`${hashes.audioSha256!.slice(0, 12)}…\``,
    `- Match: **${(a.matchRatio * 100).toFixed(1)}%** of ${sw.length} script words (threshold ${(minMatch * 100).toFixed(0)}%); substituted ${a.counts.substituted}, missing ${a.counts.missing}, extra ${a.counts.extra}`,
    refinement
      ? `- Timing correction: ${refinement.pauses.length} measured pauses (${refinement.pauses.filter((x) => x.afterText).length} placed after a word), ${refinement.moved.length} words moved > 1 frame from the raw ASR times. Pause and speech edges are measured; edges inside continuous speech are placed (±~200 ms).`
      : "- Timing correction: off (timings used as given).",
    onsetAdjustMs ? `- First word start moved ${onsetAdjustMs} ms later to the measured speech onset (breath excluded).` : "- First word start agrees with the measured speech onset.",
    `- Captions: ${caps.captions.length} cues${override ? " (with captions.override.json)" : ""}; unheard words get no time.`,
    "",
    refinement && refinement.pauses.length
      ? "## Pauses (measured)\n\n| pause | after word |\n|---|---|\n" + refinement.pauses.map((x) => `| ${x.startMs}–${x.endMs} ms | ${x.afterText ?? "(inside speech, ignored)"} |`).join("\n") + "\n"
      : "",
    flagged.length ? "## Words to check\n\n| # | script | status | heard |\n|---|---|---|---|\n" + flagged.map((w) => `| ${w.i} | ${w.text} | ${w.status} | ${w.heard ?? ""} |`).join("\n") : "All script words matched.",
    a.extra.length ? `\n## Extra words heard (not in script)\n\n${a.extra.map((x) => `- "${x.text}" at ${x.startMs} ms`).join("\n")}` : "",
    "",
    problems.length ? `## RESULT: STOP\n\n${problems.map((x) => `- ${x}`).join("\n")}\n\nAsk the owner for a corrected voice or script; do not continue with these timings.` : "## RESULT: OK",
    "",
  ].join("\n");
  fs.writeFileSync(p.alignmentReport, report);
  console.log(`match ${(a.matchRatio * 100).toFixed(1)}% (${a.counts.substituted} substituted, ${a.counts.missing} missing, ${a.counts.extra} extra); ${caps.captions.length} captions`);
  console.log(`wrote ${rel(p.alignment)}, ${rel(p.captions)}, ${rel(p.srt)}, ${rel(p.alignmentReport)}`);
  if (problems.length) fail(problems);
};

main().catch((e) => fail((e as Error).message));
