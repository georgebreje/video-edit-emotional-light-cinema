# Alignment report — EP-FIXTURE

- Provider: whisper.cpp 1.5.5 / small.en
- Audio: `out/fixture/EP-FIXTURE-whisper/voiceover.FIXTURE.wav`, pcm_s16le, 13.280 s; decoded 13280 ms; speech 180–12240 ms
- Script SHA-256 `416161d48f80…`, audio SHA-256 `3aed318f9179…`
- Match: **100.0%** of 26 script words (threshold 95%); substituted 0, missing 0, extra 0
- Timing correction: 5 measured pauses (5 placed after a word), 26 words moved > 1 frame from the raw ASR times. Pause and speech edges are measured; edges inside continuous speech are placed (±~200 ms).
- First word start agrees with the measured speech onset.
- Captions: 6 cues (with captions.override.json); unheard words get no time.

## Pauses (measured)

| pause | after word |
|---|---|
| 1330–2470 ms | late. |
| 4130–5300 ms | on. |
| 5960–6540 ms | Inside, |
| 8460–9650 ms | knelt. |
| 10910–11450 ms | him, |

All script words matched.


## RESULT: OK
