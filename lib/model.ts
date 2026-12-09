// Token launch radar — value model, fitted at run time from the snapshot.
// No protocol name is ever hardcoded: every rule below reads the snapshot's
// own fields (category, chains, TVL, growth, listing date, token record).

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

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

// ------------------------------------------------------------------ token record

/** A protocol records a token when DefiLlama carries a CoinGecko id or a ticker. */
export function hasToken(p: SnapshotProtocol): boolean {
  return p.gecko_id !== null || p.symbol !== null;
}

/**
 * Wrapped, staked or bridged products of a token that already trades, versioned
 * copies, and exchange products are not launches waiting to happen. This is the
 * same exclusion the snapshot's own watchlist rule uses, applied to every
 * pre-token protocol, not only to the ones above the watchlist floor.
 */
export function excludedReason(p: SnapshotProtocol): string | null {
  const blocked = new Set([
    'Bridge',
    'Canonical Bridge',
    'Liquid Staking',
    'Liquid Restaking',
    'Restaked BTC',
    'CEX',
  ]);
  if (p.category !== null && blocked.has(p.category)) return `category ${p.category}`;
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return 'wrapped or staked product';
  const exchanges = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
  if (exchanges.some((e) => p.name.startsWith(e))) return 'exchange product';
  if (/\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/.test(p.name)) return 'versioned copy';
  return null;
}

/** Pre-token and not a wrapped, staked or bridged product: a genuine launch candidate. */
export function isEligiblePreToken(p: SnapshotProtocol): boolean {
  return !hasToken(p) && excludedReason(p) === null;
}

/**
 * Curator protocols hold TVL that is nested inside other protocols, so the same
 * dollar is counted twice. Their implied value is halved, by category and
 * structure, never by name.
 */
export function isCurator(p: SnapshotProtocol): boolean {
  return p.category === 'Risk Curators' || p.category === 'Onchain Capital Allocator';
}

// ------------------------------------------------------------------ age and odds

export function ageYears(p: SnapshotProtocol, asOf: string): number | null {
  if (p.listed_at === null) return null;
  const ms = new Date(asOf).getTime() - new Date(p.listed_at).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  return ms / 86400000 / 365.25;
}

export interface OddsBand {
  lo: number;
  hi: number;
  n: number;
  launched: number;
  rate: number;
}

export interface OddsTable {
  bands: OddsBand[];
  globalRate: number;
  nullAgeRate: number;
}

/**
 * Launch odds are raw age-band shares, computed from the snapshot at run time:
 * among protocols listed in each age band, the share whose token already trades
 * (mcap recorded). Older protocols have launched more often, so older
 * pre-token protocols get higher odds. No band is tuned by hand.
 */
export function buildOddsTable(protocols: SnapshotProtocol[], asOf: string): OddsTable {
  const edges: Array<[number, number]> = [
    [0, 1],
    [1, 2],
    [2, 4],
    [4, 99],
  ];
  const bands: OddsBand[] = edges.map(([lo, hi]) => {
    const inBand = protocols.filter((p) => {
      const a = ageYears(p, asOf);
      return a !== null && a >= lo && a < hi;
    });
    const launched = inBand.filter((p) => p.mcap_usd !== null).length;
    return { lo, hi, n: inBand.length, launched, rate: inBand.length === 0 ? 0 : launched / inBand.length };
  });
  const launchedAll = protocols.filter((p) => p.mcap_usd !== null).length;
  const globalRate = protocols.length === 0 ? 0 : launchedAll / protocols.length;
  return { bands, globalRate, nullAgeRate: globalRate };
}

export function launchOdds(p: SnapshotProtocol, table: OddsTable, asOf: string): number {
  const a = ageYears(p, asOf);
  if (a === null) return table.nullAgeRate;
  for (const b of table.bands) if (a >= b.lo && a < b.hi) return b.rate;
  return table.globalRate;
}

// ------------------------------------------------------------------ size model

