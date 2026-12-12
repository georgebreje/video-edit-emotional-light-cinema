// Phrase captions from aligned words. Pure, no I/O. Times come only from real aligned words.
import { AlignedWord } from "./align";
import { endsPhrase, endsSentence, isWeak, normWord } from "./text";

export interface CaptionOptions {
  minWords: number;
  maxWords: number;
  /** Max characters per caption line (≈ 810 px safe width at 54 px EB Garamond). */
  maxLineChars: number;
  maxLines: number;
  /** A silence of at least this long between two words ends a group. */
  pauseBreakMs: number;
  /** Caption appears this long before the first word (never before the previous cue ends). */
  leadMs: number;
  /** Caption stays this long after the last word (never past the next cue start). */
  tailMs: number;
}
export const DEFAULT_CAPTION_OPTIONS: CaptionOptions = {
  minWords: 2,
  maxWords: 6,
  maxLineChars: 28,
  maxLines: 2,
  pauseBreakMs: 350,
  leadMs: 80,
  tailMs: 450,
};

/** Optional per-episode caption data (captions.override.json). */
export interface CaptionOverride {
  /** Explicit groups, in order: each is the exact spoken text of one caption. Groups not listed are split automatically. */
  groups?: string[];
  /** Words (normalised match) shown in amber italic. Use sparingly. */
  emphasis?: string[];
}

export interface CaptionLineWord {
  text: string;
  emphasis?: boolean;
}
export interface TimedCaption {
  startMs: number;
  endMs: number;
  /** Script word indices in this caption. */
  words: number[];
  lines: CaptionLineWord[][];
}

const lineLen = (ws: readonly AlignedWord[]) => ws.reduce((n, w, k) => n + w.text.length + (k ? 1 : 0), 0);

/** Split one group into ≤ maxLines balanced lines; a line never ends on a weak word. Returns null if it cannot fit. */
export const splitLines = (ws: readonly AlignedWord[], o: CaptionOptions): AlignedWord[][] | null => {
  if (lineLen(ws) <= o.maxLineChars) return [[...ws]];
  if (o.maxLines < 2) return null;
  let best: AlignedWord[][] | null = null;
  let bestScore = Infinity;
  for (let k = 1; k < ws.length; k++) {
    const a = ws.slice(0, k);
    const b = ws.slice(k);
    if (lineLen(a) > o.maxLineChars || lineLen(b) > o.maxLineChars) continue;
    const weakEnd = isWeak(a[a.length - 1]!.norm) ? 1000 : 0;
    // Prefer breaking after punctuation, then balance.
    const punct = endsPhrase(a[a.length - 1]!.punct) ? -4 : 0;
    const score = weakEnd + punct + Math.abs(lineLen(a) - lineLen(b));
    if (score < bestScore) {
      bestScore = score;
      best = [a, b];
    }
  }
  return best && bestScore < 1000 ? best : null;
};

/** Automatic grouping: break at sentence ends, at phrase punctuation or long pauses, or at maxWords / line capacity. */
export const groupWords = (words: readonly AlignedWord[], o: CaptionOptions = DEFAULT_CAPTION_OPTIONS): AlignedWord[][] => {
  const groups: AlignedWord[][] = [];
  let cur: AlignedWord[] = [];
  const gapAfter = (k: number): number => {
    const a = words[k];
    const b = words[k + 1];
    return a?.endMs != null && b?.startMs != null ? b.startMs - a.endMs : 0;
  };
  for (let k = 0; k < words.length; k++) {
    const w = words[k]!;
    cur.push(w);
    const last = k === words.length - 1;
    const next = words[k + 1];
    const fitsNext = next ? splitLines([...cur, next], o) !== null && cur.length + 1 <= o.maxWords : false;
    const sentence = endsSentence(w.punct);
    const phrase = endsPhrase(w.punct) && cur.length >= o.minWords;
    const pause = gapAfter(k) >= o.pauseBreakMs && cur.length >= o.minWords;
    if (last || sentence || phrase || pause || !fitsNext) {
      // A forced (non-punctuated) break must not leave a weak word at the end: carry it into the next group.
      if (!last && !endsPhrase(w.punct) && isWeak(w.norm) && cur.length > 1) {
        cur.pop();
        groups.push(cur);
        cur = [w];
        continue;
      }
      groups.push(cur);
      cur = [];
    }
  }
  if (cur.length) groups.push(cur);
  return groups;
};

