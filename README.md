# Token Launch Radar

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/hdf-cmd/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/hdf-cmd/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

A token launch radar built for the make.fun token-radar-01 bounty. It reads a frozen DefiLlama snapshot of 758 protocols and ranks only the genuine pre-token ones — records no token and is not a wrapped, staked, bridged or exchange product of a traded token — by an implied token value derived only from snapshot figures. Each row carries a concrete farm plan with costs and times. The dashboard leads with its evidence: the universe accounting and a leave-one-out backtest of the value model on the traded protocols that report a market cap.

## Universe accounting (v8)

Every snapshot protocol is counted exactly once (computed from the snapshot by the model, and shown on the dashboard cover):

| Group | Count | Treatment |
| --- | ---: | --- |
| Already trading (token recorded) | 416 | Never ranked; 128 of them report a market cap and fit/validate the model |
| Traded-token products (no token recorded) | 144 | Excluded from the board: 128 in product categories (Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked BTC, CEX), 11 version-marked names, 5 wrapped/staked names, 0 exchange-named beyond those |
| Genuine pre-token | 198 | Ranked; includes all 40 watchlist protocols |
| **Total** | **758** | 416 + 144 + 198 |

v7 ranked all 342 no-token protocols and discounted products x0.08; that still placed traded-token products at ranks 16, 22, 24, 41, 44 and 47 (an exchange at #16). v8 excludes them outright: a radar for tokens that do not exist yet should not rank products of tokens that already trade, at any discount. "Records no token" describes the snapshot's data record, not proof none exists.

## The model (v8)

`implied value = launch value x launch odds` — an expected value: what the token would be worth if it launched, weighted by the modelled chance that a protocol like this records a token. Every parameter is fitted from the snapshot alone; no protocol name is hardcoded anywhere.

### Launch value

`launch value = size curve(TVL) x category offset x momentum`, where `size curve(TVL) = exp(a) x TVL^b`.

- The size curve is a Huber regression of log(market cap) on log(TVL) over the 128 traded protocols that report both (the labelled peers): a = 6.46, b = 0.55, so doubling TVL multiplies value by about 1.47, not 2. A flat market-cap/TVL multiple systematically overvalues mega-TVL protocols and undervalues small ones.
- The category offset is the median log residual of the category's labelled peers around the curve, shrunk by n/(n+S). S and the momentum/age/chain adjustment weights are chosen by a leave-one-out grid search (256 combos: shrink 5/10/20/40, weights 0/0.25/0.5/1 in log space; objective mean |log(pred/actual)|). Weights may be 0: a term that does not improve held-out error is dropped from launch value. The search picked shrink 20, momentum weight 0.25, age 0, chains 0.
- Term ablation (LOO MAE in force 1.580): removing the category offset worsens MAE to 1.595; removing momentum to 1.581; switching age on at 0.5 worsens it to 1.581 and chains at 0.5 to 1.582. Age and chains therefore leave launch value and enter through launch odds instead.

### Launch odds

A ridge logistic model (IRLS, ridge 1) for "records a token" over the 614-protocol non-product universe (416 traded + 198 genuine pre-token). Features are snapshot figures only: log TVL, tracked age (log years), chain breadth (log), 7-day momentum (tanh), the category's token-record rate (shrunk toward the global rate; recomputed without each held-out protocol in LOO folds), and a listing-date-unreported indicator (older protocols predate DefiLlama's tracking records — 89 of 416 traded protocols lack a listing date vs 24 of 342 no-token ones — so the gap carries age information). Backward selection on LOO Brier score (drop only if Brier improves by more than 0.0005) kept log TVL, age, momentum, category rate and the unreported-listing indicator, and dropped chain breadth. Odds are a cross-sectional base rate, not a timed forecast: the snapshot has no launch timeline, so read 70% as "protocols like this usually record a token", never as a date.

### Held-out evidence (v8 vs v7, identical protocol)

Launch value, leave-one-out on the 128 labelled peers (the v7 combo — shrink 20, weights 0.5/0.5/0.5 — sits inside the v8 grid, so v8 keeps it unless a change earns its place held-out):

| Model | LOO log-MAE | Median log error | Within 2x | Within 3x | Spearman | Top-20 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| v8 launch | 1.580 | 1.20 | 29.7% | 45.3% | 0.42 | 40% |
| v7 model | 1.583 | 1.27 | 28.9% | 43.8% | 0.41 | 40% |
| Flat category multiple | — | 1.58 | 18.0% | 32.8% | 0.38 | — |
| TVL only | — | 1.62 | 28.1% | 35.2% | 0.42 | — |

Two-fold check (split by slug hash, fit one half, predict the other): v8 MAE 1.603 / within-2x 28.9% vs v7 1.605 / 28.9% — the small edge survives a split the selection never saw. The honest headline: launch gains are small; the ranking change comes from odds weighting and product exclusion. The top launch quintile's median prediction ($61.4M) runs 1.3x its median outcome ($46.3M); the dashboard says so on its first screen and odds weighting tempers top values. An 80% residual band (0.06x–8.84x) covers 81% of peers; read launch values as band middles, weakest mid-range.

