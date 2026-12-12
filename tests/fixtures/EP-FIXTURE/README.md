# EP-FIXTURE: engine test episode (not production)

Inputs for `npm run fixture:e2e`, which runs the whole M4 pipeline end to end:
fixture voice → align → timeline → render → package → QA.

- `script.txt` is a test line, not an episode script. It is excluded from the concept registry.
- The voice is synthesized offline with Windows System.Speech (`scripts/lib/fixture-voice.ts`). Its word timings come from the synthesizer, and their ends are clipped at measured silences. It is a **FIXTURE voice**: never use it as narration, never publish it.
- `film.template.json` reuses the benchmark staging. Key moments are bound to words with `AnchorRef`s: the cut, the door, the put-down, the hall door and both hugs.
- All outputs go to `out/fixture/EP-FIXTURE/` (gitignored).
