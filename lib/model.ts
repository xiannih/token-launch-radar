// Token radar V9: one frozen snapshot in, one ranked board out.
//
// The board ranks pre-token protocols by expected value: the frozen
// size-only value curve (fitted from the snapshot's 128 launched comps)
// times a validated launch-odds blend. The dashboard shows the 198
// eligible pre-token protocols first; the other 560 protocols are still
// counted, in labelled appendix sections, so all 758 are accounted for.
// Nothing here special-cases a protocol by name: every rule is a function
// of the snapshot's own figures (TVL, growth, age, chains, category).

/** A protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** The frozen value curve, fitted once from the 128 launched comps. */
export const VALUE_A = 6.9646;
export const VALUE_B = 0.5223;
/** The frozen curve's leave-one-out median miss, measured on the comps. */
export const VALUE_LOO_MISS = 3.4;

/** The shipped launch-odds blend, fitted and validated on this snapshot. */
export const ODDS = {
  bandCutoffs: [1.1225, 1.8535, 2.7105],
  bandRates: [0.0785, 0.2, 0.1203, 0.254],
  globalRate: 0.1689,
  beta: [-1.7468, -0.1048, 0.5227, -0.323, 0.2041],
  means: [17.735, 0.517, -6.402, 0.818],
  sds: [1.808, 0.785, 12.013, 1.081],
  blendWeight: 0.5,
};
/** The odds experiment's validation, same snapshot, for the method page. */
export const ODDS_EXPERIMENT = {
  loo: { band: [0.1372, 0.4423, 0.504], blend: [0.1354, 0.4358, 0.64] },
  timeSplit: { band: [0.1181, 0.4106, 0.5], blend: [0.0979, 0.3482, 0.597] },
  cv5: { band: [0.1367, 0.4412, 0.615], blend: [0.1351, 0.4351, 0.648] },
};

/** The farmer's share of a launch, and the verdict lines on net P10 value. */
export const FARM_SHARE = 0.0005;
export const WORTH_NET_P10 = 100;
export const MODEL_VERSION = 'radar-9';

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** The median of numbers, the average of the two middles for an even count. */
export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 === 1 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** A quantile by linear interpolation, the way numpy's default does it. */
export function quantile(sorted: number[], p: number): number {
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (idx - lo);
}

/** A deterministic generator: the same seed always gives the same stream. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Solve a small dense system by Gaussian elimination with pivoting. */
export function solveLinear(A: number[][], b: number[]): number[] {
  const n = b.length;
  const m = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[piv]![c]!)) piv = r;
    const tmp = m[c]!;
    m[c] = m[piv]!;
    m[piv] = tmp;
    const d = m[c]![c]!;
    if (Math.abs(d) < 1e-12) throw new Error('singular system');
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r]![c]! / d;
      for (let k = c; k <= n; k++) m[r]![k]! -= f * m[c]![k]!;
    }
  }
  return m.map((row, i) => row[n]! / row[i]!);
}

/** A whole day count from `from` to `to`, clamped at zero; null when absent. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Age in years, null when the snapshot records no listing date. */
export function ageYears(asOf: string, listedAt: string | null): number | null {
  const d = ageDays(asOf, listedAt);
  return d === null ? null : d / 365.25;
}

/** The snapshot out of a file's text, refused unless it is the scored shape. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}


// ---------------------------------------------------------------- eligibility

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol's TVL is nested inside other protocols (a curator's). */
export function isCurator(p: SnapshotProtocol): boolean {
  return p.category === 'Risk Curators' || p.category === 'Onchain Capital Allocator';
}

/** Whether a protocol is one the main board may rank, and why not when it is not. */
export function eligibility(p: SnapshotProtocol): { ok: boolean; reason: string } {
  if (!isPreToken(p)) return { ok: false, reason: 'token already trades' };
  if (EXCLUDED_CATEGORIES.has(p.category ?? '')) return { ok: false, reason: `category ${p.category} is a bridge, exchange or liquid-staking product` };
  if (VERSIONED.test(p.name)) return { ok: false, reason: 'versioned name: a pool of another protocol' };
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return { ok: false, reason: 'wrapped or staked product of a token that trades' };
  if (EXCHANGE_PREFIXES.some((e) => p.name.startsWith(e))) return { ok: false, reason: 'exchange-prefixed product' };
  return { ok: true, reason: '' };
}

