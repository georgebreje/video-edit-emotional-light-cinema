# Quality report — EP-FIXTURE

File: `out/fixture/EP-FIXTURE-whisper/preview.mp4` (SHA-256 `c09c0fd3106cd81e…`), checked 2026-12-12T18:59:46.757Z

## Automated checks

| Check | Result | Measured | Threshold |
|---|---|---|---|
| schemas valid (timeline, captions) | OK | valid | 0 errors |
| film.json structure (shots tile, refs resolve, captions ordered ≤2 lines) | OK | valid | 0 errors |
| inputs not stale (script/audio/alignment hashes) | OK | hashes match | match |
| timeline uses real alignment (not estimated) | OK | false | false |
| video codec h264 yuv420p | OK | h264 yuv420p | h264 yuv420p |
| resolution 540×960 | OK | 540×960 | 540×960 |
| frame rate 30/1 | OK | 30/1 | 30/1 |
| frame count = timeline | OK | 423 | 423 |
| duration within 1 frame + codec tolerance | OK | 14.100 s | 14.100 s ± 0.100 |
| AAC audio track present | OK | aac | aac |
| audio not silent | OK | peak -7.4 dBFS | > -30 dBFS |
| integrated loudness | OK | -16.0 LUFS | -16 ± 1 LUFS |
| true peak | OK | -3.4 dBTP | ≤ -1.0 dBTP |
| loudness range | INFO | 2.3 LU | — |
| voice sync by cross-correlation (max offset) | OK | 0 ms over 3 windows [0.18s:0, 4.18s:0, 8.18s:0] | ≤ 33 ms |
| correlation strength (packaged audio is the source voice) | OK | 0.67 | ≥ 0.50 |
| voice over bed | INFO | N/A: the mix is narration only (no music, ambience or SFX) | — |
| final hold is silent (no speech after the audio ends) | OK | -240.0 dBFS | < -50 dBFS |
| intelligibility (transcript vs script) | OK | 100.0% | ≥ 95% |
| hook: first word within 3 s (measured from the signal) | OK | speech onset 180 ms | ≤ 3000 ms |
| no caption ends on a weak word | OK | none | none |
| caption lines ≤ max characters | OK | 0 long lines | ≤ 28 chars |
| caption cues ordered, non-overlapping, inside the film | OK | 6 cues | ordered |
| SRT matches caption cues | OK | 6 SRT cues | 6 |
| no placeholder/debug text in captions | OK | none | none |
| captions say exactly the script words | OK | 26 words | 26 script words |
| caption block inside safe area | OK | top 300px, bottom ≈ 438px | y 220..1500 |
| no flashes/pops outside planned cuts | OK | max 27.13 @155 | luma diff ≤ 8 except at cuts |
| longest still run | INFO | 13 frames | — |
| phone-size frames (300 px) for visual review | INFO | 5 in out/fixture/EP-FIXTURE-whisper/qa/phone-preview | — |

**Automated result: PASS** (0 failed).

## Review not automated

- Visual inspection: PENDING (agent must inspect contact sheet and phone frames; record findings). Phone-size frames: `out/fixture/EP-FIXTURE-whisper/qa/phone-preview`; contact sheet: `out/fixture/EP-FIXTURE-whisper/qa/contact-sheet-preview.png`.
- Listening / playback: PENDING owner playback.
