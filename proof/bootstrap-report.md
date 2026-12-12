# Bootstrap report — Emotional Light Cinema engine

Status (updated 2026-12-12): **Milestones 1–3 complete; owner accepted the benchmark limitations. Milestone 4 implemented and verified on a fixture voice; local Whisper pending owner-approved download.** Milestone 5 not started.
Engine is **not** ENGINE_READY. No production episode exists.

Date: 2026-12-10. Platform: Windows 10 (10.0.19045), Git Bash/PowerShell.

## Environment (verified by running the tools)
| Tool | Version |
|---|---|
| Node.js | v24.19.0 |
| npm | 11.17.0 |
| Git | 2.55.0.windows.4 |
| FFmpeg / ffprobe | 9.0.1-full_build (gyan.dev) |
| Python | 3.12.10 (not used yet) |
| Free disk (C:) | ~404 GB |
| Remotion headless shell | 158.0.8127.2-remotion-v3 (downloaded once by `npx remotion browser ensure`; renders make no network calls) |

Pinned dependencies (exact versions, `package-lock.json` committed): remotion / @remotion/cli / @remotion/renderer / @remotion/bundler 4.0.549, react / react-dom 19.3.1, typescript 5.9.3, vitest 5.1.2, tsx 4.23.15, @types/node 24.19.4, @types/react 19.3.3, @fontsource/eb-garamond 5.3.1.
`npm install` reported 0 vulnerabilities. npm 11 blocked esbuild's postinstall script; it was **not** approved because esbuild works without it (verified: `esbuild 0.28.1` transform OK, native binary present via `@esbuild/win32-x64`).

## Licensing (owner confirmed 2026-12-12)
- **Remotion** (LICENSE.md, main branch): free for individuals, for-profit organisations with **up to 3 employees**, non-profits, and evaluation; commercial videos allowed under the free licence. Larger companies need a Company License. **Confirmed by the owner on 2026-12-12:** the owner qualifies for the free licence. LICENSE.md notes the terms change slightly in Remotion 5.0 (not reviewed; we use 4.0.549).
- **Font**: EB Garamond (SIL OFL 1.1), bundled locally via npm. Fallback chain: Georgia → Times New Roman → serif. Font load was verified programmatically during a render: browser log `[font] EB Garamond loaded=true` (no substitution).
- No music, voices or third-party images are used. All visuals are original vector drawings made in code.

## Milestone 1 — project, reproducibility
- Git repository initialised; supplied starter kit committed unmodified as baseline (`4f9f9be`).
- Scripts (names verified in `package.json`): `npm run typecheck`, `npm test`, `npm run check`, `npm run studio`, `npm run render:benchmark`, `npm run stills -- <comp> <outDir> <frames…>`, `npm run diag:pose -- <frame>`.
- `.gitignore` excludes generated audio/video (`*.mp4`, `*.mp3`, `*.wav`), `out/`, Whisper/model caches and secrets.

## Milestone 2 — rig, motions, environments
- Shared skeleton with FK and analytic two-bone IK (`src/core/ik.ts`, `src/rig/*`). Legs are always IK to planted ankles. Arms use FK, or IK to points, partner anchors, door handles or props.
- Distinct father / mother / child (ratios 1.00 / 0.90 / 0.54; different torso profiles, hair, limb thickness).
- Motions: idle, walk, stop, kneel, reach, hug, openDoor, putDown (`state/animation-registry.json`).
- Environments: FrontDoor and LivingRoom (layout data separate from views). Components: Door (used three times across both scenes), Briefcase, Light (glow / pool / door-gated spill), ground shadows.
- Narrative data is JSON (`src/fixtures/benchmark.film.json`). Motion params are validated (`parse`); no code runs from story data.

## Milestone 3 — visual benchmark (SILENT FIXTURE)
Story: father comes home at night → opens the front door, warm light spills out → (cut) enters, sets the briefcase down, steps past it, kneels → child runs in, hug → hall door opens, mother in warm backlight. 14.0 s, 420 frames.
The two on-screen caption lines are an **original typography sample**, not narration and not timed to audio. **There is no audio track; this is a silent fixture.**