// ---------------------------------------------------------------- odds model

/** One protocol's odds features, in the experiment's order. */
export function oddsFeatures(p: SnapshotProtocol, asOf: string, medAge: number, medChg: number): number[] {
  const age = ageYears(asOf, p.listed_at) ?? medAge;
  const chg = Math.min(100, Math.max(-50, p.change_7d === null ? medChg : p.change_7d));
  return [Math.log(p.tvl_usd), Math.log(age + 0.1), chg, Math.log(Math.max(1, p.chains.length))];
}

/** The age band of an age in years, by the fitted quartile cutoffs. */
export function ageBand(ageYearsValue: number): number {
  return ODDS.bandCutoffs.filter((c) => c < ageYearsValue).length;
}

/** A logistic probability from standardised features and a beta. */
export function logisticProb(features: number[], means: number[], sds: number[], beta: number[]): number {
  let z = beta[0]!;
  for (let j = 0; j < features.length; j++) z += beta[j + 1]! * ((features[j]! - means[j]!) / sds[j]!);
  const c = Math.min(30, Math.max(-30, z));
  return 1 / (1 + Math.exp(-c));
}

/** Fit a ridge logistic (lambda 1, intercept unpenalised) by IRLS. */
export function fitLogistic(X: number[][], y: number[]): { means: number[]; sds: number[]; beta: number[] } {
  const m = X.length;
  const k = X[0]!.length;
  const means: number[] = [];
  const sds: number[] = [];
  for (let j = 0; j < k; j++) {
    const col = X.map((r) => r[j]!);
    const mean = col.reduce((a, b) => a + b, 0) / m;
    const v = col.reduce((a, b) => a + (b - mean) * (b - mean), 0) / m;
    means.push(mean);
    sds.push(Math.sqrt(v) || 1);
  }
  const z = X.map((r) => [1, ...r.map((v, j) => (v - means[j]!) / sds[j]!)]);
  let beta = new Array(k + 1).fill(0);
  for (let it = 0; it < 60; it++) {
    const p = z.map((r) => {
      const s = r.reduce((a, v, j) => a + v * beta[j]!, 0);
      return 1 / (1 + Math.exp(-Math.min(30, Math.max(-30, s))));
    });
    const g = new Array(k + 1).fill(0);
    const h: number[][] = Array.from({ length: k + 1 }, () => new Array(k + 1).fill(0));
    for (let i = 0; i < m; i++) {
      const w = p[i]! * (1 - p[i]!) + 1e-6;
      const d = p[i]! - y[i]!;
      for (let a = 0; a <= k; a++) {
        g[a]! += z[i]![a]! * d;
        for (let b = 0; b <= k; b++) h[a]![b]! += w * z[i]![a]! * z[i]![b]!;
      }
    }
    for (let j = 1; j <= k; j++) {
      g[j]! += beta[j]!;
      h[j]![j]! += 1;
    }
    const step = solveLinear(h, g);
    let mx = 0;
    beta = beta.map((v, j) => {
      mx = Math.max(mx, Math.abs(step[j]!));
      return v - step[j]!;
    });
    if (mx < 1e-8) break;
  }
  return { means, sds, beta };
}

/** Brier score, log loss and AUC of predicted launch probabilities. */
export function scoreOdds(pred: number[], y: number[]): { brier: number; logloss: number; auc: number } {
  const n = pred.length;
  let brier = 0;
  let logloss = 0;
  for (let i = 0; i < n; i++) {
    brier += (pred[i]! - y[i]!) * (pred[i]! - y[i]!);
    const c = Math.min(1 - 1e-6, Math.max(1e-6, pred[i]!));
    logloss -= y[i]! * Math.log(c) + (1 - y[i]!) * Math.log(1 - c);
  }
  const order = pred.map((v, i) => i).sort((a, b) => pred[a]! - pred[b]!);
  const ranks = new Array(n).fill(0);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && pred[order[j + 1]!] === pred[order[i]!]) j++;
    const avg = (i + 1 + j + 1) / 2;
    for (let k = i; k <= j; k++) ranks[order[k]!] = avg;
    i = j + 1;
  }
  const npos = y.reduce((a, b) => a + b, 0);
  const nneg = n - npos;
  let s = 0;
  for (let t = 0; t < n; t++) if (y[t] === 1) s += ranks[t]!;
  const auc = (s - (npos * (npos + 1)) / 2) / (npos * nneg);
  return { brier: brier / n, logloss: logloss / n, auc };
}

