export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const sum = (a) => a.reduce((s, x) => s + x, 0);
export const mean = (a) => (a.length ? sum(a) / a.length : 0);

export function median(a) {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Median absolute deviation. */
export function mad(a) {
  const m = median(a);
  return median(a.map((x) => Math.abs(x - m)));
}

/** Linear-interpolated quantile, q in [0, 1]. */
export function quantile(a, q) {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

/**
 * Percent rank in [0, 1] for every key of a Map(key -> value).
 * Ties get the average rank. A single entry gets a neutral 0.5.
 */
export function percentRanks(map) {
  const entries = [...map.entries()];
  const n = entries.length;
  if (n === 0) return new Map();
  if (n === 1) return new Map([[entries[0][0], 0.5]]);
  const sorted = entries.map((e) => e[1]).sort((a, b) => a - b);
  return new Map(
    entries.map(([k, v]) => {
      let lo = 0;
      while (lo < n && sorted[lo] < v) lo++;
      let hi = lo;
      while (hi < n && sorted[hi] === v) hi++;
      return [k, (lo + hi - 1) / 2 / (n - 1)];
    }),
  );
}

export const round = (x, d = 2) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);
