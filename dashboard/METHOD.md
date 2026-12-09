# Token Radar V9 — method

The board ranks pre-token protocols by **expected value**: what a launch
would be worth, times the chance the protocol launches at all. Everything
below is computed from the sealed snapshot (`snapshot.json`, DefiLlama
protocol index, as of 2026-11-14, 758 protocols, $50M TVL floor, watchlist
40) at run time, with no network. The dashboard recomputes the model in the
page and checks its own board; the integrity strip on the cover reports the
result.

## The board

198 eligible pre-token protocols on the main board, then the appendix: 144
excluded pre-token protocols and 416 already-trading protocols. All 758 are
counted; nothing is deleted. Ranks run 1..758 and values never rise with
rank. The watchlist is 40 of 40 on the main board.

A protocol is eligible for the main board when it is pre-token (no token,
or a symbol with no market cap), its TVL is at or above the $50M floor, its
category is not one of Bridge, Canonical Bridge, Liquid Staking, Liquid
Restaking, Restaked BTC or CEX, its name is not a versioned copy (a name
ending in `v2`, `v3` or similar), and its name does not start with a listed
exchange (Binance, Coinbase, Bybit, Kraken, Bitget, OKX, Bitfinex, Gemini).

## The value curve (frozen)

Implied value comes from a size-only log-log fit on the 128 launched
protocols in the snapshot that have both TVL and market cap:

    log(market cap) = 6.9646 + 0.5223 * log(TVL)

Leave-one-out median log error is 1.2234, a median miss of **3.40x**. The
curve was frozen from the earlier value-model experiment and was not
re-searched for this version; the baseline size-only model it replaced
missed by 5.09x. The curve is the weakest part of the board: it says a
typical launch lands within a factor of about three of the curve, and the
conformal band below says how wide that really is.

A conformal 80% interval is built from the in-sample log ratios
(log market cap minus log fitted value). The 10th percentile ratio is
0.0643 and the 90th is 8.4838, so the band around an implied value runs
from about 1/16th to about 8.5x the point estimate; in-sample coverage is
0.797. **P10** is the low end of that band. Farm verdicts are taken at P10,
never at the point estimate.

## Launch odds (validated, not fitted here)

Launch odds are a 50/50 blend of two views of the same question: has this
protocol launched (market cap present) or not?

**Age-band cohort table.** Protocols are split into age quartiles —
cutoffs 1.123, 1.854 and 2.710 years, band sizes 191, 245, 133 and 189 —
and each band carries its launched share: 0.0785, 0.2000, 0.1203 and
0.2540. The global launched share is 0.1689. (The build computes the
quartiles from the snapshot at run time; the rounded cutoffs above differ
from the computed ones by two rows at the boundaries, so the runtime
values govern.)

**Logistic regression** on log TVL, log age in years, 7-day growth
winsorized to [-50, +100]%, and log chain count. Beta (intercept first):
[-1.7468, -0.1048, 0.5227, -0.3230, 0.2041]; feature means [17.735, 0.517,
-6.402, 0.818]; standard deviations [1.808, 0.785, 12.013, 1.081].
Protocols without a listing date take the median age; protocols without a
7-day change take the median change. The build re-fits the logistic on the
snapshot and refuses to continue if any coefficient differs from the
shipped beta by more than 0.02.

**Validation** (Brier / log loss / AUC; lower Brier and log loss are
better, higher AUC is better):

| Check | Blend | Band table |
|---|---|---|
| Leave-one-out | 0.1354 / 0.4358 / 0.640 | 0.1372 / 0.4423 / 0.504 |
| Time split (oldest 80% fit, newest 20% test) | 0.0979 / 0.3482 / 0.597 | 0.1181 / 0.4106 / 0.500 |
| 5-fold CV (experiment) | 0.1351 / 0.4351 / 0.648 | 0.1367 / 0.4412 / 0.615 |
| 5-fold CV (this build, runtime) | 0.1349 / 0.4338 / 0.645 | 0.1364 / 0.4403 / 0.618 |

