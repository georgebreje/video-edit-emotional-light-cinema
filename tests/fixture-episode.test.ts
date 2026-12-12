// EP-FIXTURE resolves end to end against the real offline FIXTURE voice (Windows System.Speech). Not narration.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { synthesizeFixtureVoice } from "../scripts/lib/fixture-voice";
import { probeAudio } from "../scripts/lib/audio";
import { alignWords } from "../src/pipeline/align";
import { buildCaptions } from "../src/pipeline/captions";
import { FilmTemplate, resolveEpisode } from "../src/pipeline/film";
import { scriptWords } from "../src/pipeline/text";

const SRC = path.resolve("tests/fixtures/EP-FIXTURE");

describe.runIf(process.platform === "win32")("EP-FIXTURE with the fixture voice", () => {
  it("aligns 100 %, builds captions and resolves every word anchor into a valid film", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "elc-fixture-"));
    try {
      const script = fs.readFileSync(path.join(SRC, "script.txt"), "utf8").trim();
      const wav = path.join(dir, "voice.FIXTURE.wav");
      const v = synthesizeFixtureVoice(script, wav, "Microsoft David Desktop", -2);
      const a = alignWords(scriptWords(script), v.words);
      expect(a.matchRatio).toBe(1);
      const caps = buildCaptions(a.words, JSON.parse(fs.readFileSync(path.join(SRC, "captions.override.json"), "utf8")));
      expect(caps.errors).toEqual([]);
      const template = JSON.parse(fs.readFileSync(path.join(SRC, "film.template.json"), "utf8")) as FilmTemplate;
      const r = resolveEpisode(template, {
        fps: 30, width: 1080, height: 1920, audioDurationMs: probeAudio(wav).durationMs, finalHoldMs: 800,
        words: a.words, captions: caps.captions, estimated: false,
        hashes: { scriptSha256: "0".repeat(64), audioSha256: "0".repeat(64), alignmentSha256: "0".repeat(64) },
      });
      expect(r.errors).toEqual([]);
      const at = (path: string) => r.timeline.anchors.find((x) => x.path === path)?.frame;
      // The cut sits in the pause before "Inside"; both hugs start on "and held".
      const inside = a.words.find((w) => w.norm === "inside")!;
      expect(at("shots[1].start")! * (1000 / 30)).toBeLessThan(inside.startMs!);
      expect(at("shots[1].actors[2].clips[2].start")).toBeGreaterThan(at("shots[1].actors[1].clips[6].start")!);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
