// M5: episode state machine, resumable stage runner, phase A gate, animatic estimates, deliverables, CLI stops.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { canTransition, newManifest, nextEpisodeId, setStatus } from "../src/pipeline/episode-state";
import { estimateTimings } from "../src/pipeline/estimate";
import { checkConcept, checkScript, checkStoryboard, checkTemplateAnchors, ConceptEntry, ConceptRegistry } from "../src/pipeline/start-check";
import { scriptWords } from "../src/pipeline/text";
import { resolveEstimated } from "../scripts/lib/animatic";
import { episodePaths } from "../scripts/lib/episode";
import { Stage, StageError, runStages } from "../scripts/lib/pipeline";
import { checkDeliverables } from "../scripts/lib/stages";
import { validateAgainst } from "../scripts/lib/schemas";

const FIXTURE = path.resolve("tests/fixtures/EP-FIXTURE");
const TSX = path.resolve("node_modules/tsx/dist/cli.mjs");
const tmp = () => {
  fs.mkdirSync(path.resolve("out/test"), { recursive: true });
  return fs.mkdtempSync(path.resolve("out/test/m5-"));
};
const cli = (script: string, ...args: string[]) =>
  spawnSync(process.execPath, [TSX, script, ...args], { encoding: "utf8", cwd: process.cwd() });

// A 60-word script, used for checks that need a script inside the 45–85 word target.
const SCRIPT60 =
  "She left the hall light on every night, the way her mother once did. He never asked why. " +
  "Years later, standing in the doorway with his own daughter asleep upstairs, he reached for the switch " +
  "and stopped. The light was never for the dark. It was for whoever came home late, so they would know " +
  "someone had waited.";

describe("schemas", () => {
  it("every schema file is valid JSON and compiles", () => {
    for (const name of ["storyboard", "captions", "timeline"] as const) expect(validateAgainst(name, {}).length).toBeGreaterThan(0);
  });
});

describe("episode state machine", () => {
  it("allows the workflow path and refuses shortcuts", () => {
    const path_ = ["DRAFT", "AWAITING_VOICE", "ALIGNING", "ANIMATING", "RENDERING", "QA", "REVIEW_REQUIRED", "READY", "PUBLISHED"] as const;
    for (let k = 1; k < path_.length; k++) expect(canTransition(path_[k - 1]!, path_[k]!)).toBe(true);
    expect(canTransition("DRAFT", "READY")).toBe(false);
    expect(canTransition("AWAITING_VOICE", "RENDERING")).toBe(false);
    expect(canTransition("QA", "READY")).toBe(false); // READY only from REVIEW_REQUIRED (owner approval)
    expect(canTransition("PUBLISHED", "DRAFT")).toBe(false);
    expect(canTransition("BLOCKED", "ALIGNING")).toBe(true); // CONTINUE after a fix
    expect(canTransition("REVIEW_REQUIRED", "ALIGNING")).toBe(true); // repeated CONTINUE
  });
  it("setStatus validates, logs and does not repeat identical history lines", () => {
    let m = newManifest("EP-001", "t0");
    expect(() => setStatus(m, "READY", "t1", "x")).toThrow(/illegal/);
    m = setStatus(m, "AWAITING_VOICE", "t1", "ok");
    m = setStatus(m, "AWAITING_VOICE", "t2", "ok");
    expect(m.history.map((h) => h.status)).toEqual(["DRAFT", "AWAITING_VOICE"]);
  });
  it("numbers episodes after the highest EP-NNN and ignores non-episode ids", () => {
    expect(nextEpisodeId(["EP-FIXTURE", "EP-EXAMPLE", "BENCHMARK-homecoming", "README.md"])).toBe("EP-001");
    expect(nextEpisodeId(["EP-001", "EP-009", "EP-003"])).toBe("EP-010");
  });
});