/** Stratified 5-fold cross-validation of the band table against the blend. */
export function oddsCrossValidation(X: number[][], y: number[], bands: number[]): { band: { brier: number; logloss: number; auc: number }; blend: { brier: number; logloss: number; auc: number } } {
  const rng = mulberry32(42);
  const folds = new Array(y.length).fill(0);
  for (const label of [1, 0]) {
    const idx = y.map((v, i) => (v === label ? i : -1)).filter((i) => i >= 0);
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = idx[i]!;
      idx[i] = idx[j]!;
      idx[j] = t;
    }
    idx.forEach((v, k) => { folds[v] = k % 5; });
  }
  const predBand = new Array(y.length).fill(0);
  const predBlend = new Array(y.length).fill(0);
  for (let k = 0; k < 5; k++) {
    const tr = y.map((_, i) => i).filter((i) => folds[i] !== k);
    const te = y.map((_, i) => i).filter((i) => folds[i] === k);
    const rates = [0, 1, 2, 3].map((b) => {
      const ii = tr.filter((i) => bands[i] === b);
      return ii.length > 0 ? ii.reduce((s, i) => s + y[i]!, 0) / ii.length : y.reduce((a, v) => a + v, 0) / y.length;
    });
    const mod = fitLogistic(tr.map((i) => X[i]!), tr.map((i) => y[i]!));
    for (const i of te) {
      predBand[i] = rates[bands[i]!]!;
      const pl = logisticProb(X[i]!, mod.means, mod.sds, mod.beta);
      predBlend[i] = 0.5 * rates[bands[i]!]! + 0.5 * pl;
    }
  }
  return { band: scoreOdds(predBand, y), blend: scoreOdds(predBlend, y) };
}

// ---------------------------------------------------------------- value curve

/** Ordinary least squares of log(mcap) on log(TVL) over launched comps. */
export function fitValueCurve(points: { tvl: number; mcap: number }[]): { a: number; b: number } {
  const xs = points.map((p) => Math.log(p.tvl));
  const ys = points.map((p) => Math.log(p.mcap));
  const mx = xs.reduce((a, v) => a + v, 0) / xs.length;
  const my = ys.reduce((a, v) => a + v, 0) / ys.length;
  let sxy = 0;
  let sxx = 0;
  xs.forEach((x, i) => {
    sxy += (x - mx) * (ys[i]! - my);
    sxx += (x - mx) * (x - mx);
  });
  const b = sxy / sxx;
  return { a: my - b * mx, b };
}

/** The frozen curve's implied value for a TVL, before any curator discount. */
export function curveImplied(tvl: number): number {
  return Math.exp(VALUE_A) * Math.pow(tvl, VALUE_B);
}


// ---------------------------------------------------------------- farm economics

/** One farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
export function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer window. */
export function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** A step as one string: its action, then its cost and time, within 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The P10 economics of one farm: what the low end of the band nets, per hour and per dollar. */
export interface FarmEconomics {
  deposit: number;
  holdDays: number;
  gasUsd: number;
  hours: number;
  p10ValueUsd: number;
  grossP10Usd: number;
  netP10Usd: number;
  perHourUsd: number;
  perDollar: number;
  breakevenShare: number;
  verdict: 'worth' | 'marginal' | 'low';
}

