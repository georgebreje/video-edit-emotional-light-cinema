import { describe, expect, it } from "vitest";
import { AsrWord, alignWords } from "../src/pipeline/align";
import { resolveAnchor } from "../src/pipeline/anchors";
import { DEFAULT_CAPTION_OPTIONS, buildCaptions, groupWords, splitLines, toSrt } from "../src/pipeline/captions";
import { resolveEpisode } from "../src/pipeline/film";
import { isWeak, normWord, scriptWords } from "../src/pipeline/text";

// FIXTURE timings: hand-written test data for pure-logic tests, not narration.
const asrFrom = (text: string, startMs = 300, wordMs = 280, gapMs = 60, pauses: Record<number, number> = {}): AsrWord[] => {
  let t = startMs;
  return text.split(/\s+/).map((w, k) => {
    t += pauses[k] ?? 0;
    const x = { text: ` ${w}`, startMs: t, endMs: t + wordMs, confidence: 0.9 };
    t += wordMs + gapMs;
    return x;
  });
};

describe("script text", () => {
  it("normalises case, accents, curly apostrophes and punctuation", () => {
    expect(normWord("Don’t,")).toBe("don't");
    expect(normWord("Café!")).toBe("cafe");
    expect(normWord("—")).toBe("");
  });
  it("splits words, keeps punctuation, attaches stand-alone dashes", () => {
    const w = scriptWords("Dad, can we play? Not now — tomorrow.");
    expect(w.map((x) => x.norm)).toEqual(["dad", "can", "we", "play", "not", "now", "tomorrow"]);
    expect(w[0]!.punct).toBe(",");
    expect(w[3]!.punct).toBe("?");
    expect(w[5]!.punct).toBe("—");
  });
});

describe("alignment (reconcile ASR with script)", () => {
  const script = scriptWords("Every evening, he came home tired.");
  it("copies real times on an exact transcript", () => {
    const asr = asrFrom("Every evening he came home tired.");
    const a = alignWords(script, asr);
    expect(a.matchRatio).toBe(1);
    expect(a.words.map((w) => w.startMs)).toEqual(asr.map((w) => w.startMs));
    expect(a.extra).toEqual([]);
  });
  it("flags missing words without inventing a time for them", () => {
    const asr = asrFrom("Every evening he home tired");
    const a = alignWords(script, asr);
    const came = a.words.find((w) => w.norm === "came")!;
    expect(came.status).toBe("missing");
    expect(came.startMs).toBeNull();
    expect(a.counts.missing).toBe(1);
    expect(a.matchRatio).toBeCloseTo(5 / 6);
  });
  it("records substitutions (with what was heard) and extra words", () => {
    const asr = asrFrom("Every evening he came back home tired um");
    const a = alignWords(script, asr);
    expect(a.counts.extra).toBe(2);
    expect(a.extra.map((x) => x.text)).toEqual(["back", "um"]);
    const sub = alignWords(script, asrFrom("Every evening she came home tired"));
    const he = sub.words.find((w) => w.norm === "he")!;
    expect(he.status).toBe("substituted");
    expect(he.heard).toBe("she");
    expect(he.startMs).not.toBeNull();
  });
  it("merges apostrophe tokens and two-token splits of one script word", () => {
    const s = scriptWords("Goodnight, don't go.");
    const asr: AsrWord[] = [
      { text: " Good", startMs: 0, endMs: 200, confidence: 1 },
      { text: " night", startMs: 210, endMs: 400, confidence: 1 },
      { text: " don", startMs: 500, endMs: 600, confidence: 1 },
      { text: "'t", startMs: 600, endMs: 700, confidence: 1 },
      { text: " go.", startMs: 750, endMs: 900, confidence: 1 },
    ];
    const a = alignWords(s, asr);
    expect(a.matchRatio).toBe(1);
    expect(a.words[0]).toMatchObject({ startMs: 0, endMs: 400 });
    expect(a.words[1]).toMatchObject({ norm: "don't", startMs: 500, endMs: 700 });
  });
});

