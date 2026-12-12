// Numeric audio analysis on mono Float32 samples. Pure, deterministic, no I/O.

/** RMS of consecutive windows of `win` samples. */
export const rmsWindows = (x: Float32Array, win: number): Float32Array => {
  const n = Math.floor(x.length / win);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let e = 0;
    for (let k = i * win; k < (i + 1) * win; k++) e += x[k]! * x[k]!;
    out[i] = Math.sqrt(e / win);
  }
  return out;
};

export const toDb = (v: number): number => 20 * Math.log10(v + 1e-12);

/**
 * Real speech onset and end from the signal: 10 ms windows louder than (peak − thresholdDb).
 * Breaths and room tone sit below that threshold, so alignment boundaries that include them are corrected.
 */
export const speechBounds = (
  x: Float32Array,
  rate: number,
  thresholdDb = 26,
): { startMs: number; endMs: number; peakDb: number } | null => {
  const win = Math.round(rate / 100);
  const r = rmsWindows(x, win);
  let peak = 0;
  for (const v of r) peak = Math.max(peak, v);
  if (peak <= 1e-6) return null;
  const thr = peak * 10 ** (-thresholdDb / 20);
  let first = -1;
  let last = -1;
  for (let i = 0; i < r.length; i++) if (r[i]! > thr) { first = i; break; }
  for (let i = r.length - 1; i >= 0; i--) if (r[i]! > thr) { last = i; break; }
  if (first < 0) return null;
  return { startMs: first * 10, endMs: (last + 1) * 10, peakDb: toDb(peak) };
};

/** In-place iterative radix-2 FFT (re/im of length 2^k). */
const fft = (re: Float64Array, im: Float64Array, inverse: boolean): void => {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b]! * cr - im[b]! * ci;
        const ti = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - tr;
        im[b] = im[a]! - ti;
        re[a] = re[a]! + tr;
        im[a] = im[a]! + ti;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] = re[i]! / n; im[i] = im[i]! / n; }
};

/**
 * Lag (in samples) at which `reference` best matches inside `signal`, searched in [-maxLag, +maxLag].
 * Positive lag: the reference content appears later in `signal`. Also returns normalised correlation (0..1).
 */
export const crossCorrelationLag = (
  signal: Float32Array,
  reference: Float32Array,
  maxLag: number,
): { lag: number; score: number } => {
  const len = Math.max(signal.length, reference.length) + maxLag;
  let n = 1;
  while (n < 2 * len) n <<= 1;
  const ar = new Float64Array(n), ai = new Float64Array(n);
  const br = new Float64Array(n), bi = new Float64Array(n);
  ar.set(signal);
  br.set(reference);
  fft(ar, ai, false);
  fft(br, bi, false);
  // signal · conj(reference)
  for (let i = 0; i < n; i++) {
    const r = ar[i]! * br[i]! + ai[i]! * bi[i]!;
    const m = ai[i]! * br[i]! - ar[i]! * bi[i]!;
    ar[i] = r;
    ai[i] = m;
  }
  fft(ar, ai, true);
  let best = -Infinity;
  let lag = 0;
  for (let d = -maxLag; d <= maxLag; d++) {
    const v = ar[(d + n) % n]!;
    if (v > best) { best = v; lag = d; }
  }
  let es = 0, er = 0;
  for (const v of signal) es += v * v;
  for (const v of reference) er += v * v;
  return { lag, score: best / Math.sqrt(es * er + 1e-12) };
};

/** Silences: runs of 10 ms windows below `thresholdDb` (absolute dBFS) lasting at least `minMs`. */
export const silences = (x: Float32Array, rate: number, thresholdDb = -40, minMs = 150): [number, number][] => {
  const r = rmsWindows(x, Math.round(rate / 100));
  const thr = 10 ** (thresholdDb / 20);
  const out: [number, number][] = [];
  let start = -1;
  for (let i = 0; i <= r.length; i++) {
    const quiet = i < r.length && r[i]! < thr;
    if (quiet && start < 0) start = i;
    if (!quiet && start >= 0) {
      if ((i - start) * 10 >= minMs) out.push([start * 10, i * 10]);
      start = -1;
    }
  }
  return out;
};