### Automated checks (actual results)
`npm run check` → typecheck exit 0; **20/20 tests passed**:
- IK exactness, unreachable clamping, knee and elbow bend directions.
- Walk (father / mother / child): planted feet move < 0.5 px between frames while planted; toe and heel never below the floor; leg IK always reaches; ends exactly at target; refuses to walk backwards (no flips); step length within reach.
- Continuity: no joint jumps > 40 px/frame across walk → stop → kneel → reach → idle.
- Kneel: back knee on the floor (< 2 px), tucked toe on the floor (< 1 px), front foot planted.
- Benchmark: validation clean; 10–15 s at 1080×1920/30; motion and component reuse; every frame of both shots has all legs and arms reaching and no joint pop > 45 px; briefcase rests on the floor (< 1.5 px) after release and never moves; hug arms of father and child all reach.
- Determinism: identical solver output for identical spec and frame.
- Regression test for the ffmpeg signalstats parser (scientific notation).

`npm run render:benchmark` → **ALL AUTOMATED CHECKS PASSED**:

| Variant | File | ffprobe | Render time | SHA-256 |
|---|---|---|---|---|
| draft | `proof/benchmark/benchmark-draft-540x960.SILENT-FIXTURE.mp4` (710,397 B) | h264, 540×960, yuv420p, 30/1, 420 frames, 14.000 s, 0 audio | 41.4 s | `f5d4accd…c94a1d` |
| full | `proof/benchmark/benchmark-1080x1920.SILENT-FIXTURE.mp4` (1,926,175 B) | h264, 1080×1920, yuv420p, 30/1, 420 frames, 14.000 s, 0 audio | 120.7 s | `e8f00b40…aeb779` |

- **Render determinism:** three independent full renders produced byte-identical files (same SHA-256 for draft and full).
- **Motion sanity (measured, encoded master):** mean consecutive-frame luma difference is 0.545. The largest change is 27.14 at frame 165, exactly the planned cut. Every other frame is ≤ 1.45, so there are no flashes, pops or glitch frames. The longest identical run is 14 frames (a deliberate stillness).
- Full machine evidence: `proof/benchmark/evidence.json`.

### Visual inspection (done by the agent on actual frames)
Inspected: `proof/benchmark/contact-sheet.png` (every 15th frame), 22 keyframes in `proof/benchmark/keyframes/` (shot boundary 164/165, door reach / handle / release, put-down release 253, kneel 302–342, child arrival 352, hug 360–419), plus native-resolution crops of contacts.
- Hand on the door handle while the door swings: hand covers the handle.
- Briefcase meets the floor at release with a contact shadow; it stays put afterwards.
- Kneel: back knee and tucked toes on the floor, front foot planted, hand on knee.
- Hug: the child's near arm over the father's shoulder; the father's arm around the child's back; no floating limbs.
- Depth: near leg in front of the far-hand briefcase, far leg behind it (verified at native resolution).
- Light: porch lantern, lit window and lamp are physical sources; the door spill grows with the door gap; hall light leaks under the closed door, then spills as it opens. No neon outlines, no glowing bodies, no reflective floors.
- Captions: EB Garamond, ivory with amber italic emphasis, max 2 lines, inside x 90..900 (top 300 px).

Issues found and fixed during inspection: the hug originally happened on top of the briefcase (restaged: he sets it down, then steps past it); the mother was hidden behind the hall door panel (moved into the visible part of the doorway); the father's coat read as a sack (torso depth and hem reduced); a hard grey "moonlight box" on the floor became a soft pool; an ambiguous "moon" disc in the doorway was removed; hard-edged light spills were feathered; a dark foreground blob was removed; a frame-diff parser bug produced false spikes (fixed with a regression test; source PNGs at the suspect frames proved pixel-identical, PSNR = inf).

