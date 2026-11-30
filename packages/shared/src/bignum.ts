/**
 * Normalized scientific representation for idle-scale numbers (1K, 1M, 1B, 1T, Qa, Qi, ...).
 * Value = m * 10^e where m === 0 (with e === 0) or 1 <= m < 10.
 */
export interface BigNum {
  readonly m: number;
  readonly e: number;
}

export const BN_ZERO: BigNum = { m: 0, e: 0 };

const BASE_SUFFIXES = ["", "K", "M", "B", "T", "Qa", "Qi", "Sx", "Sp", "Oc", "No"];

export function normalize(m: number, e: number): BigNum {
  if (!Number.isFinite(m) || !Number.isFinite(e) || m <= 0) {
    return BN_ZERO;
  }
  const log = Math.floor(Math.log10(m));
  let normE = Math.trunc(e) + log;
  let normM = m / 10 ** log;
  if (normM >= 10) {
    normM /= 10;
    normE += 1;
  } else if (normM < 1) {
    normM *= 10;
    normE -= 1;
  }
  if (normE < 0) {
    const scaled = normM * 10 ** normE;
    if (scaled < 1e-12) return BN_ZERO;
    return { m: Number(scaled.toPrecision(12)), e: 0 };
  }
  // Keep clean precision while allowing sub-1 values to stay exact when e === 0
  return { m: Number(normM.toPrecision(12)), e: normE };
}

export function bn(value: number | BigNum): BigNum {
  if (typeof value === "object") {
    return normalize(value.m, value.e);
  }
  if (!Number.isFinite(value) || value <= 0) return BN_ZERO;
  if (value < 1) {
    return { m: value, e: 0 };
  }
  return normalize(value, 0);
}

export function bnFromParts(m: number, e: number): BigNum {
  return normalize(m, e);
}

export function fromString(raw: string): BigNum {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "0") return BN_ZERO;
  const parts = trimmed.toLowerCase().split("e");
  if (parts.length === 1) {
    return bn(Number(parts[0]));
  }
  const m = Number(parts[0]);
  const e = Number(parts[1]);
  if (!Number.isFinite(m) || !Number.isFinite(e) || m <= 0) return BN_ZERO;
  return normalize(m, e);
}

export function toString(value: BigNum): string {
  if (value.m <= 0) return "0";
  if (value.e === 0 && value.m < 1) {
    return String(Number(value.m.toPrecision(8)));
  }
  const mantissa = Number(value.m.toPrecision(8));
  return `${mantissa}e${value.e}`;
}

export function cmp(a: BigNum, b: BigNum): -1 | 0 | 1 {
  const az = a.m <= 0;
  const bz = b.m <= 0;
  if (az && bz) return 0;
  if (az) return -1;
  if (bz) return 1;
  if (a.e !== b.e) return a.e > b.e ? 1 : -1;
  const diff = a.m - b.m;
  if (Math.abs(diff) <= 1e-11 * Math.max(a.m, b.m)) return 0;
  return diff > 0 ? 1 : -1;
}

export function gte(a: BigNum, b: BigNum): boolean {
  return cmp(a, b) >= 0;
}

export function minBn(a: BigNum, b: BigNum): BigNum {
  return cmp(a, b) <= 0 ? a : b;
}

export function add(a: BigNum, b: BigNum): BigNum {
  if (a.m <= 0) return b;
  if (b.m <= 0) return a;
  if (a.e === b.e) return normalize(a.m + b.m, a.e);
  const [big, small] = a.e > b.e ? [a, b] : [b, a];
  const delta = big.e - small.e;
  if (delta > 14) return big;
  return normalize(big.m + small.m * 10 ** -delta, big.e);
}

export function subClamped(a: BigNum, b: BigNum): BigNum {
  if (cmp(a, b) <= 0) return BN_ZERO;
  if (b.m <= 0) return a;
  const delta = a.e - b.e;
  if (delta > 14) return a;
  const diffM = a.m - b.m * 10 ** -delta;
  if (diffM <= 0) return BN_ZERO;
  return normalize(diffM, a.e);
}

export function mul(a: BigNum, factor: number | BigNum): BigNum {
  const b = typeof factor === "number" ? bn(factor) : factor;
  if (a.m <= 0 || b.m <= 0) return BN_ZERO;
  return normalize(a.m * b.m, a.e + b.e);
}

/** Computes base^exp safely for large idle growth curves without Number overflow. */
export function powFactor(base: number, exp: number): BigNum {
  if (exp <= 0) return bn(1);
  if (base <= 0) return BN_ZERO;
  const totalLog10 = exp * Math.log10(base);
  const e = Math.floor(totalLog10);
  const frac = totalLog10 - e;
  return normalize(10 ** frac, e);
}

export function floorWhole(a: BigNum): BigNum {
  if (a.m <= 0) return BN_ZERO;
  if (a.e === 0 && a.m < 1) return BN_ZERO;
  if (a.e >= 14) return a;
  const numeric = Math.floor(a.m * 10 ** a.e + 1e-9);
  return bn(numeric);
}

export function toApproxNumber(a: BigNum): number {
  if (a.m <= 0) return 0;
  if (a.e > 300) return Number.POSITIVE_INFINITY;
  return a.m * 10 ** a.e;
}

function getSuffix(tier: number): string {
  if (tier < BASE_SUFFIXES.length) {
    return BASE_SUFFIXES[tier];
  }
  const offset = tier - BASE_SUFFIXES.length;
  const first = String.fromCharCode(97 + Math.floor(offset / 26));
  const second = String.fromCharCode(97 + (offset % 26));
  return `${first}${second}`;
}

export function formatBigNum(value: BigNum, decimals = 2): string {
  if (value.m <= 0) return "0";
  if (value.e < 3) {
    const num = value.m * 10 ** value.e;
    if (num >= 100) return String(Math.floor(num));
    if (num >= 10) return Number(num.toFixed(1)).toString();
    return Number(num.toFixed(decimals)).toString();
  }
  const tier = Math.floor(value.e / 3);
  const remainder = value.e % 3;
  const scaled = value.m * 10 ** remainder;
  const formatted =
    scaled >= 100 ? scaled.toFixed(0) : scaled >= 10 ? scaled.toFixed(1) : scaled.toFixed(decimals);
  return `${formatted.replace(/\.0+$/, "").replace(/(\.\d*[1-9])0+$/, "$1")}${getSuffix(tier)}`;
}