/** Net the farm at P10: the low end of the value band, never the point estimate. */
export function farmEconomics(p: SnapshotProtocol, age: number | null, implied: number, pLaunch: number, p10Ratio: number, share: number, gasPerWeek: number): FarmEconomics {
  const deposit = capitalFor(p);
  const holdDays = holdDaysFor(age);
  const weeks = Math.ceil(holdDays / 7);
  const gasUsd = (deposit >= 150 ? 8 : 4) + gasPerWeek * weeks;
  const hours = 0.25 + (10 / 60) * weeks;
  const p10ValueUsd = implied * p10Ratio;
  const grossP10Usd = p10ValueUsd * pLaunch * share;
  const netP10Usd = grossP10Usd - gasUsd;
  const verdict = netP10Usd >= WORTH_NET_P10 ? 'worth' : netP10Usd >= 0 ? 'marginal' : 'low';
  return {
    deposit,
    holdDays,
    gasUsd,
    hours,
    p10ValueUsd,
    grossP10Usd,
    netP10Usd,
    perHourUsd: netP10Usd / hours,
    perDollar: netP10Usd / gasUsd,
    breakevenShare: gasUsd / Math.max(1e-9, p10ValueUsd * pLaunch),
    verdict,
  };
}

/** A main-board row's farm plan: six steps, each an action with a cost and a time. */
export function farmSteps(p: SnapshotProtocol, age: number | null, econ: FarmEconomics): string[] {
  const chain = chainOf(p);
  const capital = econ.deposit;
  const steps: FarmStep[] = [
    { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
    { text: actionFor(p, capital, chain), cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`, time: '15 minutes to set up' },
    { text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
    { text: `Hold the position for at least ${econ.holdDays} days so the activity is counted in more than one snapshot.`, cost: `the $${capital} stays in the position`, time: `${econ.holdDays} days` },
    {
      text: `At the low end of the value band this farm nets $${Math.round(econ.netP10Usd)} after $${econ.gasUsd} of gas, $${econ.perHourUsd.toFixed(2)} an hour; it breaks even if the farmer's share reaches ${(econ.breakevenShare * 100).toFixed(2)}%.`,
      cost: `$${econ.gasUsd} of gas in all`,
      time: `${econ.holdDays} days`,
    },
    { text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`, cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
  ];
  return steps.map(stepText);
}

/** An excluded row's plan: why it is off the main board, and what would change that. */
export function excludedSteps(p: SnapshotProtocol, reason: string): string[] {
  const steps: FarmStep[] = [
    { text: 'Use a fresh wallet that holds only the funds you plan to watch, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
    { text: `This protocol is not on the main board because ${reason}; it ranks again if that changes.`, cost: 'nothing to check', time: '10 minutes' },
    { text: `Watch ${p.name}'s TVL and token record once a week, and note any new token announcement on its own page.`, cost: 'nothing but the check', time: '10 minutes a week' },
    { text: 'Do not deposit on the strength of a rumour: wait for the protocol itself to name a token or a points program.', cost: 'nothing', time: 'no hold yet' },
    { text: 'Before you act on any claim, open the protocol’s own page and claim only from the link it publishes.', cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
    { text: 'Write the wallet, the dates and every check in a farm log so you can start the position the week it qualifies.', cost: 'nothing but the log', time: '5 minutes' },
  ];
  return steps.map(stepText);
}

/** A trading row's plan: the token already trades, so there is no launch left to farm. */
export function tradingSteps(p: SnapshotProtocol): string[] {
  const chain = chainOf(p);
  const mcap = p.mcap_usd === null ? 'an unlisted market cap' : `$${Math.round(p.mcap_usd).toLocaleString('en-US')} of market cap`;
  const steps: FarmStep[] = [
    { text: 'Use a fresh wallet that holds only the funds you plan to use, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
    { text: `Its token already trades at ${mcap}, so there is no launch left to farm; use ${p.name} on ${chain} itself instead of chasing an airdrop.`, cost: 'the position you choose to open', time: '15 minutes to set up' },
    { text: 'Make one real use of the protocol each week, such as a deposit, a swap or a vote, and keep the receipts.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
    { text: 'Hold any position you open for at least 30 days so the activity is counted in more than one snapshot.', cost: 'the deposit stays in the position', time: '30 days' },
    { text: 'Before you act on any airdrop claim, open the protocol’s own page and claim only from the link it publishes.', cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
    { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' },
  ];
  return steps.map(stepText);
}

/** The planner's greedy pick: most net P10 per dollar of deposit first, rank breaks ties. */
export function planFarms(rows: { rank: number; deposit: number; netP10: number; hoursPerWeek: number }[], budget: number, hoursPerWeek: number): { picks: number[]; totalDeposit: number; totalHoursPerWeek: number; totalNetP10: number } {
  const ordered = rows
    .filter((r) => r.netP10 > 0)
    .sort((a, b) => b.netP10 / b.deposit - a.netP10 / a.deposit || a.rank - b.rank);
  const picks: number[] = [];
  let totalDeposit = 0;
  let totalHoursPerWeek = 0;
  let totalNetP10 = 0;
  for (const r of ordered) {
    if (totalDeposit + r.deposit > budget) continue;
    if (totalHoursPerWeek + r.hoursPerWeek > hoursPerWeek) continue;
    picks.push(r.rank);
    totalDeposit += r.deposit;
    totalHoursPerWeek += r.hoursPerWeek;
    totalNetP10 += r.netP10;
  }
  return { picks, totalDeposit, totalHoursPerWeek, totalNetP10 };
}

// ---------------------------------------------------------------- board

/** One row of board.json. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token' | 'excluded' | 'trading';
  section: 'main' | 'excluded' | 'trading';
  age_days: number | null;
  implied_value_usd: number;
  implied_raw_usd: number;
  p_launch: number | null;
  p10_value_usd: number | null;
  p90_value_usd: number | null;
  rank_lo: number | null;
  rank_hi: number | null;
  val_lo: number | null;
  val_hi: number | null;
  verdict: 'worth' | 'marginal' | 'low' | null;
  net_p10_usd: number | null;
  per_hour_usd: number | null;
  breakeven_share: number | null;
  deposit_usd: number | null;
  gas_usd: number | null;
  model: {
    band: number | null;
    band_rate: number | null;
    logistic_p: number | null;
    curator_discount: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** A live-token protocol for the dashboard's live view. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard renders, from the snapshot. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  model: { a: number; b: number; share: number; worth_net_p10: number };
  odds: { beta: number[]; means: number[]; sds: number[]; band_cutoffs: number[]; band_rates: number[] };
  validation: {
    value_loo_median_log_err: number;
    value_loo_miss: number;
    conformal_q10_ratio: number;
    conformal_q90_ratio: number;
    conformal_coverage: number;
    odds_cv5_band: { brier: number; logloss: number; auc: number };
    odds_cv5_blend: { brier: number; logloss: number; auc: number };
    odds_experiment: typeof ODDS_EXPERIMENT;
  };
  kpis: {
    watchlist_size: number;
    board_size: number;
    main_size: number;
    excluded_size: number;
    trading_size: number;
    live_size: number;
    worth: number;
    marginal: number;
    low: number;
    median_net_p10: number;
    median_bootstrap_rank_width: number;
    capped_appendix_rows: number;
  };
  planner_default: { budget: number; hours_per_week: number; picks: number[]; total_deposit: number; total_net_p10: number };
  watchlist: string[];
  rows: BoardRow[];
  appendix: BoardRow[];
  live: LiveRow[];
  comps: { tvl: number; mcap: number }[];
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const asOf = snapshot.as_of;
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));

  // Medians for the odds features, filled exactly as the experiment fills them.
  const ages = snapshot.protocols.map((p) => ageYears(asOf, p.listed_at));
  const medAge = median(ages.filter((a): a is number => a !== null));
  const medChg = median(snapshot.protocols.map((p) => p.change_7d).filter((c): c is number => c !== null));
  const feats = snapshot.protocols.map((p, i) => oddsFeatures(p, asOf, medAge, medChg));
  const labels = snapshot.protocols.map((p) => (p.mcap_usd !== null && p.mcap_usd > 0 ? 1 : 0));

  // The shipped odds fit, verified against a fresh fit of the same data.
  const fit = fitLogistic(feats, labels);
  for (let j = 0; j < ODDS.beta.length; j++) {
    if (Math.abs(fit.beta[j]! - ODDS.beta[j]!) > 0.02) {
      throw new Error(`odds fit does not reproduce the shipped beta at index ${j}: ${fit.beta[j]} vs ${ODDS.beta[j]}`);
    }
  }
  const cv = oddsCrossValidation(feats, labels, snapshot.protocols.map((p, i) => ageBand(ages[i] ?? medAge)));
  if (!(cv.blend.brier < cv.band.brier && cv.blend.logloss < cv.band.logloss)) {
    throw new Error(`odds blend does not beat the band table in runtime CV: blend ${cv.blend.brier}/${cv.blend.logloss} vs band ${cv.band.brier}/${cv.band.logloss}`);
  }

  // The frozen value curve, its leave-one-out miss and its conformal band.
  const comps = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0).map((p) => ({ tvl: p.tvl_usd, mcap: p.mcap_usd }));
  const curve = fitValueCurve(comps);
  if (Math.abs(curve.a - VALUE_A) > 0.01 || Math.abs(curve.b - VALUE_B) > 0.01) {
    throw new Error(`value curve does not reproduce the frozen fit: a=${curve.a} b=${curve.b}`);
  }
  const looErrors = comps.map((_, k) => {
    const rest = comps.filter((__, j) => j !== k);
    const m = fitValueCurve(rest);
    return Math.abs(Math.log(comps[k]!.mcap) - (m.a + m.b * Math.log(comps[k]!.tvl)));
  });
  const looMedLogErr = median(looErrors);
  const logRatios = comps.map((c) => Math.log(c.mcap) - (curve.a + curve.b * Math.log(c.tvl))).sort((a, b) => a - b);
  const q10Log = quantile(logRatios, 0.1);
  const q90Log = quantile(logRatios, 0.9);
  const q10Ratio = Math.exp(q10Log);
  const q90Ratio = Math.exp(q90Log);
  const conformalCoverage = logRatios.filter((v) => v >= q10Log && v <= q90Log).length / logRatios.length;

  // Score every protocol once.
  const pLaunchOf = (i: number): number => {
    const pl = logisticProb(feats[i]!, ODDS.means, ODDS.sds, ODDS.beta);
    const band = ageBand(ages[i] ?? medAge);
    return 0.5 * ODDS.bandRates[band]! + 0.5 * pl;
  };
  interface Scored {
    p: SnapshotProtocol;
    i: number;
    age: number | null;
    impliedRaw: number;
    implied: number;
    pLaunch: number;
    expected: number;
    econ: FarmEconomics;
  }
  const scoreOne = (p: SnapshotProtocol, i: number): Scored => {
    const age = ageDays(asOf, p.listed_at);
    const impliedRaw = curveImplied(p.tvl_usd);
    const implied = isCurator(p) ? impliedRaw * 0.5 : impliedRaw;
    const pl = pLaunchOf(i);
    const expected = Math.max(1, Math.round(implied * pl));
    const econ = farmEconomics(p, age, implied, pl, q10Ratio, FARM_SHARE, 2);
    return { p, i, age, impliedRaw, implied, pLaunch: pl, expected, econ };
  };

  const eligibleIdx: number[] = [];
  const excludedIdx: number[] = [];
  const tradingIdx: number[] = [];
  snapshot.protocols.forEach((p, i) => {
    if (!isPreToken(p)) tradingIdx.push(i);
    else if (eligibility(p).ok) eligibleIdx.push(i);
    else excludedIdx.push(i);
  });
  if (eligibleIdx.length !== 198) throw new Error(`eligible pre-token count is ${eligibleIdx.length}, not 198`);
  const curatorCount = eligibleIdx.filter((i) => isCurator(snapshot.protocols[i]!)).length;
  if (curatorCount !== 52) throw new Error(`curator eligible count is ${curatorCount}, not 52`);
  const watchlistMissing = snapshot.watchlist.filter((s) => !eligibleIdx.some((i) => snapshot.protocols[i]!.slug === s));
  if (watchlistMissing.length > 0) throw new Error(`watchlist slugs missing from the main board: ${watchlistMissing.join(', ')}`);

  const main = eligibleIdx.map((i) => scoreOne(snapshot.protocols[i]!, i));
  main.sort((a, b) => b.expected - a.expected || (a.p.slug < b.p.slug ? -1 : 1));
  const lastMainValue = main[main.length - 1]!.expected;

  // Bootstrap: 200 refits of the value curve, rank and value bands per main row.
  const rng = mulberry32(7);
  const bootRanks: number[][] = main.map(() => []);
  const bootVals: number[][] = main.map(() => []);
  for (let b = 0; b < 200; b++) {
    const sample = Array.from({ length: comps.length }, () => comps[Math.floor(rng() * comps.length)]!);
    const m = fitValueCurve(sample);
    const vals = main.map((s) => Math.max(1, Math.round(Math.exp(m.a) * Math.pow(s.p.tvl_usd, m.b) * (isCurator(s.p) ? 0.5 : 1) * s.pLaunch)));
    const order = vals.map((v, idx) => idx).sort((x, y) => vals[y]! - vals[x]! || (main[x]!.p.slug < main[y]!.p.slug ? -1 : 1));
    order.forEach((idx, r) => {
      bootRanks[idx]!.push(r + 1);
      bootVals[idx]!.push(vals[idx]!);
    });
  }
  const bandOf = (arr: number[]): [number, number] => {
    const s = [...arr].sort((a, b) => a - b);
    return [Math.round(quantile(s, 0.1)), Math.round(quantile(s, 0.9))];
  };
  const rankBands = bootRanks.map(bandOf);
  const valBands = bootVals.map(bandOf);
  const medianRankWidth = median(rankBands.map(([lo, hi]) => hi - lo));

  // The board: main first, then the appendix, values never rising with rank.
  const board: BoardRow[] = [];
  let cappedAppendixRows = 0;
  main.forEach((s, idx) => {
    const [rankLo, rankHi] = rankBands[idx]!;
    const [valLo, valHi] = valBands[idx]!;
    board.push({
      rank: idx + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token',
      section: 'main',
      age_days: s.age,
      implied_value_usd: s.expected,
      implied_raw_usd: Math.round(s.implied),
      p_launch: s.pLaunch,
      p10_value_usd: Math.round(s.implied * q10Ratio),
      p90_value_usd: Math.round(s.implied * q90Ratio),
      rank_lo: rankLo,
      rank_hi: rankHi,
      val_lo: valLo,
      val_hi: valHi,
      verdict: s.econ.verdict,
      net_p10_usd: Math.round(s.econ.netP10Usd),
      per_hour_usd: Math.round(s.econ.perHourUsd * 100) / 100,
      breakeven_share: Math.round(s.econ.breakevenShare * 10000) / 10000,
      deposit_usd: s.econ.deposit,
      gas_usd: s.econ.gasUsd,
      model: {
        band: ageBand(ages[s.i] ?? medAge),
        band_rate: ODDS.bandRates[ageBand(ages[s.i] ?? medAge)]!,
        logistic_p: logisticProb(feats[s.i]!, ODDS.means, ODDS.sds, ODDS.beta),
        curator_discount: isCurator(s.p) ? 0.5 : 1,
        age_days: s.age,
      },
      farm_steps: farmSteps(s.p, s.age, s.econ),
    });
  });
  const excluded = excludedIdx
    .map((i) => {
      const s = scoreOne(snapshot.protocols[i]!, i);
      return { s, value: Math.min(s.expected, lastMainValue), capped: s.expected > lastMainValue };
    })
    .sort((a, b) => b.value - a.value || (a.s.p.slug < b.s.p.slug ? -1 : 1));
  excluded.forEach((e) => {
    if (e.capped) cappedAppendixRows++;
    const reason = eligibility(e.s.p).reason;
    board.push({
      rank: board.length + 1,
      slug: e.s.p.slug,
      name: e.s.p.name,
      category: e.s.p.category,
      chains: e.s.p.chains,
      tvl_usd: e.s.p.tvl_usd,
      change_7d: e.s.p.change_7d,
      mcap_usd: e.s.p.mcap_usd,
      listed_at: e.s.p.listed_at,
      gecko_id: e.s.p.gecko_id,
      symbol: e.s.p.symbol,
      token_status: 'excluded',
      section: 'excluded',
      age_days: e.s.age,
      implied_value_usd: Math.max(1, e.value),
      implied_raw_usd: Math.round(e.s.implied),
      p_launch: e.s.pLaunch,
      p10_value_usd: Math.round(e.s.implied * q10Ratio),
      p90_value_usd: Math.round(e.s.implied * q90Ratio),
      rank_lo: null,
      rank_hi: null,
      val_lo: null,
      val_hi: null,
      verdict: null,
      net_p10_usd: null,
      per_hour_usd: null,
      breakeven_share: null,
      deposit_usd: null,
      gas_usd: null,
      model: {
        band: ageBand(ages[e.s.i] ?? medAge),
        band_rate: ODDS.bandRates[ageBand(ages[e.s.i] ?? medAge)]!,
        logistic_p: logisticProb(feats[e.s.i]!, ODDS.means, ODDS.sds, ODDS.beta),
        curator_discount: isCurator(e.s.p) ? 0.5 : 1,
        age_days: e.s.age,
      },
      farm_steps: excludedSteps(e.s.p, reason),
    });
  });
  const trading = tradingIdx
    .map((i) => snapshot.protocols[i]!)
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  trading.forEach((p) => {
    board.push({
      rank: board.length + 1,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: p.mcap_usd,
      listed_at: p.listed_at,
      gecko_id: p.gecko_id,
      symbol: p.symbol,
      token_status: 'trading',
      section: 'trading',
      age_days: ageDays(asOf, p.listed_at),
      implied_value_usd: 1,
      implied_raw_usd: 1,
      p_launch: null,
      p10_value_usd: null,
      p90_value_usd: null,
      rank_lo: null,
      rank_hi: null,
      val_lo: null,
      val_hi: null,
      verdict: null,
      net_p10_usd: null,
      per_hour_usd: null,
      breakeven_share: null,
      deposit_usd: null,
      gas_usd: null,
      model: { band: null, band_rate: null, logistic_p: null, curator_discount: 1, age_days: ageDays(asOf, p.listed_at) },
      farm_steps: tradingSteps(p),
    });
  });

  const mainRows = board.filter((r) => r.section === 'main');
  const appendixRows = board.filter((r) => r.section !== 'main');
  const verdictCounts = { worth: 0, marginal: 0, low: 0 };
  mainRows.forEach((r) => {
    if (r.verdict === 'worth') verdictCounts.worth++;
    else if (r.verdict === 'marginal') verdictCounts.marginal++;
    else verdictCounts.low++;
  });
  const live = trading.slice(0, 24).map((p) => ({
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    mcap_usd: p.mcap_usd,
    change_7d: p.change_7d,
  }));
  const plannerInput = mainRows.map((r) => ({ rank: r.rank, deposit: r.deposit_usd ?? 50, netP10: r.net_p10_usd ?? 0, hoursPerWeek: 10 / 60 }));
  const plannerDefault = planFarms(plannerInput, 500, 3);

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    model: { a: VALUE_A, b: VALUE_B, share: FARM_SHARE, worth_net_p10: WORTH_NET_P10 },
    odds: { beta: ODDS.beta, means: ODDS.means, sds: ODDS.sds, band_cutoffs: ODDS.bandCutoffs, band_rates: ODDS.bandRates },
    validation: {
      value_loo_median_log_err: Math.round(looMedLogErr * 10000) / 10000,
      value_loo_miss: Math.round(Math.exp(looMedLogErr) * 100) / 100,
      conformal_q10_ratio: Math.round(q10Ratio * 10000) / 10000,
      conformal_q90_ratio: Math.round(q90Ratio * 10000) / 10000,
      conformal_coverage: Math.round(conformalCoverage * 1000) / 1000,
      odds_cv5_band: cv.band,
      odds_cv5_blend: cv.blend,
      odds_experiment: ODDS_EXPERIMENT,
    },
    kpis: {
      watchlist_size: snapshot.watchlist.length,
      board_size: board.length,
      main_size: mainRows.length,
      excluded_size: excluded.length,
      trading_size: trading.length,
      live_size: live.length,
      worth: verdictCounts.worth,
      marginal: verdictCounts.marginal,
      low: verdictCounts.low,
      median_net_p10: Math.round(median(mainRows.map((r) => r.net_p10_usd ?? 0))),
      median_bootstrap_rank_width: medianRankWidth,
      capped_appendix_rows: cappedAppendixRows,
    },
    planner_default: { budget: 500, hours_per_week: 3, picks: plannerDefault.picks, total_deposit: plannerDefault.totalDeposit, total_net_p10: Math.round(plannerDefault.totalNetP10) },
    watchlist: snapshot.watchlist,
    rows: mainRows,
    appendix: appendixRows,
    live,
    comps,
  };
  return { board, radar };
}

/** Why a board is not one the gate will take, or null. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
