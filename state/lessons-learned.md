# Lessons learned
Record actual observed results only.

## 2026-12-10 — bootstrap M1–M3
- **Walk in the distance domain, not the time domain.** Footsteps planned over distance travelled keep planted feet fixed whatever the speed curve. Tests prove < 0.5 px slide.
- **Phase seams cause pops.** Two kneel sub-phases overlapped (slide vs pivot) and would have jumped. Make each phase start exactly where the previous one ends; the per-frame joint-jump test catches it.
- **Geometry beats guessing for contact.** A diagnostic (`npm run diag:pose`) showed the child's 109 px arm could not reach the father's back (≈150 px). It was fixed by staging (lean, distance, shoulder target), not by stretching limbs.
- **Stage props away from the emotional beat.** The first render had the hug on top of the briefcase. Set it down, then step past it.
- **Door panels hide whoever stands behind the hinge side.** Place background actors on the free-edge side of the opening.
- **ffmpeg prints tiny stats in scientific notation.** A regex without the exponent turned 7.7e-06 into 7.7 and produced false "glitch" spikes. Before trusting a measurement, check it against lossless source frames (PSNR).
- **FFmpeg 9 removed `-vsync`.** Use `-fps_mode passthrough`.
- **npm 11 blocks install scripts by default.** esbuild works without its postinstall (optional native dependency), so there's no need to approve it.
- Remotion renders are byte-deterministic here (three identical SHA-256s) with PNG frames, crf 16, x264 slow.

## 2026-12-12 — Milestone 4
- **System.Speech reports word positions as if the audio were 16 kHz/16-bit.** At 22.05 kHz the positions came out 1.378× too large, and at 44.1 kHz 2.756×. Synthesize fixture voices at 16 kHz; then the positions match the measured silences to ~10 ms.
- **Derived word ends hide pauses.** "Next word start" as an end ran "kitchen" across a 0.95 s pause. Clip ends at measured silences, or captions will linger and a cut in the pause will look like a cut inside a word.
- **Two-pass `loudnorm` (linear) landed 0.8 dB under −16 LUFS** on 16 kHz input, both for the fixture voice and a synthetic signal. A measured static trim afterwards (capped by the true-peak target) gives −16.0 after AAC.
- **Key names in story data must not overlap.** Word anchors first used `"anchor"`, which motion targets already use for body points (`{"kind": "anchor", "anchor": "back"}`). The resolver tried to bind "back" to a spoken word. Word anchors are now `"spoken"`.
- **"A clip starts" is not "something visible happens".** The hook fallback passed on a walk that began off-screen. Only measured facts get an automatic OK; anything else goes to visual review.
- **PowerShell execution policy blocks `.ps1` files here.** Keep helpers in TypeScript and pass PowerShell commands on stdin; don't change the policy.
- Prove a check can fail: the sync check was tested against a deliberately delayed copy (+120 ms measured exactly), not only against good files.

## 2026-12-12 — local Whisper (M4)
- whisper.cpp token timestamps get the words right but not the pauses: the word after a pause starts where the previous word ended (up to 1.2 s off on the fixture). Never anchor or cut on raw Whisper times; `align` corrects them from measured pauses (`src/pipeline/refine.ts`).
- Pause edges are reliable after correction (≤ 60 ms on fixtures); boundaries inside continuous speech are only placed (worst 190 ms). Anchor exact gestures to pauses.
- whisper.cpp runs from its own folder: pass absolute paths. The PowerShell stdin trick needs single-line string literals.

## 2026-12-12 — Milestone 5
- **Key options the way the user can spell them.** A file path in an option (`--asr fixture:<path>`) made the align stage stale when written relative instead of absolute. Normalise paths in keys, and hash the file itself as an input.
- **Checks inside a pipeline must not block on files the next stage rebuilds.** `validate` refused stale alignment before `align` could re-run; build now validates inputs only.
- **Mixing fixed frame numbers with word anchors ties staging to one voice's pace.** At another pace clips overlap. Anchor key actions to words; keep fixed frames for the opening only.
- **Manifests are evidence: keep paths repo-relative.** Absolute paths leaked the user folder into the records.
- A pipe that closes early (`| head`) kills a Node CLI with EPIPE mid-run; capture to a file instead when the run matters.

## 2026-12-12 — EP-001 phase A
- **Check the depth of what a hand must touch.** The floor lamp stands on the back-wall line (y 1316), main actors on the front line (y 1480): a front-line hand on the lamp would touch it through depth. EP-001 stages both characters at background depth, and the LivingRoom now draws background actors in the room, not only through the hall doorway.
- **A schema that is never loaded is never checked.** storyboard.schema.json had unescaped quotes since M4 and only broke at the first real storyboard. Tests now compile every schema.
- The animatic paid for itself on its first use: it showed the invisible background actors before any voice was recorded.

