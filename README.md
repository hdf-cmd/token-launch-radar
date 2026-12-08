# Token Launch Radar

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/hdf-cmd/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/hdf-cmd/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

A token launch radar built for the make.fun token-radar-01 bounty. It reads a frozen DefiLlama snapshot of 758 protocols, ranks every rankable pre-token protocol (198 rows, including all 40 watchlist protocols) by an implied token value derived only from snapshot figures, and gives each row a concrete farm plan with costs and times.

## The model

`implied value = TVL x category multiple x growth factor x maturity factor x breadth factor`

- Category multiples are calibrated from protocols whose token already trades: each live market cap / TVL ratio is clamped to [0.02, 8] so one thin-TVL outlier cannot dominate a category, the per-category median is shrunk toward the global median with weight n/(n+6), and the applied multiple is capped at 4x. Categories with no live sample use the global median.
- The growth factor maps the 7-day TVL change, clamped to [-35%, +80%], onto [0.75, 1.45].
- The maturity factor log-scales days tracked with no token recorded onto [0.85, 1.35].
- The breadth factor adds 2% per chain beyond the first, capped at +12%.

Protocols whose token already trades are never ranked; they appear only in the dashboard's live-reference panel that calibrates the multiples. Wrapped, staked, bridged and exchange products are excluded from the board at any TVL. An implied value is the model's claim, not a prediction that a token will launch, and "records no token" describes the snapshot's data record.

## The dashboard

`dashboard/` is a hand-written static page (no framework, no network). It offers a sortable, filterable board (search, category, chain, watchlist-only), a detail view per protocol with the model breakdown and farm plan, and a live-token reference panel. Routing is hash-based: `#/` board, `#/p/<slug>` detail, `#/?cat=..&chain=..&watch=1&q=..&sort=..` filtered board.

## Run it

Requires Node.js 22.18 or later. Nothing to install.

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

`--input` accepts a snapshot file or a directory holding `snapshot.json` (default `/input`). The output directory (default `/output`, or `--output`) receives `board.json`, `data.js`, `dashboard/`, `screenshots/` and `dossier.json`. Two runs write identical bytes.

## Layout

- `main.ts` — entry point: snapshot in, board and dossier out.
- `lib/model.ts` — universe rule, value model, farm-plan playbooks, board checks.
- `vendor/makefun-board.ts` — the scorer's dossier library, vendored unchanged.
- `dashboard/` — `index.html`, `app.css`, `app.js`.
- `screenshots/` — board, detail and filtered views of the dashboard.

## License

MIT. See `LICENSE`.
