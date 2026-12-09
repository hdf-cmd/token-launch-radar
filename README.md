# Token Launch Radar

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/hdf-cmd/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/hdf-cmd/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

A token launch radar built for the make.fun token-radar-01 bounty. It reads a frozen DefiLlama snapshot of 758 protocols, ranks every protocol that records no token (342 rows, including all 40 watchlist protocols) by an implied token value derived only from snapshot figures, and gives each row a concrete farm plan with costs and times.

## The model

`implied value = TVL x category multiple x momentum x age x chain breadth x TVL dampening`

- The category multiple is the median market cap / TVL ratio of already-trading protocols in the same category. Each ratio is winsorized to [0.02, 10] so one thin-TVL outlier cannot dominate, the median is clamped to [0.1, 4], and a category with fewer than 3 traded comparables falls back to the global median. No protocol name is hardcoded anywhere in the model.
- Momentum follows the 7-day TVL change on a tanh curve bounded to about -15%..+25%.
- Age adds a modest premium for time tracked with no token recorded, capped at +12%.
- Chain breadth adds 1.5% per extra chain, capped at +7.5%.
- Above $100M of TVL, a dampening factor of (100M/TVL)^0.12 keeps mega-TVL protocols ahead without letting them explode away from the field.

Protocols whose token already trades are never ranked; they calibrate the multiples and appear in the dashboard's separate "already trading" comparables section. Wrapped, staked, bridged and exchange products of a traded token stay on the board for completeness but are discounted x0.08 and tagged, because their underlying token already exists. An implied value is the model's claim, not a prediction that a token will launch, and "records no token" describes the snapshot's data record.

## The dashboard

`dashboard/` is a hand-written static page (no framework, no network). The first screen carries the model on one line — the formula plus its live parameters (the multiple range in force, the momentum and age bounds, the dampening rule, and how the 416 already-trading protocols are separated from the 342 ranked ones) — above a sortable, filterable board (search, category, chain, minimum TVL, watchlist-only, genuine-pre-token-only; sort by rank, implied value, TVL, 7-day change, no-token age or multiple). Each board row also shows its farm plan's budget cap and horizon. A model health check panel sits under the model strip: the board's implied-value distribution against the market caps of already-trading protocols, value-band counts, a sensitivity re-ranking with every multiple at its category p25 and p75, and rank 1 worked in full — all computed from the snapshot by the model, none typed in. The detail view per protocol shows the full model breakdown as one arithmetic line (TVL x multiple x adjustments = implied value), the same-category traded comparables with the category median and the middle half of its ratios, and the farm plan as a checklist with an all-in cost cap, horizon, weekly minutes and its main risk. Two protocols can be set side by side (tick two compare boxes, or pick from a detail page): factor table, plan costs and full checklists in parallel. The current filter exports as CSV from the browser, and the keyboard works throughout (`/` focuses search, Esc returns to the board). A "how the value is derived" methodology panel and the already-trading comparables section follow. Routing is hash-based: `#/` board, `#/p/<slug>` detail, `#/compare?a=..&b=..` comparison, `#/?cat=..&chain=..&q=..&sort=..` filtered board. The generated data file is `dashboard/zdata.js` (compact row arrays; the name sorts last so the dossier text shows the page code before the data).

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