describe("resumable stage runner", () => {
  // Fake file system: stage outputs are versioned strings; keys hash the inputs they read.
  const setup = () => {
    const files = new Map<string, string>([["script", "v1"]]);
    const runs: string[] = [];
    const mk = (name: string, reads: string[], writes: string, fail?: StageError): Stage => ({
      name,
      status: "ALIGNING",
      key: () => reads.map((r) => `${r}=${files.get(r) ?? "missing"}`).join("|"),
      outputs: [writes],
      run: () => {
        if (fail) throw fail;
        runs.push(name);
        files.set(writes, `${name}(${reads.map((r) => files.get(r)).join(",")})`);
      },
    });
    const exists = (f: string) => files.has(f);
    return { files, runs, mk, exists };
  };
  const collect = () => {
    const records: Record<string, { key: string; completedAt: string; outputs: string[] }> = {};
    const events: string[] = [];
    return {
      records,
      events,
      hooks: {
        onStage: (s: Stage, a: "run" | "skip") => events.push(`${a}:${s.name}`),
        onDone: (s: Stage, r: { key: string; completedAt: string; outputs: string[] } | undefined) => {
          if (r) records[s.name] = r;
        },
        onFail: (s: Stage) => {
          delete records[s.name];
        },
      },
    };
  };

  it("runs everything once, then a repeated run skips every fresh stage", async () => {
    const { runs, mk, exists } = setup();
    const stages = [mk("align", ["script"], "alignment"), mk("timeline", ["alignment"], "timeline"), mk("render", ["timeline"], "final")];
    const c = collect();
    const r1 = await runStages(stages, c.records, c.hooks, { exists });
    expect(r1.ran).toEqual(["align", "timeline", "render"]);
    const r2 = await runStages(stages, c.records, c.hooks, { exists });
    expect(r2.ran).toEqual([]);
    expect(r2.skipped).toEqual(["align", "timeline", "render"]);
    expect(runs).toEqual(["align", "timeline", "render"]);
  });

  it("a changed input re-runs its stage and everything downstream, nothing upstream", async () => {
    const { files, runs, mk, exists } = setup();
    files.set("template", "t1");
    const stages = [mk("align", ["script"], "alignment"), mk("timeline", ["alignment", "template"], "timeline"), mk("render", ["timeline"], "final")];
    const c = collect();
    await runStages(stages, c.records, c.hooks, { exists });
    runs.length = 0;
    files.set("template", "t2"); // e.g. a REVISE of the staging only
    const r = await runStages(stages, c.records, c.hooks, { exists });
    expect(r.skipped).toEqual(["align"]);
    expect(runs).toEqual(["timeline", "render"]);
  });

  it("a deleted output makes its stage stale", async () => {
    const { files, runs, mk, exists } = setup();
    const stages = [mk("align", ["script"], "alignment"), mk("render", ["alignment"], "final")];
    const c = collect();
    await runStages(stages, c.records, c.hooks, { exists });
    runs.length = 0;
    files.delete("final");
    await runStages(stages, c.records, c.hooks, { exists });
    expect(runs).toEqual(["render"]);
  });

  it("stops at the first failure, keeps upstream records and drops the failed one", async () => {
    const { mk, exists } = setup();
    const c = collect();
    const ok = [mk("align", ["script"], "alignment"), mk("timeline", ["alignment"], "timeline")];
    await runStages(ok, c.records, c.hooks, { exists });
    const failing = [ok[0]!, mk("timeline", ["alignment"], "timeline", new StageError("anchor missing")), mk("render", ["timeline"], "final")];
    c.records.timeline = { key: "old", completedAt: "", outputs: [] };
    const r = await runStages(failing, c.records, c.hooks, { exists, force: true });
    expect(r.failed).toEqual({ stage: "timeline", error: "anchor missing", kind: "blocked" });
    expect(r.lastSuccessful).toBe("align");
    expect(c.events).not.toContain("run:render");
    expect(c.records.timeline).toBeUndefined();
    expect(c.records.align).toBeDefined();
  });

  it("reports a missing voice as awaiting-voice, not as a failure of the episode", async () => {
    const c = collect();
    const voice: Stage = { name: "voice", status: "ALIGNING", run: () => { throw new StageError("voice file not found", "awaiting-voice"); } };
    const r = await runStages([voice], c.records, c.hooks);
    expect(r.failed?.kind).toBe("awaiting-voice");
    expect(r.lastSuccessful).toBeNull();
  });
});