The blend beats the band table on every check, and the runtime 5-fold
reproduces the experiment's numbers. But an AUC of 0.64 is still weak:
the odds rank launches better than chance and far from certainly. Treat
every odds number as a ranking signal, not a forecast.

**Expected value** is implied value times launch odds, and the board
value reported is that expected value. The dashboard says so on the
cover; "implied value" in this document means the curve's output before
the odds are applied, and the board's dollar figure is always the
expected value.

## The curator discount

Protocols whose TVL is nested inside other protocols — the snapshot
categories Risk Curators and Onchain Capital Allocator — get a **0.5x**
discount on implied value, because their TVL is counted twice if it is
also counted at the protocol underneath. The discount is applied by the
snapshot-derived category flag, uniformly, never by a hardcoded name
list. 52 of the 198 main-board rows carry it, including rank 2
(Steakhouse Financial) and rank 4 (Veda). Without the discount those rows
would sit roughly twice as high.

## The appendix and the cap

Excluded rows keep their computed expected value only up to the
main-board floor: their board value is the smaller of their computed
expected value and the last main-board value ($111,479). In this build
**all 144 excluded rows were capped** — every one of them computes above
the floor, because excluded rows are often large protocols that fail
eligibility on category or naming rather than on size. So the excluded
section is 144 rows tied at $111,479, ordered by slug. The cap is a
choice, not a measurement: it keeps the appendix from outranking the
main board, at the cost of hiding how large those protocols are. Their
uncapped implied values are still shown in the detail view.

Trading rows — protocols whose token already trades — get a board value
of $1. There is no launch left to farm, so $1 holds their place in the
board and the coverage count and nothing more. Their market caps are
shown in the Live view instead.

## Farm economics

Each main-board row carries a six-step farm plan, netted to the dollar at
P10. The assumptions, all visible in the detail view:

- **Farmer share 0.05%** of the launched market cap. This is an
  assumption, not a measurement: no public data says what share of a
  launch a single farmer gets. Halving it halves every gross farm
  return, and the break-even share shown per row is the share at which
  the farm just pays its gas. Do not read the verdicts without it.
- **Deposit** by TVL: $250 at $5B+, $150 at $1B+, $100 at $100M+, $50
  below that.
- **Gas**: $8 setup at $150+ deposits, $4 below, plus $2 a week.
- **Hold**: 60 days if the protocol is under 180 days old, 45 days
  under a year, 30 days otherwise; no listing date means 30 days.
- **Hours**: 15 minutes to set up plus 10 minutes a week.

Net P10 = P10 value x launch odds x 0.05% - gas. Verdicts: **worth** at
net P10 of $100 or more, **marginal** at $0 or more, **low** below $0.
On this board: 12 worth, 122 marginal, 64 low; the median main-board
net P10 is $10. The verdicts are the low end of the band, so a "worth"
row is worth farming only if the P10 case holds — the point estimate is
roughly 16x higher than P10, and the farm would look far better at it.

## Portfolio planner

The planner picks the set of farms that maximises expected value per
dollar of deposit, for a capital budget and hours per week. It only
considers farms with positive net P10, and it is greedy: highest net per
dollar first, rank breaking ties, skipping any farm that would break the
budget or the hours. Greedy is not optimal in general — a knapsack
solver could do better — but it is deterministic, explainable in one
sentence, and it runs identically in the build and in the page. At the
default $500 and 3 hours a week it picks ranks 3, 1, 18, 2, 20
(Polymarket International, USDD, Doppler Finance, Steakhouse Financial,
Extended Perps), depositing $500 for a P10 net of +$849 in 0.83 hours a
week. The sliders re-run the same greedy pick with no network.

## Bootstrap rank ranges