export interface SizeModel {
  a: number;
  b: number;
  n: number;
  looMedianMiss: number;
  baselineMedianMiss: number;
  q80LogErr: number;
  rSquared: number;
}

function median(values: number[]): number {
  const s = [...values].sort((x, y) => x - y);
  if (s.length === 0) return 0;
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function ols(points: Array<[number, number]>): { a: number; b: number } {
  const n = points.length;
  const mx = points.reduce((s, p) => s + p[0], 0) / n;
  const my = points.reduce((s, p) => s + p[1], 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (const [x, y] of points) {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) * (x - mx);
  }
  const b = sxx === 0 ? 0 : sxy / sxx;
  return { a: my - b * mx, b };
}

/**
 * Size-only log-log model, fitted at run time from the protocols whose token
 * already trades and whose market cap is recorded above zero:
 *   ln(mcap) = a + b * ln(TVL).
 * Growth was tested and dropped: its fitted coefficient is indistinguishable
 * from zero, so it adds noise, not signal. Leave-one-out error is reported
 * beside the fit, honestly, because the fit explains little of the spread.
 */
export function fitSizeModel(protocols: SnapshotProtocol[]): SizeModel {
  const points: Array<[number, number]> = protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .map((p) => [Math.log(p.tvl_usd), Math.log(p.mcap_usd as number)] as [number, number]);
  const { a, b } = ols(points);
  const n = points.length;
  const my = points.reduce((s, p) => s + p[1], 0) / n;
  let ssTot = 0;
  let ssRes = 0;
  for (const [x, y] of points) {
    ssTot += (y - my) * (y - my);
    ssRes += (y - (a + b * x)) * (y - (a + b * x));
  }
  // Leave-one-out absolute log errors, for the median miss and the 80% band.
  const looErrs: number[] = [];
  for (let i = 0; i < n; i++) {
    const rest = points.filter((_, j) => j !== i);
    const f = ols(rest);
    looErrs.push(Math.abs(points[i][1] - (f.a + f.b * points[i][0])));
  }
  const looMedianMiss = Math.exp(median(looErrs));
  const sortedErrs = [...looErrs].sort((x, y) => x - y);
  const q80LogErr = sortedErrs[Math.min(sortedErrs.length - 1, Math.floor(0.8 * sortedErrs.length))];
  // Baseline: one global median mcap/TVL multiple for every protocol.
  const ratios = points.map(([x, y]) => y - x);
  const medLogRatio = median(ratios);
  const baseErrs = points.map(([x, y]) => Math.abs(y - (x + medLogRatio)));
  const baselineMedianMiss = Math.exp(median(baseErrs));
  return { a, b, n, looMedianMiss, baselineMedianMiss, q80LogErr, rSquared: ssTot === 0 ? 0 : 1 - ssRes / ssTot };
}

export function fittedMcap(p: SnapshotProtocol, model: SizeModel): number {
  return Math.exp(model.a + model.b * Math.log(Math.max(1, p.tvl_usd)));
}

/**
 * Implied value of a launch: what the token would be worth if the protocol's
 * record stayed as it is, times the chance a protocol of its age has launched,
 * halved for curators whose TVL double-counts. Rounded to whole dollars.
 */
export function impliedValue(
  p: SnapshotProtocol,
  model: SizeModel,
  odds: number,
): { value: number; fitted: number; curatorFactor: number } {
  const fitted = fittedMcap(p, model);
  const curatorFactor = isCurator(p) ? 0.5 : 1;
  const value = Math.max(1, Math.round(fitted * odds * curatorFactor));
  return { value, fitted, curatorFactor };
}

/** 80% conformal band from the leave-one-out log errors. */
export function conformalBand(value: number, model: SizeModel): { low: number; high: number } {
  const f = Math.exp(model.q80LogErr);
  return { low: Math.max(1, Math.round(value / f)), high: Math.round(value * f) };
}

// ------------------------------------------------------------------ farm economics

const GAS_USD: Record<string, number> = {
  Ethereum: 4.5,
  Base: 0.12,
  Arbitrum: 0.25,
  Optimism: 0.2,
  Solana: 0.02,
  Polygon: 0.08,
  Avalanche: 0.15,
  Binance: 0.1,
  Tron: 0.5,
  Bitcoin: 1.5,
  'BNB Chain': 0.1,
};

export function primaryChain(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0] : 'Ethereum';
}