### Not verified / limitations (honest)
- **Real-time playback is not verified by the agent.** It inspected frames and measured motion numerically but cannot watch the MP4. Motion feel (timing, weight, believability) is **pending owner review**.
- Phone-size readability was judged from downscaled frames, not on a real phone.
- The rig is side-profile only. No frontal/back views or turns yet; a walk in the facing-opposite direction throws an error instead of flipping.
- Cast shadows are soft ellipses, not projected silhouettes. Glows are 2D radial falloffs.
- Mother has only an idle settle (no hand on the doorframe yet). The child's approach is a quick trot (≈ 3 steps/s), which is intentional.
- Lamp, Window and Sofa are drawn inline in the environment views, not yet standalone components.
- Dark gradients in yuv420p H.264 can band on some displays; no banding seen in the inspected frames.
- No audio pipeline yet (Milestone 4): no Whisper, alignment, SRT, mix or loudness. START/CONTINUE (Milestone 5) not implemented.

## How the owner can review / run the demo
1. Watch: `proof/benchmark/benchmark-1080x1920.SILENT-FIXTURE.mp4` (silent by design). Ideally also on a phone.
2. Glance: `proof/benchmark/contact-sheet.png`.
3. Reproduce: `npm ci` → `npx remotion browser ensure` (one-time) → `npm run check` → `npm run render:benchmark`.
4. Interactive scrubbing: `npm run studio` (opens Remotion Studio locally; pick "Benchmark").

## Next (after owner feedback)
Milestone 4: JSON-schema validation of storyboard/timeline/captions, audio probing, local Whisper alignment adapter (needs a one-time model download: owner consent requested before downloading), SRT + caption components, frame timeline, audio mix and loudness, packaging.
Milestone 5: resumable START/CONTINUE CLI with state transitions tested (missing audio, repeated CONTINUE).

---

## Milestone 3: owner decision (2026-12-12)
The owner explicitly accepted the documented benchmark limitations and asked to start Milestone 4. This is acceptance of limitations, not a full visual approval (`state/production-state.json` keeps `ownerVisualApproval: false` and records the acceptance separately).

## Milestone 4: audio, alignment, captions, timeline, packaging (2026-12-12)
Status: **implemented and verified on a FIXTURE voice, both with the synthesizer's timings and with local Whisper** (installed 2026-12-12 with owner permission). Real narration QA is pending until the first CONTINUE or an owner voice sample.

### What was built
| Piece | Where | What it does |
|---|---|---|
| Script words | `src/pipeline/text.ts` | Spoken words with punctuation; normalisation (case, accents, curly apostrophes); weak-word list for captions |
| Reconciliation | `src/pipeline/align.ts` | Edit-distance alignment of ASR words to the script (also merges "good night"/"goodnight" and apostrophe tokens). It copies real times only. Each word is match / substituted (with what was heard) / missing (no time), plus a list of extra spoken words |
| Captions | `src/pipeline/captions.ts` | Phrase groups of 2–6 words, broken at punctuation, pauses ≥ 350 ms or line capacity. A group or line never ends on a weak word. Optional `captions.override.json` (explicit groups, amber emphasis). Two balanced lines of ≤ 28 chars. SRT export |
| Word anchors | `src/pipeline/anchors.ts` | `{"spoken": "<phrase>", "word"?, "occurrence"?, "edge": "start" \| "end" \| "before", "offsetMs"?}`. Missing, ambiguous or unheard anchors are errors, with no fallback time. The key is `spoken`, so it cannot collide with motion targets (`{"kind": "anchor", "anchor": "back"}`) |
| Episode film | `src/pipeline/film.ts` | `film.template.json` (frame values may be anchors; omitted ends run to the next start) → `film.json` + `timeline.json`. Duration = ceil((audio + hold) × fps). A cut inside a heard word is an error |
| Timing correction | `src/pipeline/refine.ts` | Whisper knows the words but not the pauses (raw errors up to 1.2 s after pauses). Measured pauses are assigned to word gaps by dynamic programming (ASR gap time, punctuation, speaking rate). Pause and speech edges become measured times; boundaries inside continuous speech are placed from ASR + letter counts and marked `edges: inner`. Anchors on an inner edge produce a warning. A word left inside a pause stops `align` |
| Signal analysis | `src/pipeline/signal.ts` | RMS windows, speech onset/end from the signal (peak − 26 dB), silences, FFT cross-correlation |
| Audio I/O | `scripts/lib/audio.ts` | ffprobe probe + full decode. Two-pass `loudnorm` (linear) then a measured static trim to −16 LUFS, true peak ≤ −1.5 dBTP. EBU R128 measurement. Mux (video copied, AAC 192k, padded). Sync measured by correlation over 3 s windows every 4 s |
| ASR | `scripts/lib/asr.ts` | `whisper` (whisper.cpp 1.5.5 via `@remotion/install-whisper-cpp` 4.0.549, token timestamps, en; default model `small.en`) or `fixture:<json>` (refuses files not marked `"fixture": true`). ElevenLabs forced alignment is not implemented (needs permission + key) |
| Fixture voice | `scripts/lib/fixture-voice.ts` | Offline Windows System.Speech voice plus its word positions, for engine tests only |
| Validation | `scripts/lib/schemas.ts` + `schemas/*.json` | Ajv 8.20.0, JSON Schema 2020-12. Captions/timeline schemas now carry hashes, fixture/estimated flags and unheard words. Storyboard actions accept an optional `at` word binding |