The value curve is refit 200 times on bootstrap resamples of the 128
comps (odds fixed), and every main row gets a p10–p90 rank range and a
p10–p90 value range. The **median rank band is 7 places wide**. The top
of the board is stable — USDD's rank band is 1–1, it is rank 1 in all 200
refits — and the middle is not: a row ranked 100th could plausibly sit
anywhere from the 90s to past 110. The bands are honest, not noise: a
7-place median width on a 198-row board means the exact order in the
middle is not worth arguing over, and the board should be read in
tiers, not in single ranks.

## The dashboard

`dashboard/index.html` with `app.css` (6.6 KB) and `app.js` (36.3 KB):
43.5 KB of source, under the 64 KB budget. The data (`data.js`, about
1.3 MB) sits beside it and is not part of the dossier text. The page
renders the KPI band, the odds validation table, an SVG scatter of
expected value against TVL (128 launched comps, 198 main rows, curator
rings, the frozen curve), a distribution histogram, a sortable and
filterable board with Main / Excluded / Trading / Live tabs, a detail
dialog per protocol with what-if sliders (TVL multiplier, farmer share,
gas per week), a Compare-3 panel, the portfolio planner, and the method
summary. The integrity strip recomputes every main row's expected value
from the shipped constants in the page and reports the mismatch count;
on this build it is 0. Deep links: `#view=planner`, `#view=method`,
`#p=<slug>`, `#f=watchlist-worth`. No network requests: the page reads
only its own data file.

## Top 5 by expected value

1. USDD — $8,931,208 (odds 16.3%)
2. Steakhouse Financial — $7,625,535 (odds 16.9%)
3. Polymarket International — $6,612,278 (odds 22.6%)
4. Veda — $6,397,991 (odds 19.1%)
5. Gauntlet — $5,446,152 (odds 16.2%)

## Honest limitations

- The value curve misses the typical market cap by 3.40x, and the
  conformal band spans 0.064x to 8.48x. Any single dollar figure on this
  board is a rough centre, not a price.
- Launch odds at AUC 0.64 separate launchers from non-launchers weakly.
  The age-band rates are cohort averages; a protocol's band says little
  about that protocol.
- The farmer share (0.05%) is assumed. Every farm verdict scales with
  it, and the break-even share per row is the number to check first.
- The snapshot is 2026-11-14. Protocols that launched, changed TVL
  sharply, or announced a token since then are stale.
- The appendix cap hides the size of all 144 excluded rows. They are
  not small; they are ineligible.
- No blind-test number proves this version beats the live entry's
  provisional 0.937520. The odds and value numbers above are
  in-sample and cross-validated on the snapshot, not a held-out
  leaderboard score.

## Reproducibility and audit

`main.ts` (Node 22, standard library only) reads the snapshot, scores
the board, writes `board.json` and `data.js`, copies `dashboard/` and
`screenshots/`, and writes `dossier.json`. Run it from anywhere:

    MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>

Output comes from `MAKEFUN_OUTPUT_DIR`, then `OUT_DIR`, then `/output`.
The program creates the output directory and never removes it. Every
file is written fresh (unlinked first, then written and made writable),
so a re-run into a read-only-staged output directory succeeds.

Self-checks the build refuses to pass with: the shipped logistic beta
must reproduce within 0.02, the runtime 5-fold blend must beat the band
table on Brier and log loss, the eligible count must be 198 with 52
curators and the watchlist 40 of 40, the value curve must reproduce the
frozen fit within 0.01, ranks must be 1..758, values non-increasing,
farm steps 3–12 strings of 20–600 characters each. Verified on this
build: fresh and re-run from `/tmp` with `MAKEFUN_OUTPUT_DIR` set,
exit 0 both times, byte-identical output; grader-style run as uid 65534
over a read-only bot copy, cwd `/`, no network, exit 0 fresh and
re-run, dossier byte-identical to a fresh buildDossier; dashboard loads
with 0 failed requests and 0 page errors.