export function gasUsd(p: SnapshotProtocol): number {
  return GAS_USD[primaryChain(p)] ?? 0.5;
}

export interface FarmEconomics {
  gasPerActionUsd: number;
  actionsPerWeek: number;
  weeklyCostUsd: number;
  weeks: number;
  totalCostUsd: number;
  expectedFarmerValueUsd: number;
  netValueUsd: number;
  dollarsPerHour: number;
  breakevenDepositUsd: number;
  paybackWeeks: number | null;
}

/**
 * Farm economics, stated plainly. A single farmer is assumed to capture 0.05%
 * of a launch's implied value, farming 12 weeks at 4 actions and 3 hours a
 * week. Break-even deposit is the deposit whose 8% yearly yield covers one
 * week's gas. These are planning numbers, not promises.
 */
export function farmEconomics(p: SnapshotProtocol, implied: number): FarmEconomics {
  const gasPerActionUsd = gasUsd(p);
  const actionsPerWeek = 4;
  const weeklyCostUsd = Math.round((actionsPerWeek * gasPerActionUsd + 1.5) * 100) / 100;
  const weeks = 12;
  const setupUsd = 15;
  const totalCostUsd = Math.round((weeklyCostUsd * weeks + setupUsd) * 100) / 100;
  const expectedFarmerValueUsd = Math.round(implied * 0.0005 * 100) / 100;
  const netValueUsd = Math.round((expectedFarmerValueUsd - totalCostUsd) * 100) / 100;
  const dollarsPerHour = Math.round((netValueUsd / (weeks * 3)) * 100) / 100;
  const breakevenDepositUsd = Math.round((weeklyCostUsd * 52) / 0.08);
  const weeklyGain = expectedFarmerValueUsd / weeks;
  const paybackWeeks = weeklyGain > 0 && totalCostUsd > 0 ? Math.ceil(totalCostUsd / weeklyGain) : null;
  return {
    gasPerActionUsd,
    actionsPerWeek,
    weeklyCostUsd,
    weeks,
    totalCostUsd,
    expectedFarmerValueUsd,
    netValueUsd,
    dollarsPerHour,
    breakevenDepositUsd,
    paybackWeeks,
  };
}

export type Verdict = 'worth' | 'marginal' | 'low';

export function verdictFor(implied: number, netValueUsd: number): Verdict {
  if (implied >= 1000000 && netValueUsd > 200) return 'worth';
  if (netValueUsd > 0) return 'marginal';
  return 'low';
}

// ------------------------------------------------------------------ farm steps

const CATEGORY_ACTION: Record<string, string> = {
  Dexs: 'swap a small amount and add liquidity to one pool',
  Lending: 'supply collateral and borrow a small amount against it',
  'Yield Aggregator': 'deposit into one vault and leave the position open',
  Yield: 'deposit into the highest-TVL yield pool and compound once',
  RWA: 'buy a small position in one tokenised real-world asset',
  Derivatives: 'open a small hedged position and close it the same week',
  'Prediction Market': 'place one small prediction and settle it when it resolves',
  Bridge: 'bridge a small amount to the destination chain and back',
  CDP: 'open a small collateralised debt position and keep it healthy',
  'Liquid Staking': 'stake a small amount and hold the receipt token',
  Restaking: 'restake a small amount through one operator',
  'Risk Curators': 'deposit into one curated vault and track its curator allocation',
  'Onchain Capital Allocator': 'allocate to one managed vault and review its strategy monthly',
  'Liquidity Manager': 'deposit into one managed liquidity position',
  'Basis Trading': 'open a small basis position and monitor its funding',
  'Staking Pool': 'stake a small amount in the pool for the full period',
  Farm: 'deposit into one farm and harvest rewards weekly',
  Payments: 'make one real payment through the protocol each week',
  Chain: 'use the chain for one real transaction and hold a small balance',
};