Commands (names verified in `package.json`; run from the repo root):
`npm run align -- EP-xxx [--asr whisper|fixture:<file>] [--model small.en] [--min-match 0.95] [--refine auto|on|off]` ·
`npm run timeline -- EP-xxx [--hold-ms 800]` ·
`npm run render:episode -- EP-xxx [--draft]` ·
`npm run qa -- EP-xxx [--draft]` ·
`npm run validate -- EP-xxx` ·
`npm run fixture:e2e [-- --full] [-- --asr whisper]` ·
`npm run whisper:install -- [--model small.en]` (network download; done once on 2026-12-12 with owner permission).
Each accepts `--dir <folder>` and `--audio <file>`. A final render never overwrites `final.mp4`: the previous one moves to `versions/`.

### Automated results (actual)
`npm run check` → typecheck exit 0; **46/46 tests passed** (8 files). New tests:
- `tests/pipeline.test.ts` (17): normalisation; alignment of exact / missing / substituted / extra / merged words; caption grouping (punctuation, pause, weak-word carry, balanced lines, explicit groups, no timing for unheard captions); anchors (start/end/before/offset; missing, ambiguous and unheard all fail); film resolution (duration, filled ends, cut-inside-word rejection).
- `tests/signal.test.ts` (3): speech onset after a breath (±20 ms); exact cross-correlation lag in both directions.
- `tests/audio-io.test.ts` (5, real ffmpeg): probe/decode; corrupt file rejected; loudnorm lands within 0.2 LU of −16 with TP ≤ −1; **sync check measures 0 ms on aligned audio and +120 ms on a deliberately delayed copy**; mux produces AAC padded to the video length and stays in sync.
- `tests/fixture-episode.test.ts` (1, Windows): the EP-FIXTURE template resolves every anchor against the real fixture voice without errors.

`npm run fixture:e2e -- --full` (FIXTURE voice, 13.28 s; final 423 frames): **all automated QA checks passed**. Highlights from `proof/m4/quality-report.md`:
- 1080×1920, h264 yuv420p, 30/1, 423 frames, 14.100 s, AAC.
- Transcript match 100 %; 6 captions, exactly the script words, none ending on a weak word, ≤ 28 chars per line.
- **Sync 0 ms** in all 3 correlation windows.
- **−16.0 LUFS**, true peak −3.4 dBTP (the trim after pass 2 was +0.80 dB); the final hold is digital silence.
- Hook: speech onset 180 ms. Only luma spike: the planned cut at frame 155.
- Thumbnail rendered at the anchored frame 358 ("held").
- Render time 129 s for the full render, ~46–75 s for the 540×960 draft.

