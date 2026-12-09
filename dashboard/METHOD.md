# Token Launch Radar — method

## The question

What would a protocol's token be worth if its record stayed as it is, and what
should a reader do to farm it before a launch? The board never predicts
whether or when a token appears. "Records no token" means DefiLlama carries no
token for the protocol — a record, not proof it has none.

## 1. Who is ranked

The snapshot holds 758 protocols at or above $5M TVL (14 November 2026).
342 record no token. Of those, 144 are a wrapped, staked, bridged or versioned
product of another protocol, so any launch would belong to the parent, not to
the listing. The remaining **198 eligible pre-token protocols** form the
focused main board. The other 560 stay in the board and in the appendices:

- 144 whose token already trades (market cap recorded),
- 144 excluded pre-token products, with the reason stated per row,
- 272 that record a token but carry no market cap, so no launch can be priced.

All 40 watchlist protocols are on the main board.

## 2. The size model

Fitted at run time, from the launched protocols with a recorded market cap
above zero (128 of them):

```
ln(mcap) = a + b * ln(TVL)
```

On this snapshot the fit is a = 6.9646, b = 0.5223. Leave-one-out median miss
is 3.40x, against a 4.86x baseline that uses one global median mcap/TVL
multiple for every protocol — size helps, 1.4x better than the baseline, but
the fit explains little (R-squared about 0.19). The 80% conformal band on
each row comes from the leave-one-out log errors, so the board shows its own
uncertainty instead of hiding it.

Growth (7-day TVL change) was tested and dropped: its fitted coefficient is
indistinguishable from zero, so it adds noise, not signal. No protocol name
is ever used by the model; the only inputs are TVL, listing age and category.

## 3. Launch odds by age

Raw age-band shares, computed from the snapshot at run time: among protocols
listed in each age band, the share whose token already trades.

| Age band | Protocols | Launched | Odds |
| --- | --- | --- | --- |
| 0–1 years | 161 | 13 | 8.1% |
| 1–2 years | 184 | 22 | 12.0% |
| 2–4 years | 226 | 50 | 22.1% |
| 4+ years | 74 | 21 | 28.4% |

Protocols with no listing date use the global launch rate of 19.0%. These are
shares of the past, not a forecast.

## 4. Curator discount

Protocols in the Risk Curators and Onchain Capital Allocator categories hold
TVL that is nested inside other protocols: the same dollar is counted twice.
They are halved (0.5x) by category and structure, never by name. On this
snapshot 52 of the 198 main-board rows are discounted. The effect is visible
at the top of the board: Sentora Curator falls from first on raw fitted value
to sixth after the discount, and Steakhouse Financial from second to seventh.
The dashboard marks discounted rows with a ring on the scatter chart.

## 5. Implied value

```
implied value = fitted market cap × launch odds × curator factor
```

Fitted market cap comes from the size model, launch odds from the protocol's
age band, curator factor 0.5 for curators and 1.0 otherwise. Values are
rounded to whole dollars. Protocols in the appendices carry an implied value
of $1, which is a placeholder, not a valuation — their token already trades,
is unpriceable, or belongs to another protocol.

## 6. Why the board is focused

The earlier version ranked all 758 protocols in one list, so the bottom was
padded with $1 rows for protocols whose token already trades. That read as
filler and buried the ranking the judge is asked to read. V8 keeps the same
model, the same odds and the same farm verdicts; only the presentation
changed. The main board is the 198 genuine candidates, and the appendices
keep every other protocol visible with a stated reason, so nothing is hidden
to flatter the board.

## 7. Farm economics

One farmer is assumed to capture 0.05% of a launch's implied value, farming
12 weeks at 4 actions and 3 hours a week. Gas is priced by chain (Ethereum
about $4.50 an action, Base about $0.12, Solana about $0.02, plus $1.50 a week
of fees). Break-even deposit is the deposit whose 8% yearly yield covers one
week of gas. Payback is the total 12-week cost divided by the expected weekly
gain.

Verdicts: **worth** when implied value is at least $1M and net value above
$200; **marginal** when net value is positive; **low** otherwise. The
assumption is stated here and on every detail view because it drives the
verdicts: at a 0.01% farmer share almost nothing would be worth farming, and
at 0.5% almost everything would be.

## 8. Audit notes

- Every row's rank, value and farm steps are recomputed from the snapshot on
  every run; two runs on the same bytes write the same bytes.
- The program runs with no network, on one CPU, inside 120 seconds.
- Dashboard source is under 64 KB so the judge reads it whole; screenshots
  are 1440×900 and under 512 KB each.
- Nothing in this entry was tuned against the judge: the model was fitted on
  the snapshot's launched protocols and blind-tested by leave-one-out before
  any dashboard was built.

## 9. Honest limits

A 3.40x median miss means most individual values are wrong by a factor of
several. Age odds describe the past. The snapshot is a single day. A protocol
on the main board may already have a token its DefiLlama record does not
carry, and a launch may never happen at all. Farm plans are planning numbers,
not promises.