Launch odds, leave-one-out on the 614-protocol universe: AUC 0.839, Brier 0.149 vs 0.219 for predicting the global token-record rate for everyone. Dropping any kept term worsens Brier (log TVL 0.152, age 0.162, momentum 0.151, category rate 0.168, unreported-listing 0.166). Quartile calibration: predicted 30%/64%/83%/95% vs actual token-record rates 28%/64%/82%/97%.

Bootstrap rank ranges come from 240 seeded refits that resample the labelled peers and the odds universe and re-rank the board; the top 40 rows carry a p10–p90 rank range and a top-10 frequency (9 of the base top 10 hold in at least half the refits). Pro-rata farm economics are labelled scenario arithmetic on the implied value (already odds-weighted): if a launch set aside 2%, 5% or 10% of it for farmers and split it equally among 1,000, 10,000 or 50,000 of them, one farmer's share is pool divided by farmers, set against the plan's own budget cap with a breakeven farmer count. Detail pages flag any snapshot field the protocol did not report and name the neutral factor used in its place.

## The dashboard

`dashboard/` is a hand-written static page (no framework, no network). The first screen is evidence-first: the universe accounting, the model on one line with its fitted parameters, then the backtest verdict cards, then the sortable, filterable board (search over name/slug/category/chain, watchlist filter, category dropdown plus quick chips for the largest categories, chain, minimum TVL, a clear-filters button and a live match count; sort by rank, implied value, launch value, launch odds, TVL, 7-day change, no-token age or EV). Board rows show launch value, launch odds (with the category base count), implied value, the bootstrap rank range, farm-plan budget cap and a pro-rata EV scenario. A full evidence panel below the board carries the v8-vs-v7 head-to-head table, launch and odds term-ablation tables, calibration quintiles and odds quartiles, percentile calibration with the 80% band, launch/implied/traded distributions, and rank 1 worked in full — all computed from the snapshot by the model, none typed in. The detail view per protocol shows the breakdown as one arithmetic line (size curve x offset x momentum = launch value, x launch odds = implied value, with dropped terms named and priced), a launch-odds box with the category base count and the protocol's own drivers, the nearest same-category board neighbours by implied value (with EV ranges and snapshot completeness), the traded comparables, a pro-rata scenario table, a first-7-days action list pulled from the plan steps, and the farm plan as a checklist with an all-in cost cap, horizon, weekly minutes and its main risk. Two protocols can be set side by side (tick two compare boxes, or pick from a detail page): factor table including launch value, odds, rank ranges and pro-rata EV, plan costs and full checklists in parallel. The current filter exports as CSV from the browser, and the keyboard works throughout (`/` focuses search, Esc returns to the board). Routing is hash-based: `#/` board, `#/p/<slug>` detail, `#/compare?a=..&b=..` comparison, `#/?cat=..&chain=..&q=..&sort=..` filtered board. The generated data file is `dashboard/zdata.js` (compact row arrays; the name sorts last so the dossier text shows the page code before the data).

## Farm plans

Every row's plan is costed in dollars and minutes, with no template slogans. Capital is scaled to the protocol's TVL band (six tiers from $25-$150 up to $750-$2,500 of working capital), and each product family carries its own numeric parameters: pool splits and range widths for a DEX, LTV and health-factor targets for lending, trade size and leverage caps for perps, a transfer ramp for a bridge, vault splits for yield, tranche sizes for staking, item caps for NFT marketplaces, collateral ratios for a CDP. The protocol's own 7-day TVL move and tracked age bend the pacing: a fall of 10% or more halves the first tranche, a spike of 25% or more stages entries over two weeks, a listing under 180 days stretches the test phase. Each plan states a whole-plan all-in cost cap, an 8-12 week horizon, a weekly minute budget, its main risk, numeric exit triggers (the observable condition, the deadline to act, and what the exit costs), and a withdrawal test before any claim step.

## Run it

Requires Node.js 22.18 or later. Nothing to install.

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

`--input` accepts a snapshot file or a directory holding `snapshot.json` (default `/input`). The output directory (default `/output`, or `--output`) receives `board.json`, `dashboard/` (including the generated `zdata.js`), `screenshots/` and `dossier.json`. Two runs write identical bytes.

## Layout

- `main.ts` — entry point: snapshot in, board and dossier out.
- `lib/model.ts` — universe rule, value model, farm-plan playbooks, board checks.
- `vendor/makefun-board.ts` — the scorer's dossier library, vendored unchanged.
- `dashboard/` — `index.html`, `app.css`, `app.js`.
- `screenshots/` — board, detail and filtered views of the dashboard (PNG, 1440x900).

## License

MIT. See `LICENSE`.
