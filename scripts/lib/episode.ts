// Episode folder layout, argument parsing and staleness checks (hashes). Paths are repo-relative where recorded.
import fs from "node:fs";
import path from "node:path";
import { sha256File } from "./media";

export interface EpisodePaths {
  id: string;
  dir: string;
  script: string;
  audio: string;
  template: string;
  captionsOverride: string;
  alignment: string;
  alignmentReport: string;
  captions: string;
  srt: string;
  timeline: string;
  film: string;
  build: string;
  preview: string;
  final: string;
  thumbnail: string;
  qaDir: string;
  qaJson: string;
  qualityReport: string;
}

export interface Args {
  positional: string[];
  flags: Record<string, string | true>;
}
export const parseArgs = (argv = process.argv.slice(2)): Args => {
  const positional: string[] = [];
  const flags: Record<string, string | true> = {};
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k]!;
    if (a.startsWith("--")) {
      const [key, inline] = a.slice(2).split("=", 2) as [string, string | undefined];
      const next = argv[k + 1];
      if (inline !== undefined) flags[key] = inline;
      else if (next !== undefined && !next.startsWith("--")) { flags[key] = next; k++; }
      else flags[key] = true;
    } else positional.push(a);
  }
  return { positional, flags };
};

export const rel = (p: string): string => path.relative(process.cwd(), p).replaceAll("\\", "/");

/** episodes/<id>/ by default; --dir overrides (used for fixtures under out/). --audio overrides voiceover.mp3. */
export const episodePaths = (args: Args): EpisodePaths => {
  const id = args.positional[0];
  if (!id) throw new Error("usage: <EP-xxx> [--dir <folder>] [--audio <file>]");
  const dir = path.resolve(typeof args.flags.dir === "string" ? args.flags.dir : path.join("episodes", id));
  if (!fs.existsSync(dir)) throw new Error(`episode folder not found: ${dir}`);
  const j = (f: string) => path.join(dir, f);
  return {
    id,
    dir,
    script: j("script.txt"),
    audio: typeof args.flags.audio === "string" ? path.resolve(args.flags.audio) : j("voiceover.mp3"),
    template: j("film.template.json"),
    captionsOverride: j("captions.override.json"),
    alignment: j("alignment.json"),
    alignmentReport: j("alignment-report.md"),
    captions: j("captions.json"),
    srt: j("captions.srt"),
    timeline: j("timeline.json"),
    film: j("film.json"),
    build: j("build"),
    preview: j("preview.mp4"),
    final: j("final.mp4"),
    thumbnail: j("thumbnail.png"),
    qaDir: j("qa"),
    qaJson: j("qa.json"),
    qualityReport: j("quality-report.md"),
  };
};

export const readJson = <T>(file: string): T => {
  if (!fs.existsSync(file)) throw new Error(`missing ${rel(file)}`);
  return JSON.parse(fs.readFileSync(file, "utf8")) as T;
};
export const writeJson = (file: string, data: unknown): void => {
  // Atomic: write then rename, so an interrupted run never leaves a half-written file.
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n");
  fs.renameSync(tmp, file);
};

/** Current hashes of the inputs that every derived file depends on. */
export const inputHashes = (p: EpisodePaths) => ({
  scriptSha256: sha256File(p.script),
  audioSha256: fs.existsSync(p.audio) ? sha256File(p.audio) : null,
});

/** Errors when a derived file was built from a different script or audio than the ones on disk now. */
export const staleness = (p: EpisodePaths, recorded: { scriptSha256: string; audioSha256: string | null }, what: string): string[] => {
  const now = inputHashes(p);
  const errs: string[] = [];
  if (recorded.scriptSha256 !== now.scriptSha256) errs.push(`${what} is stale: script.txt changed since it was built`);
  if (recorded.audioSha256 !== now.audioSha256) errs.push(`${what} is stale: the voice audio changed since it was built`);
  return errs;
};

export const fail = (msg: string | string[]): never => {
  for (const m of Array.isArray(msg) ? msg : [msg]) console.error(`ERROR ${m}`);
  process.exit(1);
};