describe("captions", () => {
  const text = "Every evening, he came home exhausted. His little boy always asked the same question. Dad, can we play?";
  const words = alignWords(scriptWords(text), asrFrom(text)).words;

  it("groups at punctuation, 2–6 words, never ending on a weak word", () => {
    const g = groupWords(words);
    for (const grp of g) {
      expect(grp.length).toBeLessThanOrEqual(DEFAULT_CAPTION_OPTIONS.maxWords);
      const last = grp[grp.length - 1]!;
      if (!/[.,;:!?…—]/.test(last.punct)) expect(isWeak(last.norm)).toBe(false);
    }
    expect(g.map((x) => x.map((w) => w.text).join(" "))).toEqual([
      "Every evening,",
      "he came home exhausted.",
      "His little boy always asked",
      "the same question.",
      "Dad, can we play?",
    ]);
  });

  it("moves a weak word forward when a long phrase must break without punctuation", () => {
    const t = "He carried the heavy bag of tools to the old truck";
    const w = alignWords(scriptWords(t), asrFrom(t)).words;
    const g = groupWords(w);
    for (const grp of g.slice(0, -1)) expect(isWeak(grp[grp.length - 1]!.norm)).toBe(false);
    expect(g.flat().map((x) => x.text).join(" ")).toBe(t);
  });

  it("breaks a group at a long pause (the weak-word rule still wins)", () => {
    const t = "I waited at home for you all night";
    const w = alignWords(scriptWords(t), asrFrom(t, 0, 250, 50, { 4: 700 })).words;
    expect(groupWords(w).map((x) => x.map((y) => y.text).join(" "))).toEqual(["I waited at home", "for you all night"]);
    const v = alignWords(scriptWords("I waited for you"), asrFrom("I waited for you", 0, 250, 50, { 3: 700 })).words;
    expect(groupWords(v).map((x) => x.map((y) => y.text).join(" "))).toEqual(["I waited", "for you"]);
  });

  it("splits long groups into two balanced lines without a weak line ending", () => {
    const t = "Tomorrow wasn't what his little boy needed";
    const w = alignWords(scriptWords(t), asrFrom(t)).words;
    const lines = splitLines(w.slice(0, 6), DEFAULT_CAPTION_OPTIONS)!;
    expect(lines).toHaveLength(2);
    for (const l of lines) expect(l.map((x) => x.text).join(" ").length).toBeLessThanOrEqual(28);
    expect(isWeak(lines[0]![lines[0]!.length - 1]!.norm)).toBe(false);
  });

  it("times cues from real words: ordered, non-overlapping, within speech + tail", () => {
    const { captions, errors } = buildCaptions(words, { emphasis: ["play"] });
    expect(errors).toEqual([]);
    for (let k = 0; k < captions.length; k++) {
      const c = captions[k]!;
      expect(c.endMs).toBeGreaterThan(c.startMs);
      if (k) expect(c.startMs).toBeGreaterThanOrEqual(captions[k - 1]!.endMs);
      const first = words[c.words[0]!]!.startMs!;
      expect(c.startMs).toBeLessThanOrEqual(first);
      expect(c.startMs).toBeGreaterThanOrEqual(first - DEFAULT_CAPTION_OPTIONS.leadMs);
    }
    expect(captions.at(-1)!.lines.flat().find((w) => w.text === "play?")!.emphasis).toBe(true);
    expect(toSrt(captions)).toMatch(/^1\n00:00:00,220 --> 00:00:0\d,\d{3}\nEvery evening,\n/);
  });

  it("applies explicit groups and rejects groups that do not match the script", () => {
    const { captions } = buildCaptions(words, { groups: ["Dad, can we play?"] });
    expect(captions.at(-1)!.lines.flat().map((w) => w.text).join(" ")).toBe("Dad, can we play?");
    expect(buildCaptions(words, { groups: ["Mum, can we play?"] }).errors[0]).toMatch(/does not match/);
  });

  it("refuses to time a caption whose words were never heard", () => {
    const t = "Dad, can we play?";
    const a = alignWords(scriptWords(t), []).words;
    expect(buildCaptions(a).errors[0]).toMatch(/no real timing/);
  });
});