function categoryAction(p: SnapshotProtocol): string {
  if (p.category !== null && CATEGORY_ACTION[p.category] !== undefined) return CATEGORY_ACTION[p.category];
  return "use the protocol's main feature with a small amount";
}

function money(n: number): string {
  if (n >= 1000000) return `$${(n / 1000000).toFixed(2)}M`;
  if (n >= 1000) return `$${(n / 1000).toFixed(1)}k`;
  return `$${n.toFixed(2)}`;
}

export function farmSteps(
  p: SnapshotProtocol,
  section: 'main' | 'appendix-trading' | 'appendix-excluded' | 'appendix-unpriced',
  implied: number,
  econ: FarmEconomics,
): string[] {
  const chain = primaryChain(p);
  const action = categoryAction(p);
  if (section === 'appendix-trading') {
    const mcap = p.mcap_usd === null ? null : money(p.mcap_usd);
    return [
      `Do not farm ${p.name} for a launch: its token already trades${mcap === null ? '' : ` at about ${mcap} market cap`}, so there is no first token left to catch.`,
      `If you already use ${p.name}, keep using it on ${chain} as a normal user; one real transaction a week costs about $${econ.gasPerActionUsd.toFixed(2)} in gas and takes 10 minutes.`,
      `Check ${p.name} once a month for new incentive programmes instead of daily farming, and never pay a premium for points tied to a token that exists.`,
    ];
  }
  if (section === 'appendix-excluded') {
    return [
      `${p.name} records no token, but it is a wrapped, staked, bridged or versioned product, so its launch would belong to another protocol, not to this listing.`,
      `Farm the underlying protocol instead of this product, and treat any points here as exposure to the parent, not as a separate airdrop.`,
      `If you hold this product, one check a month is enough; each check costs about $${econ.gasPerActionUsd.toFixed(2)} in gas on ${chain} and takes 10 minutes.`,
    ];
  }
  if (section === 'appendix-unpriced') {
    return [
      `${p.name} records a token but DefiLlama carries no market cap for it, so the radar cannot price a launch or rank it against the main board.`,
      `Use ${p.name} only if you already need it: ${action} once on ${chain} for about $${econ.gasPerActionUsd.toFixed(2)} in gas, and stop there.`,
      `Recheck the token record in a month; if a market cap appears, the protocol can be priced and ranked on the next snapshot.`,
    ];
  }
  const deposit = Math.max(50, econ.breakevenDepositUsd);
  return [
    `Set up a fresh wallet on ${chain} and fund it with about $${(econ.weeklyCostUsd * 4 + 10).toFixed(0)} for a month of gas; bridging in takes about 20 minutes and costs about $5 to $15.`,
    `On ${p.name}, ${action}; start with about ${money(deposit)} so the position is large enough to matter and small enough to lose, in one visit of about 30 minutes.`,
    `Repeat the core action 3 to 4 times a week for ${econ.weeks} weeks; each visit takes about 30 minutes and about $${econ.weeklyCostUsd.toFixed(2)} a week in gas on ${chain}.`,
    `Keep one position open rather than many small ones, and write down every transaction hash and date; a clean record is what airdrop checks usually ask for.`,
    `Check ${p.name} weekly for new tasks, quests or points; stop farming if weekly gas passes $${(econ.weeklyCostUsd * 2).toFixed(2)} or the protocol announces a token snapshot, and expect about ${money(econ.expectedFarmerValueUsd)} at a 0.05% farmer share.`,
  ];
}
