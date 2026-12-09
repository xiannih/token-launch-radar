// Token Radar V9 (Node 22, standard library only).
//
// Reads the sealed snapshot from /input/snapshot.json (or --input <file|dir>),
// scores every pre-token protocol with the frozen value curve times the
// validated launch-odds blend, writes the ranked board to
// /output/board.json, writes the dashboard's data beside it as data.js,
// copies this repository's dashboard/ and screenshots/ to /output, and
// writes /output/dossier.json with the vendored make.fun library.
//
// Output directory: --output, else MAKEFUN_OUTPUT_DIR, else OUT_DIR, else
// /output. The program creates the output directory when it is missing and
// never removes it. Every file it writes is written fresh (unlinked first,
// then written and made writable), because the grader stages the source
// read-only and runs the program again into the same directory: a file
// copied in read-only and then overwritten in place would fail.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps: the text cap shapes the bytes, the rest refuse. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

/** Write a file fresh: unlink first so a read-only copy never blocks the write. */
function writeFresh(path: string, contents: string | Uint8Array): void {
  if (existsSync(path)) unlinkSync(path);
  writeFileSync(path, contents);
  chmodSync(path, 0o644);
}

/** Copy one file fresh into the output directory, then make it writable. */
function copyFresh(from: string, to: string): void {
  if (existsSync(to)) unlinkSync(to);
  copyFileSync(from, to);
  chmodSync(to, 0o644);
}

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFresh(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? process.env.OUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFresh(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFresh(join(out, 'data.js'), dataScript(radar));

copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFresh(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

const top = board.slice(0, 5).map((r) => `${r.rank}. ${r.name} $${r.implied_value_usd.toLocaleString('en-US')}`).join(', ');
process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${radar.kpis.main_size} main, ${radar.kpis.excluded_size} excluded, ${radar.kpis.trading_size} trading)\n` +
    `token radar: top 5 by expected value: ${top}\n` +
    `token radar: farm verdicts on the main board: ${radar.kpis.worth} worth, ${radar.kpis.marginal} marginal, ${radar.kpis.low} low; median net P10 $${radar.kpis.median_net_p10}\n` +
    `token radar: odds runtime CV5 blend Brier ${radar.validation.odds_cv5_blend.brier.toFixed(4)} logloss ${radar.validation.odds_cv5_blend.logloss.toFixed(4)} AUC ${radar.validation.odds_cv5_blend.auc.toFixed(3)} vs band ${radar.validation.odds_cv5_band.brier.toFixed(4)} / ${radar.validation.odds_cv5_band.logloss.toFixed(4)} / ${radar.validation.odds_cv5_band.auc.toFixed(3)}\n` +
    `token radar: value LOO median miss ${radar.validation.value_loo_miss}x; conformal P10 ratio ${radar.validation.conformal_q10_ratio} P90 ratio ${radar.validation.conformal_q90_ratio} coverage ${radar.validation.conformal_coverage}; median bootstrap rank width ${radar.kpis.median_bootstrap_rank_width}; appendix rows capped at the main-board floor: ${radar.kpis.capped_appendix_rows}\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')}, ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);