### Local Whisper (installed 2026-12-12, owner approved)
- Downloaded whisper.cpp 1.5.5 Windows binary (Remotion mirror) and `ggml-small.en.bin` (487,614,201 bytes; SHA-1 `db8a495a91d927739e50b3fc1cc4c6b8f6c2d022`, equal to the hash published by whisper.cpp) into `.cache/whisper/` (gitignored). Transcription runs offline.
- On the fixture voice: **100 % word match**. Raw Whisper word starts were off by median 115 ms, **max 1205 ms**: after every pause the next word started where the previous one ended (e.g. "Inside" 1.2 s early, which would have moved the cut). That is why `src/pipeline/refine.ts` exists.
- After timing correction, measured against the synthesizer's word starts (`proof/m4/whisper/timing-check.json`): all 5 pauses placed after the right word; word starts median 50 ms, **max 90 ms**; edges at pauses within 60 ms.
- Second check on a longer, different text (EP-EXAMPLE script, 45 words, Zira voice): 100 % match; all 11 pauses placed after the right word; raw starts max 810 ms → corrected median 35 ms, **max 190 ms** (worst cases inside continuous speech). Snapping inner boundaries to energy dips was tried and did not lower the worst case, so it is not used.
- `npm run fixture:e2e -- --asr whisper` (draft): **all automated QA checks passed** (`proof/m4/whisper/quality-report-preview.md`). Every anchor resolved within **2 frames** of the run that used the synthesizer's exact timings.
- Fixed on the way: whisper.cpp runs from its own folder, so a relative WAV path failed (now absolute); the fixture voice broke on multi-line scripts (now joined to one line).

### Visual inspection (by the agent, on actual frames)
Inspected `proof/m4/contact-sheet.png` and the 300 px phone frames in `proof/m4/phone/` (hook, both sides of the cut, thumbnail, payoff):
- Captions are readable at phone size, inside the safe area, and follow the spoken phrases. "held" is in amber italic.
- The cut lands in the pause before "Inside". The hall door opens on "His son"; both hugs start on "and held".
- Found and fixed: in my first fixture template the cut came while the father was still outside the door. The porch actions now run 10 frames earlier, so he steps through the doorway at the cut, as in the benchmark.
- Found and fixed: the hook check had a weak fallback ("first clip starts ≤ frame 90"), which passed even though the actor was off-screen. The automatic OK now comes from the measured speech onset only. A late-speech/visual-hook case is listed for visual confirmation instead.

### Not verified / limitations (honest)
- **Whisper is verified on synthetic voices only.** Word boundaries inside continuous speech are placed, not measured (worst 190 ms seen). Gestures that must land exactly should anchor to a pause (`edge: "before"`) or to the first word after one; `timeline` warns otherwise. Natural ElevenLabs narration (breaths, soft onsets, pauses without punctuation) is still untested.
- **No real narration yet.** The fixture voice (Windows David) is robotic and its word ends are derived (next word start, clipped at measured silences). Its timings come from the synthesizer, not from ASR. Real ElevenLabs narration with breaths and natural pauses is first tested at the first CONTINUE or with an owner sample.
- Not listened to by the agent: the agent measured the audio but cannot hear it.
- Voice-over-bed check is N/A: the mix is narration only (no music/ambience/SFX).
- The animatic (estimated timings), the single build command, START/CONTINUE state transitions and the platform text files were built in Milestone 5 (below).
- Scripts must run from the repo root (they resolve `src/index.ts` and `schemas/` relative to it). An attempt from another folder fails with a clear ENOENT.

## Milestone 5: resumable START / CONTINUE workflow (2026-12-12)
Status: **implemented and verified on the FIXTURE voice and on test folders.** No production episode exists yet: `episode:start` refuses until the engine is ENGINE_READY, which needs the owner's visual approval of the benchmark. Real narration QA is still pending until the first CONTINUE.

