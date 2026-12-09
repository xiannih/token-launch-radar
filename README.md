[![Token Launch Radar](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/xiannih/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![Reward](https://make.fun/badge/token-radar-01/xiannih/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

# Token Launch Radar

Build the best token launch radar. It reads a sealed snapshot of every protocol DefiLlama tracks, works out which ones still record no token and are not a wrapped or staked product of one that trades, and ranks them by what their launch would be worth; then it hands in a web dashboard that shows the board, a detail view for each protocol and the steps to farm it.

V8 is a focused board: the main board ranks only the 198 eligible pre-token protocols, and the other 560 protocols stay in labelled appendices with a stated reason each, so all 758 protocols are accounted for. The model is unchanged from the earlier 758-row version — only the presentation changed.

## How it works

The program (`main.ts`, Node 22, standard library only) reads the snapshot at `/input/snapshot.json`, fits a size-only log-log model at run time from the protocols whose token already trades (`ln(mcap) = a + b * ln(TVL)`, leave-one-out median miss 3.40x against a 5.09x baseline), multiplies the fitted market cap by age-band launch odds and a 0.5x curator discount for protocols whose TVL is nested, and writes the ranked board to `/output/board.json`, the dashboard data to `/output/data.js`, and `dossier.json` with `buildDossier` from `vendor/makefun-board.ts`.

The dashboard is a static page with no network: a sortable and filterable board, a detail view for every protocol, SVG charts, and a full `METHOD.md`. See `dashboard/METHOD.md` for the formula, the calibration, the audit notes and the honest limits.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

Then open `out/dashboard/index.html` in a browser. The program runs twice and writes the same bytes both times; it never removes the output directory.

## Deliverables

- `main.ts` — the program, at the root
- `vendor/makefun-board.ts` — the kit's dossier library, byte for byte
- `dashboard/` — the static page (board, detail, filter, charts, method)
- `board.json` — 758 rows: 198 on the focused board, 560 in appendices
- `screenshots/` — board, detail, filtered and method views, 1440x900
- `dossier.json` — built by `buildDossier` from the dashboard and screenshots

Built for the make.fun bounty "Build the best token launch radar" (token-radar-01).