describe("word anchors", () => {
  const text = "He came home. She came home too. The light was on.";
  const words = alignWords(scriptWords(text), asrFrom(text, 0, 300, 100, { 3: 600 })).words;

  it("binds to the word start, end, or the pause before it, plus offset", () => {
    const light = words.find((w) => w.norm === "light")!;
    expect(resolveAnchor(words, { spoken: "the light", word: "light" })).toMatchObject({ ms: light.startMs });
    expect(resolveAnchor(words, { spoken: "the light", word: "light", edge: "end", offsetMs: 100 })).toMatchObject({ ms: light.endMs! + 100 });
    const she = words[3]!;
    const before = resolveAnchor(words, { spoken: "She came", edge: "before" });
    expect(typeof before).toBe("object");
    const ms = (before as { ms: number }).ms;
    expect(ms).toBeGreaterThan(words[2]!.endMs!);
    expect(ms).toBeLessThan(she.startMs!);
  });

  it("fails on missing, ambiguous or unheard anchors (no fallback time)", () => {
    expect(resolveAnchor(words, { spoken: "the door" })).toMatch(/not in the script/);
    expect(resolveAnchor(words, { spoken: "came home" })).toMatch(/ambiguous/);
    expect(resolveAnchor(words, { spoken: "came home", occurrence: 2 })).toMatchObject({ wordIndex: 4 });
    const deaf = alignWords(scriptWords(text), asrFrom("He came home. She came home too.", 0)).words;
    expect(resolveAnchor(deaf, { spoken: "the light" })).toMatch(/not heard/);
  });
});

describe("episode film resolution", () => {
  const text = "He came home. The light was on.";
  const words = alignWords(scriptWords(text), asrFrom(text, 200, 300, 100, { 3: 500 })).words;
  const captions = buildCaptions(words).captions;
  const base = {
    fps: 30,
    width: 1080,
    height: 1920,
    audioDurationMs: 3500,
    finalHoldMs: 800,
    words,
    captions,
    estimated: false,
    hashes: { scriptSha256: "a".repeat(64), audioSha256: "b".repeat(64), alignmentSha256: "c".repeat(64) },
  };
  const template = (cut: unknown) => ({
    id: "EP-TEST",
    thumbnail: { spoken: "light", edge: "end" as const },
    shots: [
      {
        id: "A",
        environment: "FrontDoor",
        start: 0,
        actors: [{ id: "father", kind: "father", x: 200, facing: 1, clips: [{ motion: "walk", start: { spoken: "came", offsetMs: -300 }, params: { toX: 400 } }] }],
      },
      { id: "B", environment: "LivingRoom", start: cut, actors: [] },
    ],
  });

  it("derives duration from the audio, fills ends, resolves anchors to frames and validates", () => {
    const r = resolveEpisode(template({ spoken: "The light", edge: "before" }), base);
    expect(r.errors).toEqual([]);
    expect(r.timeline.durationFrames).toBe(Math.ceil((4.3) * 30));
    const came = words[1]!;
    const clip = r.film.shots[0]!.actors[0]!.clips[0]!;
    expect(clip.start).toBe(Math.round(((came.startMs! - 300) * 30) / 1000));
    expect(clip.end).toBe(r.film.shots[0]!.end);
    expect(r.film.shots[1]!.end).toBe(r.timeline.durationFrames);
    expect(r.timeline.scenes.map((s) => s.beatId)).toEqual(["A", "B"]);
    expect(r.timeline.anchors).toHaveLength(3);
    expect(r.film.captions!.length).toBe(captions.length);
  });

  it("rejects a cut inside a spoken word, and unresolved anchors", () => {
    expect(resolveEpisode(template({ spoken: "light", offsetMs: 100 }), base).errors.join()).toMatch(/inside the word "light"/);
    expect(resolveEpisode(template({ spoken: "the lamp" }), base).errors.join()).toMatch(/not in the script/);
  });
});
