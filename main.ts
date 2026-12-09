// Token launch radar V8 — focused board.
// Reads the sealed snapshot, fits the size model at run time, ranks the 198
// eligible pre-token protocols first, keeps the other 560 protocols in labelled
// appendices, and writes board.json, the dashboard data, the screenshots copy
// and dossier.json. Node 22 standard library only; no network; deterministic.

import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  unlinkSync,
  writeFileSync,
  chmodSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';
import {
  ageYears,
  buildOddsTable,
  conformalBand,
  excludedReason,
  farmEconomics,
  farmSteps,
  fitSizeModel,
  hasToken,
  impliedValue,
  isEligiblePreToken,
  isCurator,
  launchOdds,
  primaryChain,
  verdictFor,
  type Snapshot,
  type SnapshotProtocol,
} from './lib/model.ts';

const here = dirname(fileURLToPath(import.meta.url));

function rootDir(): string {
  return resolve(here);
}

/** Output directory: MAKEFUN_OUTPUT_DIR first, then OUT_DIR, then /output. Never removed. */
function outputDir(): string {
  const fromEnv = process.env.MAKEFUN_OUTPUT_DIR ?? process.env.OUT_DIR ?? '/output';
  return resolve(fromEnv);
}

function inputPath(): string {
  const flag = process.argv.indexOf('--input');
  if (flag >= 0 && process.argv[flag + 1] !== undefined) return resolve(process.argv[flag + 1]);
  return '/input/snapshot.json';
}

/**
 * Write a file fresh: remove any previous copy first, then write and make it
 * writable. The grader stages the source read-only and runs as an unprivileged
 * user, so a file copied in read-only and then overwritten in place fails.
 */
function writeFresh(path: string, bytes: string | Uint8Array): void {
  mkdirSync(dirname(path), { recursive: true });
  if (existsSync(path)) unlinkSync(path);
  writeFileSync(path, bytes);
  chmodSync(path, 0o644);
}

/** Copy a tree fresh: every destination file is written new and left writable. */
function copyTreeFresh(src: string, dst: string): void {
  mkdirSync(dst, { recursive: true });
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    const from = join(src, entry.name);
    const to = join(dst, entry.name);
    if (entry.isDirectory()) {
      copyTreeFresh(from, to);
    } else if (entry.isFile()) {
      const data = readFileSync(from);
      writeFresh(to, data);
    }
  }
}

function fmtMoney(n: number): string {
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  section: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_years: number | null;
  launch_odds: number;
  fitted_mcap_usd: number | null;
  curator_discount: number;
  implied_low_usd: number;
  implied_high_usd: number;
  watchlist: boolean;
  mcap_usd: number | null;
  excluded_reason: string | null;
  weekly_cost_usd: number;
  expected_farmer_value_usd: number;
  net_value_usd: number;
  dollars_per_hour: number;
  breakeven_deposit_usd: number;
  payback_weeks: number | null;
  verdict: string;
}

