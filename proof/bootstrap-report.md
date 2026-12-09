# Bootstrap report — Emotional Light Cinema engine

Status: **Milestones 1–3 complete. Visual benchmark REVIEW_REQUIRED (owner).** Milestones 4–5 not started.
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

## Licensing (owner must confirm)
- **Remotion** (LICENSE.md, main branch): free for individuals, for-profit organisations with **up to 3 employees**, non-profits, and evaluation; commercial videos allowed under the free licence. Larger companies need a Company License. *Assumption recorded: the owner qualifies for the free licence. Please confirm.* LICENSE.md notes the terms change slightly in Remotion 5.0 (not reviewed; we use 4.0.549).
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
