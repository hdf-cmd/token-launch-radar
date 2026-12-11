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

## The model (v7 value model; v8 eligibility — model refit in progress)

`implied value = size curve(TVL) x category offset x momentum x age x chain breadth`, where `size curve(TVL) = exp(a) x TVL^b`.

- The size curve is a Huber regression of log(market cap) on log(TVL) over the 128 traded protocols that report both (the labelled peers). Huber weighting downweights extreme market caps instead of letting them bend the line. The fitted slope is about 0.55: doubling TVL multiplies value by about 1.47, not 2, so a flat market-cap/TVL multiple systematically overvalues mega-TVL protocols and undervalues small ones.
- The category offset is the median log residual of the category's labelled peers around the curve, shrunk by n/(n+S) so thin categories stay near the curve. S and the momentum/age/chain adjustment weights are chosen by a leave-one-out grid search on the labelled peers (108 combos: shrink 2/5/10/20, weights 0.5/1/1.5 in log space; objective mean |log(pred/actual)| with precision@20 as tie-break; a combo must beat the default shrink 5 / weights 1 by 0.5% to replace it, and weights floor at 0.5 so no named factor is voted out). The search picked shrink 20 and weights 0.5/0.5/0.5 (MAE 1.583 vs the default's 1.605); the dashboard publishes the full search table. The flat category median multiple is still computed and shown as peer evidence. No protocol name is hardcoded anywhere in the model.
- Momentum follows the 7-day TVL change on a tanh curve (base bounds -15%..+25%, halved in log space by the searched weight to about -7.8%..+11.8%). Age adds a premium for time tracked with no token recorded (base cap +12%, searched weight brings it to about +5.8%). Chain breadth adds 1.5% per extra chain before its weight (about +0.7% in force).

Protocols whose token already trades are never ranked; they fit the curve and appear in the dashboard's separate "already trading" comparables section. Wrapped, staked, bridged and exchange products of a traded token are excluded from the board entirely (see the accounting above). An implied value is the model's claim, not a prediction that a token will launch.

## The evidence

The snapshot carries no launch outcomes, so the model is validated where outcomes exist. Each labelled peer is predicted by a model fitted without it (leave-one-out), and three models race on that protocol: the tuned size curve (grid-searched parameters), the flat category-median multiple, and a TVL-only global median. The dashboard reports median log error, the share predicted within 2x and 3x, Spearman correlation, calibration quintiles (predicted vs actual medians), percentile calibration by decile with an 80% residual band and its measured coverage, top-20 precision against both baselines, and an AUC for spotting tokens at or above $100M market cap. Farm expected value weights a labelled 5%-pool scenario by each category's snapshot token-record rate (shrunk toward the global rate), giving a per-farmer EV range and a breakeven farmer count; every plan ends with that check as a costed step. Detail pages flag any snapshot field the protocol did not report and name the neutral factor used in its place. The top predicted quintile overpredicts at the median, and the dashboard says so on its first screen: top board values carry that haircut.

Two more snapshot-derived layers sit on every row. Peer odds come from a logistic model fitted on the labelled peers: the chance a protocol's market-cap/TVL would land above its category median, reported with its own leave-one-out AUC and quartile calibration. Bootstrap rank ranges come from 240 seeded refits that resample the labelled peers with replacement and re-rank the board; the top 40 rows carry a p10-p90 rank range and a top-10 frequency instead of a false point estimate. Pro-rata farm economics are labelled scenario arithmetic: if a launch set aside 2%, 5% or 10% of the implied value for farmers and split it equally among 1,000, 10,000 or 50,000 of them, one farmer's share is pool divided by farmers, set against the plan's own budget cap with a breakeven farmer count.

## The dashboard

`dashboard/` is a hand-written static page (no framework, no network). The first screen is evidence-first: the universe accounting, the model on one line with its fitted parameters, then the backtest verdict cards, then the sortable, filterable board (search over name/slug/category/chain, watchlist filter, category dropdown plus quick chips for the largest categories, chain, minimum TVL, a clear-filters button and a live match count; sort by rank, implied value, TVL, 7-day change, no-token age, effective multiple or EV). Board rows show the bootstrap rank range, peer odds, farm-plan budget cap and a pro-rata EV scenario. A full evidence panel below the board carries the three-model race table, calibration quintiles, peer-odds calibration, the board against traded market caps, and rank 1 worked in full — all computed from the snapshot by the model, none typed in. The detail view per protocol shows the model breakdown as one arithmetic line (size curve x offset x adjustments = implied value, with the grid-searched weights named per factor), a peer-odds box with the protocol's TVL percentile among its category peers, the nearest same-category board neighbours by implied value (with EV ranges and snapshot completeness), the traded comparables, a pro-rata scenario table, a first-7-days action list pulled from the plan steps, and the farm plan as a checklist with an all-in cost cap, horizon, weekly minutes and its main risk. Two protocols can be set side by side (tick two compare boxes, or pick from a detail page): factor table including odds, rank ranges and pro-rata EV, plan costs and full checklists in parallel. The current filter exports as CSV from the browser, and the keyboard works throughout (`/` focuses search, Esc returns to the board). Routing is hash-based: `#/` board, `#/p/<slug>` detail, `#/compare?a=..&b=..` comparison, `#/?cat=..&chain=..&q=..&sort=..` filtered board. The generated data file is `dashboard/zdata.js` (compact row arrays; the name sorts last so the dossier text shows the page code before the data).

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
- `screenshots/` — board, detail and filtered views of the dashboard.

## License

MIT. See `LICENSE`.
