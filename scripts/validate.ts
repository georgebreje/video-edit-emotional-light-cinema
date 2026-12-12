// npm run validate -- <EP-xxx> [--dir <folder>] [--audio <file>]
// Schema + structure + staleness check of every episode data file that exists. Exit 1 on any error.
import crypto from "node:crypto";
import fs from "node:fs";
import { FilmSpec } from "../src/scene/spec";
import { validateFilm } from "../src/scene/validate";
import { episodePaths, fail, parseArgs, readJson, rel, staleness } from "./lib/episode";
import { SchemaName, validateAgainst } from "./lib/schemas";

const args = parseArgs();
const p = episodePaths(args);
const errs: string[] = [];
const ok: string[] = [];
const files: [string, SchemaName][] = [[`${p.dir}/storyboard.json`, "storyboard"], [p.captions, "captions"], [p.timeline, "timeline"]];
for (const [file, schema] of files) {
  if (!fs.existsSync(file)) continue;
  const e = validateAgainst(schema, readJson(file));
  if (e.length) errs.push(...e.map((x) => `${rel(file)}: ${x}`));
  else ok.push(`${rel(file)} matches schemas/${schema}.schema.json`);
}
if (fs.existsSync(p.script)) {
  const s = fs.readFileSync(p.script, "utf8");
  if (/[[\]<>{}]/.test(s)) errs.push("script.txt contains brackets/tags (must be spoken text only)");
}
const sha = (f: string) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
if (fs.existsSync(p.alignment)) errs.push(...staleness(p, readJson(p.alignment), "alignment.json"));
if (fs.existsSync(p.captions) && fs.existsSync(p.alignment)) {
  if (readJson<{ alignmentSha256: string }>(p.captions).alignmentSha256 !== sha(p.alignment)) errs.push("captions.json is stale relative to alignment.json");
}
if (fs.existsSync(p.timeline)) {
  const t = readJson<{ scriptSha256: string; audioSha256: string | null; alignmentSha256: string }>(p.timeline);
  errs.push(...staleness(p, t, "timeline.json"));
  if (fs.existsSync(p.alignment) && t.alignmentSha256 !== sha(p.alignment)) errs.push("timeline.json is stale relative to alignment.json");
}
if (fs.existsSync(p.film)) {
  const e = validateFilm(readJson<FilmSpec>(p.film));
  if (e.length) errs.push(...e.map((x) => `film.json: ${x}`));
  else ok.push("film.json structure valid");
}
for (const m of ok) console.log(`  OK   ${m}`);
if (errs.length) fail(errs);
console.log("VALID");