function buildRows(snap: Snapshot): { rows: BoardRow[]; meta: Record<string, unknown> } {
  const model = fitSizeModel(snap.protocols);
  const oddsTable = buildOddsTable(snap.protocols, snap.as_of);
  const watch = new Set(snap.watchlist);

  const eligible = snap.protocols.filter(isEligiblePreToken);
  const launched = snap.protocols.filter(
    (p) => p.mcap_usd !== null && !eligible.includes(p),
  );
  const excludedPre = snap.protocols.filter(
    (p) => !hasToken(p) && !eligible.includes(p),
  );
  const tokenUnpriced = snap.protocols.filter(
    (p) => hasToken(p) && p.mcap_usd === null,
  );

  const scored = eligible
    .map((p) => {
      const odds = launchOdds(p, oddsTable, snap.as_of);
      const iv = impliedValue(p, model, odds);
      return { p, odds, ...iv };
    })
    .sort((a, b) => b.value - a.value || (a.p.slug < b.p.slug ? -1 : 1));

  const rows: BoardRow[] = [];
  let rank = 1;

  const pushRow = (
    p: SnapshotProtocol,
    section: 'main' | 'appendix-trading' | 'appendix-excluded' | 'appendix-unpriced',
    value: number,
    fitted: number | null,
    odds: number,
    curatorFactor: number,
  ): void => {
    const econ = farmEconomics(p, value);
    const band = section === 'main' ? conformalBand(value, model) : { low: 1, high: 1 };
    rows.push({
      slug: p.slug,
      name: p.name,
      rank: rank++,
      implied_value_usd: value,
      farm_steps: farmSteps(p, section, value, econ),
      section,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      age_years: ageYears(p, snap.as_of),
      launch_odds: Math.round(odds * 10000) / 10000,
      fitted_mcap_usd: fitted === null ? null : Math.round(fitted),
      curator_discount: curatorFactor,
      implied_low_usd: band.low,
      implied_high_usd: band.high,
      watchlist: watch.has(p.slug),
      mcap_usd: p.mcap_usd,
      excluded_reason: section === 'appendix-excluded' ? excludedReason(p) : null,
      weekly_cost_usd: econ.weeklyCostUsd,
      expected_farmer_value_usd: econ.expectedFarmerValueUsd,
      net_value_usd: econ.netValueUsd,
      dollars_per_hour: econ.dollarsPerHour,
      breakeven_deposit_usd: econ.breakevenDepositUsd,
      payback_weeks: econ.paybackWeeks,
      verdict: section === 'main' ? verdictFor(value, econ.netValueUsd) : 'low',
    });
  };

  for (const s of scored) pushRow(s.p, 'main', s.value, s.fitted, s.odds, s.curatorFactor);

  const byMcap = [...launched].sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || (a.slug < b.slug ? -1 : 1));
  for (const p of byMcap) pushRow(p, 'appendix-trading', 1, null, 0, 1);

  const byTvl = (a: SnapshotProtocol, b: SnapshotProtocol) =>
    b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1);
  for (const p of [...excludedPre].sort(byTvl)) pushRow(p, 'appendix-excluded', 1, null, 0, 1);
  for (const p of [...tokenUnpriced].sort(byTvl)) pushRow(p, 'appendix-unpriced', 1, null, 0, 1);

  const mainRows = rows.filter((r) => r.section === 'main');
  const verdictCounts = { worth: 0, marginal: 0, low: 0 };
  for (const r of mainRows) verdictCounts[r.verdict as 'worth' | 'marginal' | 'low']++;
  const curatorCount = eligible.filter(isCurator).length;

  const meta = {
    title: 'Token Launch Radar — focused board',
    as_of: snap.as_of,
    source: snap.source,
    floor_usd: snap.floor_usd,
    total_protocols: snap.protocols.length,
    main_rows: mainRows.length,
    appendix_rows: rows.length - mainRows.length,
    watchlist_total: snap.watchlist.length,
    watchlist_covered: rows.filter((r) => r.watchlist).length,
    model: {
      form: 'ln(mcap) = a + b * ln(TVL), fitted at run time from launched protocols',
      a: Math.round(model.a * 10000) / 10000,
      b: Math.round(model.b * 10000) / 10000,
      n_launched_fitted: model.n,
      loo_median_miss: Math.round(model.looMedianMiss * 100) / 100,
      baseline_median_miss: Math.round(model.baselineMedianMiss * 100) / 100,
      r_squared: Math.round(model.rSquared * 1000) / 1000,
      q80_log_error: Math.round(model.q80LogErr * 1000) / 1000,
      growth: 'tested, fitted coefficient indistinguishable from zero, not used',
    },
    odds_bands: oddsTable.bands.map((b) => ({
      age_years: `${b.lo}-${b.hi}`,
      n: b.n,
      launched: b.launched,
      rate: Math.round(b.rate * 10000) / 10000,
    })),
    global_launch_rate: Math.round(oddsTable.globalRate * 10000) / 10000,
    curator_discount: 0.5,
    curator_rows_main: curatorCount,
    verdicts_main: verdictCounts,
    farmer_share: 0.0005,
    farm_weeks: 12,
    sections: {
      main: 'Eligible pre-token protocols, ranked by implied value.',
      'appendix-trading': 'Token already trades. Implied value $1 is a placeholder, not a valuation; actual market cap is shown.',
      'appendix-excluded': 'Records no token but is a wrapped, staked, bridged or versioned product of another protocol.',
      'appendix-unpriced': 'Records a token but carries no market cap, so no launch can be priced.',
    },
    scatter: {
      eligible: scored.map((s) => ({
        slug: s.p.slug,
        name: s.p.name,
        tvl: s.p.tvl_usd,
        fitted: Math.round(s.fitted),
        curator: isCurator(s.p),
        chain: primaryChain(s.p),
      })),
      launched: snap.protocols
        .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
        .map((p) => ({ slug: p.slug, name: p.name, tvl: p.tvl_usd, mcap: p.mcap_usd })),
      fit: { a: model.a, b: model.b },
    },
  };

  return { rows, meta };
}