/** Apply explicit groups from captions.override.json; remaining words are grouped automatically. */
export const groupWithOverride = (
  words: readonly AlignedWord[],
  override: CaptionOverride | undefined,
  o: CaptionOptions = DEFAULT_CAPTION_OPTIONS,
): AlignedWord[][] => {
  if (!override?.groups?.length) return groupWords(words, o);
  const explicit = override.groups.map((g) => g.split(/\s+/).map(normWord).filter(Boolean));
  const out: AlignedWord[][] = [];
  let k = 0;
  let pending: AlignedWord[] = [];
  const flush = () => {
    if (pending.length) out.push(...groupWords(pending, o));
    pending = [];
  };
  let gi = 0;
  while (k < words.length) {
    const g = explicit[gi];
    if (g && g.every((n, j) => words[k + j]?.norm === n)) {
      flush();
      out.push(words.slice(k, k + g.length));
      k += g.length;
      gi++;
    } else {
      pending.push(words[k]!);
      k++;
    }
  }
  flush();
  if (gi < explicit.length) {
    throw new Error(`captions override: group "${override.groups[gi]}" does not match the script words in order`);
  }
  return out;
};

export interface CaptionBuild {
  captions: TimedCaption[];
  errors: string[];
}

/** Time the groups from their real words and lay out lines. */
export const buildCaptions = (
  words: readonly AlignedWord[],
  override?: CaptionOverride,
  o: CaptionOptions = DEFAULT_CAPTION_OPTIONS,
): CaptionBuild => {
  const errors: string[] = [];
  const emph = new Set((override?.emphasis ?? []).map(normWord));
  let groups: AlignedWord[][];
  try {
    groups = groupWithOverride(words, override, o);
  } catch (e) {
    return { captions: [], errors: [(e as Error).message] };
  }
  const timed = groups.map((g) => {
    const t = g.filter((w) => w.startMs !== null && w.endMs !== null);
    return { g, start: t.length ? t[0]!.startMs! : null, end: t.length ? Math.max(...t.map((w) => w.endMs!)) : null };
  });
  const captions: TimedCaption[] = [];
  timed.forEach(({ g, start, end }, idx) => {
    const label = g.map((w) => w.text).join(" ");
    if (start === null || end === null) {
      errors.push(`caption "${label}": none of its words were heard, so it has no real timing`);
      return;
    }
    const lines = splitLines(g, o);
    if (!lines) {
      errors.push(`caption "${label}": does not fit in ${o.maxLines} lines of ${o.maxLineChars} characters`);
      return;
    }
    const prevEnd = captions.length ? captions[captions.length - 1]!.endMs : 0;
    const nextStart = timed.slice(idx + 1).find((x) => x.start !== null)?.start ?? Infinity;
    const s = Math.max(prevEnd, start - o.leadMs, 0);
    // Hold after the last word, but hand over to the next caption when it starts (its own lead-in included).
    const e = Math.min(end + o.tailMs, Math.max(end, nextStart - o.leadMs));
    captions.push({
      startMs: Math.round(s),
      endMs: Math.round(e),
      words: g.map((w) => w.i),
      lines: lines.map((l) => l.map((w) => ({ text: w.text, ...(emph.has(w.norm) ? { emphasis: true } : {}) }))),
    });
  });
  // Guarantee order / non-overlap after rounding.
  for (let k = 1; k < captions.length; k++) {
    if (captions[k]!.startMs < captions[k - 1]!.endMs) captions[k - 1]!.endMs = captions[k]!.startMs;
    if (captions[k - 1]!.endMs <= captions[k - 1]!.startMs) errors.push(`caption ${k - 1} collapsed to zero length`);
  }
  return { captions, errors };
};

const srtTime = (ms: number): string => {
  const t = Math.max(0, Math.round(ms));
  const h = Math.floor(t / 3_600_000);
  const m = Math.floor((t % 3_600_000) / 60_000);
  const s = Math.floor((t % 60_000) / 1000);
  const r = t % 1000;
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(h)}:${p(m)}:${p(s)},${p(r, 3)}`;
};

export const toSrt = (captions: readonly TimedCaption[]): string =>
  captions
    .map((c, k) => `${k + 1}\n${srtTime(c.startMs)} --> ${srtTime(c.endMs)}\n${c.lines.map((l) => l.map((w) => w.text).join(" ")).join("\n")}\n`)
    .join("\n");