describe("phase A gate", () => {
  const words = scriptWords(SCRIPT60);
  it("script: spoken text only, 45–85 words", () => {
    expect(checkScript(SCRIPT60).errors).toEqual([]);
    expect(checkScript(SCRIPT60 + " (pause)").errors.join()).toMatch(/brackets, parentheses/);
    expect(checkScript("NARRATOR: " + SCRIPT60).errors.join()).toMatch(/speaker label/);
    expect(checkScript("Too short.").errors.join()).toMatch(/target 45–85/);
  });
  it("storyboard anchors must be verbatim script phrases; motions and environments must exist", () => {
    const sb = {
      episodeId: "EP-001",
      title: "t",
      beats: [
        { id: "b1", anchor: "hall light", environment: "LivingRoom", actors: ["mother"], actions: [{ actor: "mother", motion: "walk" }] },
        { id: "b2", anchor: "porch swing", environment: "Garden", actors: ["child"], actions: [{ actor: "child", motion: "cartwheel" }] },
      ],
    };
    const errs = checkStoryboard(sb, "EP-001", words).join("\n");
    expect(errs).not.toMatch(/beat b1/);
    expect(errs).toMatch(/b2: anchor "porch swing" is not in the script/);
    expect(errs).toMatch(/environment 'Garden' is not implemented/);
    expect(errs).toMatch(/motion 'cartwheel' is not in the motion registry/);
  });
  it("film template anchors must resolve to script words", () => {
    const t = { shots: [{ start: 0, doors: { front: [{ frame: { spoken: "reached for the switch", word: "switch" } }, { frame: { spoken: "the porch" } }, { frame: { spoken: "stopped", word: "light" } }] } }] };
    const errs = checkTemplateAnchors(t, words);
    expect(errs).toHaveLength(2);
    expect(errs[0]).toMatch(/shots\[0\]\.doors\.front\[1\]\.frame: anchor "the porch" is not in the script/);
    expect(errs[1]).toMatch(/word "light" is not in "stopped"/);
    expect(checkTemplateAnchors({ shots: [] }, words).join()).toMatch(/no word anchors/);
  });

  // The live registry grows with every episode: test against its two reference entries only.
  const registry = (): ConceptRegistry => {
    const r = JSON.parse(fs.readFileSync("state/concept-registry.json", "utf8")) as ConceptRegistry;
    r.entries = r.entries.filter((e) => e.id === "BENCHMARK-homecoming" || e.id === "EP-EXAMPLE");
    return r;
  };
  const entry = (over: Partial<ConceptEntry> = {}): ConceptEntry => ({
    id: "EP-001",
    status: "active",
    format: "child's perspective",
    perspective: "child",
    hook: "A small hand switches the hall light on",
    device: "The hall light left on for someone still out",
    signatureLight: "hall light",
    actors: ["child", "mother"],
    environments: ["LivingRoom"],
    props: [],
    payoff: "Someone had waited.",
    scores: { clarity: 4, distinctiveness: 4, emotionalStakes: 4, feasibility: 5 },
    rejected: [{ summary: "a" }, { summary: "b" }],
    ...over,
  });
  const withEntry = (e: ConceptEntry) => {
    const r = registry();
    r.entries.push(e);
    r.alreadyUsed.devices.push(e.device);
    r.alreadyUsed.hooks.push(e.hook);
    return r;
  };
  it("concept: benchmark settings may be reused (owner decision 2026-12-12), everything else must be new", () => {
    expect(checkConcept(withEntry(entry()), "EP-001", ["LivingRoom"])).toEqual([]);
    expect(checkConcept(registry(), "EP-001", ["LivingRoom"]).join()).toMatch(/no entry for EP-001/);
    // Most recent entry (EP-EXAMPLE) is told from the father's perspective.
    expect(checkConcept(withEntry(entry({ perspective: "father" })), "EP-001", ["LivingRoom"]).join()).toMatch(/same perspective \(father\)/);
    expect(checkConcept(withEntry(entry({ device: "Homecoming: father opens the door, sets the briefcase down, kneels; child runs into a hug" })), "EP-001", []).join()).toMatch(/same central device as BENCHMARK-homecoming/);
    expect(checkConcept(withEntry(entry({ scores: null, rejected: [] })), "EP-001", []).join()).toMatch(/scores.*rejected/s);
    expect(checkConcept(withEntry(entry()), "EP-001", ["FrontDoor"]).join()).toMatch(/environment FrontDoor, not listed/);
  });
  it("concept: a setting used by a real (non-benchmark) episode is refused", () => {
    const r = withEntry(entry({ id: "EP-001", status: "delivered" }));
    const second = entry({ id: "EP-002", perspective: "mother", hook: "h2", device: "d2", payoff: "p2" });
    r.entries.push(second);
    r.alreadyUsed.devices.push("d2");
    r.alreadyUsed.hooks.push("h2");
    expect(checkConcept(r, "EP-002", ["LivingRoom"]).join()).toMatch(/setting LivingRoom already used by EP-001/);
  });
});