Owner decisions recorded first: the Remotion free licence applies (confirmed by the owner); benchmark/example concepts do not count for the setting rule, so FrontDoor and LivingRoom may be reused (WORKFLOW.md A1, checked by `episode:await-voice`).

### What was built
| Piece | Where | What it does |
|---|---|---|
| Episode state machine | `src/pipeline/episode-state.ts` | DRAFT → AWAITING_VOICE → ALIGNING → ANIMATING → RENDERING → QA → REVIEW_REQUIRED/BLOCKED → READY → PUBLISHED. Illegal moves throw (e.g. QA → READY; READY only from REVIEW_REQUIRED by owner approval). Manifest shape per `templates/episode-manifest.md`, with history |
| State on disk | `scripts/lib/state.ts` | `episodes/<id>/manifest.json` + mirror into `state/production-state.json` for the active episode (atomic writes). Test/fixture folders never touch production state. `nextAction` is derived from the status |
| Stage runner | `scripts/lib/pipeline.ts` | Runs stages in order, stops at the first failure. A stage is skipped when the hash of its inputs (files, options, code) is unchanged and its outputs exist. Upstream outputs are downstream inputs, so a change re-runs exactly the dependent stages. Failure kinds: blocked, awaiting-voice, incomplete |
| CONTINUE stages | `scripts/lib/stages.ts` | voice (exists, decodes, > 1 s) → validate (inputs only) → align → timeline → mix → typecheck → render → qa → package (deliverables: files present, QA PASS for this exact final, social copy present, per-platform, YouTube title + description, ≤ 5 hashtags, no placeholders) |
| Phase A gate | `src/pipeline/start-check.ts`, `scripts/episode-await-voice.ts` | idea.md (hook, payoff, direction), script rules (45–85 words, no labels/brackets/markup), storyboard schema + verbatim anchors + registered motions/environments, template anchors, structure resolved against estimated timings, concept registry (active, scored, 2 rejected, novelty rules incl. the owner's setting decision) |
| Animatic | `src/pipeline/estimate.ts`, `scripts/lib/animatic.ts`, `scripts/animatic.ts` | Syllable-based estimated timings (~130 wpm) → `*.ANIMATIC-ESTIMATED.*` files and a silent 540×960 MP4 with a visible "animatic · estimated timing, not the voice" label. `film.estimated`/`timeline.estimated` are refused by render:episode and QA |
| Mix stage | `scripts/mix.ts`, `scripts/lib/mix.ts` | Narration loudnorm as its own stage (`build/mix.json` records the voice hash); render reuses it while the voice is unchanged |

Commands (verified in `package.json`; run from the repo root):
- `npm run status [-- EP-xxx]`: STATUS (engine, episode, blocker, fresh/stale stages, next action).
- `npm run episode:start [-- --topic "..."]`: START step 1 (one active episode; shows the active one instead of creating another).
- `npm run episode:await-voice -- EP-xxx`: START gate → AWAITING_VOICE; prints the script verbatim, the exact voice path and the voice direction.
- `npm run animatic -- EP-xxx`: optional estimated-timing draft (review only).
- `npm run build -- EP-xxx [--preview] [--force]`: CONTINUE, the single build command (also takes the align/timeline flags). Exit 0 done, 1 blocked, 2 waiting for the voice, 3 deliverables to write.
- `npm run qa -- EP-xxx [--draft]`: the single QA command (also run by build).
- `npm run episode:approve -- EP-xxx [--note "..."]` / `npm run episode:published -- EP-xxx --url <link>`: owner decisions only.
- `npm run mix` and `npm run validate -- EP-xxx [--inputs]` remain usable on their own.

### Automated results (actual)
`npm run check` → typecheck exit 0; **69/69 tests passed** (10 files). New: `tests/workflow.test.ts` (19): transitions, history, episode numbering; runner (first run, repeated run skips all, changed input re-runs only downstream, deleted output re-runs, stop at first failure keeps upstream records, missing voice is awaiting-voice); phase A gate (script, storyboard, template anchors, concept novelty incl. the owner's setting decision and a refused reuse by a real episode); estimates (ordered, punctuation pauses, 110–165 wpm); render:episode refusing an estimated timeline (CLI); deliverables; **CONTINUE without a voice file via the CLI, twice** (exit 2, AWAITING_VOICE, nothing derived written).

Real runs (logs in `proof/m5/logs/*.txt`, render progress lines removed, absolute paths shown as `<repo>`):
| # | Scenario | Result |
|---|---|---|
| 00 | CONTINUE with no voice file, twice | Both stop at `voice`, exit 2, status AWAITING_VOICE, exact path printed, no stage records, no derived files |
| 01 | `npm run fixture:e2e` (preview through build) | All 9 stages ran; all automated preview QA checks passed; status ANIMATING (inspect preview); 1 m 30 s (render 57 s) |
| 02 | Repeat with the timings path spelled relative | **Bug found:** align re-ran because the `--asr fixture:<path>` string differed. Fixed: the path is keyed repo-relative and the timings file is an input |
| 03 | Staging change only (`captionTop` 300 → 320) | align, mix, typecheck skipped; timeline, render, qa re-ran |
| 04 | `npm run fixture:e2e -- --full` | All stages ran; all automated QA checks passed; package OK (FIXTURE: media only); REVIEW_REQUIRED with "never READY"; 3 m 22 s (render 132 s) |
| 05 | Repeated CONTINUE on the final | "nothing to do", 2.9 s; final.mp4 SHA-256 `5003c1ee…` unchanged, no versions/ entry |
| 06 | STATUS | Every keyed stage fresh, voice present, QA PASS, visual/listening pending |
| 07–08 | Script revised so a template anchor disappears ("His son" removed), twice | Stops at validate with the beat path and phrase; BLOCKED; no timings invented |
| 09 | Script revised, anchors kept, voice no longer matches | align: 63.6 % < 95 % → STOP; BLOCKED; alignment report lists the words |
| 10 | Animatic on a 60-word demo script | 783 frames (26.1 s estimated), 7 anchors, silent 540×960, 50 s; label visible (`proof/m5/animatic-f0120.png`) |
| 11 | QA code changed | only typecheck and qa re-ran (no re-render) |
| 12 | START gates | `episode:start` refuses (engine not ENGINE_READY); `episode:await-voice` on a folder without idea/storyboard/concept lists all 3 problems |

Also found and fixed during M5: `validate` inside build failed on stale derived files that `align` was about to rebuild (now `--inputs`); manifests stored absolute output paths (now repo-relative); the phase A gate treats errors that only depend on estimated timing (cut inside a word, clips overlapping at the estimated pace) as warnings, since the real voice decides.

### Not verified / limitations (honest)
- **No production episode yet.** `episode:start` and a passing `episode:await-voice` on a real EP-001 run at the first START; the passing gate is covered by unit tests, not by a CLI run on a registered concept.
- One added word in a 27-word script (96.3 %) passes the 95 % threshold by design. QA now lists unmatched words as INFO; the caption still shows the unspoken word.
- The fixture template mixes fixed frames with anchors tuned to the fixture voice, so its animatic does not resolve (clips overlap at the estimated pace). Production templates should anchor key actions to words.
- `episode:approve` / `episode:published` were not run (no approvable episode exists; a FIXTURE episode is refused by design).
- Visual review of the M5 fixture renders was not repeated: frames are identical in content to M4 apart from the caption position in run 03.

## Owner approval and ENGINE_READY (2026-12-12)
The owner approved the visual benchmark and asked to START. With M1–M5 technical checks passing, the engine is **ENGINE_READY**. Disclosed and still pending: real narration QA (first CONTINUE, EP-001); the benchmark limitations recorded under Milestone 3 still apply.

