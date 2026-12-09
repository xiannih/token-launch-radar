# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/xiannih/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/xiannih/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar V9 ranks 198 pre-token protocols by expected value — a frozen
size-only value curve times a validated launch-odds blend — with farm
economics netted at P10, a portfolio planner, bootstrap rank ranges, and a
what-if / Compare-3 dashboard. The other 560 protocols in the snapshot are
counted in the appendix, so all 758 are accounted for. The full method,
validation numbers, and honest limitations are in METHOD.md.

## Run it

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

Node 22, standard library only. It writes `board.json`, `data.js`,
`dashboard/`, `screenshots/` and `dossier.json` into the output directory
(`MAKEFUN_OUTPUT_DIR`, then `OUT_DIR`, then `/output`).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
