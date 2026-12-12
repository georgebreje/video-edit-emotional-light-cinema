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
