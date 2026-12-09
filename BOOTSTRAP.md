# First implementation mission
Build a small, working local engine before building a multi-agent factory. Read all project instructions. Inspect current folder and platform; check node/npm, ffmpeg/ffprobe, available disk, Remotion licensing and compatible dependency versions. Use official documentation in REFERENCES.md. Report genuine blockers. Do not claim installation or tests that did not occur.

## Milestones (execute in order)
1. Initialize React/TypeScript/Remotion with reproducible dependencies, lockfile, typecheck/test scripts, local render CLI and Windows-compatible paths. Add `.gitignore` exclusions for generated audio/video, model cache and secrets. Keep supplied documentation intact. Verify local run.
2. Implement style tokens, shared 2D rig with FK and two-bone IK where necessary, father/mother/child variants, physical light sources, ground contact shadows and environment components. First build FrontDoor + LivingRoom only. Use actual vector assets with layered depth, no neon. Implement idle, walk, stop, kneel, reach, hug, door-open, prop put-down. Test fixed feet, hand targets and continuity.
3. Implement an audio-independent 10–15s visual benchmark (father comes home, sets bag down, kneels, child approaches, hug, mother at door, warm light). Create a separate synthetic test tone or silent preview explicitly marked as fixture; never pass it off as narration. Render 540×960 draft and full 1080×1920 MP4. Export contact sheet and keyframes. Examine multiple frames and motion; ask owner to review the actual MP4 and style. Save evidence in proof/ and state. No production until owner approves or explicitly accepts limitations.
4. Implement JSON validation, audio probing, alignment adapter (local Whisper with real word timings; optional forced alignment), SRT and caption components. Use matching transcript; flag differences and stale timestamps. Implement frame-based timeline, audio mix, and packaging. Run unit/integration tests; fixture audio must be clearly labeled. For actual narration integration, use an owner-supplied sample, or mark that part unverified until the first CONTINUE. Do not make paid calls.
5. Implement resumable START/CONTINUE workflow with state and asset registry; use one agent in sequential roles. Provide runnable helper scripts (e.g. npm run validate, preview, render, qa; verify names before documenting), no dependency on agent-specific MCP. Test state transition with missing audio and repeated CONTINUE, and save actual commands/results in proof/bootstrap-report.md. Engine may be marked ENGINE_READY only after visual benchmark approval and technical checks; real narration QA may be pending until first production episode and must be disclosed.

## Acceptance
- Real playable H.264 MP4, 1080×1920, 30 fps, yuv420p; inspect via ffprobe and actual frames.
- All three characters distinct, no floating feet, no disconnected limbs or sudden flips; believable movement and hand contact in hug.
- Light anchored to lamp/door/window, visible shadows, editorial type, consistent approved palette.
- At least one reusable scene and motion used twice in tests. No monolithic per-episode hardcoding.
- Record limitations, visual review pending if applicable, and exactly how owner can run the demo.

Only after evidence is produced and reviewed, transition to ENGINE_READY. Update state on disk. Do not build SaaS, dashboard, online shop, mass posting or many subagents during bootstrap.