describe("animatic (estimated timings)", () => {
  it("estimates ordered, non-overlapping words with longer pauses at punctuation and a measured pace", () => {
    const e = estimateTimings(scriptWords(SCRIPT60));
    for (let k = 1; k < e.words.length; k++) expect(e.words[k]!.startMs!).toBeGreaterThan(e.words[k - 1]!.endMs!);
    const gap = (k: number) => e.words[k + 1]!.startMs! - e.words[k]!.endMs!;
    const night = e.words.findIndex((w) => w.text === "night,");
    const did = e.words.findIndex((w) => w.text === "did.");
    expect(gap(did)).toBeGreaterThan(gap(night));
    expect(gap(night)).toBeGreaterThan(gap(0));
    const wpm = e.words.length / (e.durationMs / 60000);
    expect(wpm).toBeGreaterThan(110);
    expect(wpm).toBeLessThan(165);
  });
  it("resolves an anchored film from estimates and marks film and timeline estimated", () => {
    const dir = tmp();
    try {
      fs.writeFileSync(path.join(dir, "script.txt"), SCRIPT60);
      const at = (spoken: string, edge = "start") => ({ spoken, edge });
      const template = {
        id: "EP-TEST",
        shots: [
          { id: "a", environment: "LivingRoom", start: 0, actors: [{ id: "mother", kind: "mother", x: 420, facing: 1, clips: [{ motion: "idle", start: 0 }] }] },
          {
            id: "b",
            environment: "FrontDoor",
            start: at("Years later", "before"),
            actors: [{ id: "father", kind: "father", x: 300, facing: 1, clips: [{ motion: "idle", start: at("Years later", "before") }] }],
          },
        ],
      };
      fs.writeFileSync(path.join(dir, "film.template.json"), JSON.stringify(template));
      const r = resolveEstimated(episodePaths({ positional: ["EP-TEST"], flags: { dir } }));
      expect(r.captionErrors).toEqual([]);
      expect(r.resolved.errors).toEqual([]);
      expect(r.resolved.film.estimated).toBe(true);
      expect(r.resolved.timeline.estimated).toBe(true);
      expect(r.resolved.timeline.audioSha256).toBeNull();
      expect(r.resolved.timeline.scenes[1]!.startFrame).toBeGreaterThan(0);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  it("exposes staging tuned to another pace (the fixture's fixed frames vs estimated timing)", () => {
    const r = resolveEstimated(episodePaths({ positional: ["EP-FIXTURE"], flags: { dir: FIXTURE } }));
    expect(r.resolved.errors.join()).toMatch(/falls inside the word "Inside,"|overlap/);
  });
  it("render:episode refuses an estimated timeline", () => {
    const dir = tmp();
    try {
      for (const f of ["script.txt", "film.template.json"]) fs.copyFileSync(path.join(FIXTURE, f), path.join(dir, f));
      const p = episodePaths({ positional: ["EP-FIXTURE"], flags: { dir } });
      const r = resolveEstimated(p);
      fs.writeFileSync(p.alignment, JSON.stringify(r.alignmentRecord));
      fs.writeFileSync(p.timeline, JSON.stringify(r.resolved.timeline));
      fs.writeFileSync(p.film, JSON.stringify(r.resolved.film));
      const out = cli("scripts/render-episode.ts", "EP-FIXTURE", "--dir", dir);
      expect(out.status).toBe(1);
      expect(out.stderr).toMatch(/estimated \(animatic\)/);
      expect(fs.existsSync(p.final)).toBe(false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});

describe("deliverables (package stage)", () => {
  it("lists missing files, identical platform copy, bad YouTube format and hashtag spam", () => {
    const dir = tmp();
    try {
      const p = episodePaths({ positional: ["EP-001"], flags: { dir } });
      const fix = checkDeliverables(p, true);
      expect(fix.join()).toMatch(/missing .*final\.mp4/);
      expect(fix.join()).not.toMatch(/facebook/);
      fs.writeFileSync(path.join(dir, "facebook.txt"), "Same words.");
      fs.writeFileSync(path.join(dir, "instagram.txt"), "Same words.");
      fs.writeFileSync(path.join(dir, "tiktok.txt"), "A light left on. #a #b #c #d #e #f");
      fs.writeFileSync(path.join(dir, "youtube.txt"), "Only a title");
      const errs = checkDeliverables(p, false).join("\n");
      expect(errs).toMatch(/missing .*idea\.md/);
      expect(errs).toMatch(/facebook\.txt and instagram\.txt are identical/);
      expect(errs).toMatch(/tiktok\.txt: 6 hashtags/);
      expect(errs).toMatch(/youtube\.txt: a description must follow/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("CONTINUE without a voice file (CLI)", () => {
  it("stops at the voice stage with exit 2, keeps AWAITING_VOICE and invents nothing; a repeat does the same", () => {
    const dir = tmp();
    try {
      for (const f of ["script.txt", "film.template.json", "captions.override.json"]) fs.copyFileSync(path.join(FIXTURE, f), path.join(dir, f));
      for (let k = 0; k < 2; k++) {
        const r = cli("scripts/build.ts", "EP-FIXTURE", "--dir", dir);
        expect(r.status).toBe(2);
        expect(r.stdout + r.stderr).toMatch(/STOPPED at voice/);
        expect(r.stdout + r.stderr).toContain(path.join(dir, "voiceover.mp3"));
      }
      const m = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
      expect(m.status).toBe("AWAITING_VOICE");
      expect(m.lastSuccessfulStage).toBeNull();
      expect(m.stages).toEqual({});
      for (const f of ["alignment.json", "captions.json", "timeline.json", "film.json"]) expect(fs.existsSync(path.join(dir, f))).toBe(false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
