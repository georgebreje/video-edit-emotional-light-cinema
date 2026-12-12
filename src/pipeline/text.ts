// Script text → spoken words. Pure functions, no I/O.

export interface ScriptWord {
  /** Index in the script word list. */
  i: number;
  /** Word exactly as written, punctuation attached (used for captions). */
  text: string;
  /** Normalised form used for matching (lower case, no accents/punctuation). */
  norm: string;
  /** Punctuation that follows the word, e.g. "," "." "?" (empty if none). */
  punct: string;
}

/** Normalise one token: lower case, unify apostrophes, strip accents and everything that is not a letter/digit/apostrophe. */
export const normWord = (s: string): string =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[‘’ʼ`´]/g, "'")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}']/gu, "")
    .replace(/^'+|'+$/g, "");

/** Split spoken script text into words. Hyphenated words stay one word; dashes and ellipses are punctuation. */
export const scriptWords = (script: string): ScriptWord[] => {
  const raw = script
    .replace(/ /g, " ")
    .replace(/\s+[–—-]+\s+/g, " — ")
    .split(/\s+/)
    .filter(Boolean);
  const out: ScriptWord[] = [];
  for (const tok of raw) {
    const norm = normWord(tok);
    if (!norm) {
      // Stand-alone punctuation (e.g. an em dash): attach it to the previous word.
      if (out.length) out[out.length - 1]!.punct += tok.replace(/[\p{L}\p{N}]/gu, "");
      continue;
    }
    const m = tok.match(/[^\p{L}\p{N}'’]+$/u);
    out.push({ i: out.length, text: tok, norm, punct: m ? m[0] : "" });
  }
  return out;
};

/** Words that must never end a caption group or a caption line. */
export const WEAK_WORDS = new Set([
  "a", "an", "the", "to", "of", "in", "on", "at", "for", "with", "from", "by", "into",
  "and", "but", "or", "so", "if", "that", "than",
  "my", "your", "his", "her", "our", "their", "its",
  "is", "was", "are", "were", "be",
]);
export const isWeak = (norm: string): boolean => WEAK_WORDS.has(norm);

/** Does the punctuation end a sentence? */
export const endsSentence = (punct: string): boolean => /[.!?…]/.test(punct);
/** Does the punctuation mark a phrase break (comma, colon, dash, sentence end)? */
export const endsPhrase = (punct: string): boolean => /[.,;:!?…—–]/.test(punct);