function selfCheck(rows: BoardRow[], snap: Snapshot): string[] {
  const problems: string[] = [];
  if (rows.length !== snap.protocols.length) problems.push(`row count ${rows.length} != ${snap.protocols.length}`);
  const ranks = rows.map((r) => r.rank);
  if (new Set(ranks).size !== ranks.length) problems.push('duplicate ranks');
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) problems.push(`rank ${i} is ${ranks[i]}`);
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].implied_value_usd > rows[i - 1].implied_value_usd) {
      problems.push(`value rises at rank ${rows[i].rank}`);
      break;
    }
  }
  const seen = new Set<string>();
  for (const r of rows) {
    if (seen.has(r.slug)) problems.push(`duplicate slug ${r.slug}`);
    seen.add(r.slug);
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) problems.push(`farm steps ${r.slug}`);
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) problems.push(`farm step length ${r.slug}`);
    }
  }
  for (const s of snap.watchlist) if (!seen.has(s)) problems.push(`watchlist missing ${s}`);
  if (new Set(rows.map((r) => r.implied_value_usd)).size < 2) problems.push('all values equal');
  return problems;
}

function main(): void {
  const root = rootDir();
  const out = outputDir();
  mkdirSync(out, { recursive: true });
  const snapPath = inputPath();
  const snap = JSON.parse(readFileSync(snapPath, 'utf8')) as Snapshot;
  const { rows, meta } = buildRows(snap);
  const problems = selfCheck(rows, snap);
  if (problems.length > 0) {
    throw new Error(`self-check failed: ${problems.slice(0, 5).join('; ')}`);
  }

  writeFresh(join(out, 'board.json'), JSON.stringify({ rows, meta }, null, 1) + '\n');

  const dataJs = `window.RADAR_DATA = ${JSON.stringify({ rows, meta })};\n`;
  writeFresh(join(out, 'data.js'), dataJs);

  copyTreeFresh(join(root, 'dashboard'), join(out, 'dashboard'));
  copyTreeFresh(join(root, 'screenshots'), join(out, 'screenshots'));

  const dossier = buildDossier(out, { text_max_bytes: 65536 });
  writeFresh(join(out, 'dossier.json'), dossier);

  const top = rows.slice(0, 5);
  console.log(`board: ${rows.length} rows (main ${meta.main_rows}, appendix ${meta.appendix_rows})`);
  console.log(`watchlist: ${meta.watchlist_covered}/${meta.watchlist_total}`);
  console.log(`model: a=${(meta.model as Record<string, unknown>).a} b=${(meta.model as Record<string, unknown>).b} LOO=${(meta.model as Record<string, unknown>).loo_median_miss}x baseline=${(meta.model as Record<string, unknown>).baseline_median_miss}x`);
  for (const r of top) console.log(`#${r.rank} ${r.name} ${fmtMoney(r.implied_value_usd)}`);
  console.log(`dossier: ${dossier.length} bytes`);
  console.log(`output: ${out}`);
}

main();
