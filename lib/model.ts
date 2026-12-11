// Token launch radar model v8. Every number below is derived from the
// sealed snapshot alone; no protocol name is hardcoded anywhere.
//
// Board: only genuine pre-token protocols are ranked — records no token
// (gecko_id and symbol both null) AND not a wrapped, staked, bridged or
// exchange product of a token that already trades (the snapshot
// watchlist's exclusion rule, without its $50M floor). v7 ranked every
// no-token protocol and discounted products x0.08, which still left
// exchanges and wrapped products inside the top 50; v8 excludes them
// from the board entirely and publishes the accounting (total =
// trading + products + ranked) on the dashboard cover. The
// 40-protocol watchlist is covered as a subset of the ranked field.
// Protocols whose token already trades are never ranked; they
// calibrate the model and appear as comparables.
//
// Value model v7 (stated in plain words on the dashboard):
//   implied = sizeCurve(TVL) x category offset x momentum x age x chains
//   sizeCurve(TVL) = exp(a) x TVL^b, fitted by Huber regression on
//   log(market cap) against log(TVL) over the traded protocols that
//   report both (the labelled peers). The fitted slope b is well under
//   1: market caps grow sub-linearly with TVL, so a flat mcap/TVL
//   multiple systematically overvalues mega-TVL protocols and
//   undervalues small ones. The category offset is the median log
//   residual of the category's labelled peers, shrunk by n/(n+S) so a
//   category with two peers cannot swing the board. S and the three
//   adjustment weights are chosen by a leave-one-out grid search on
//   the labelled peers (see buildRadar): the search tunes each
//   factor's strength, never its inclusion, and the dashboard
//   publishes the search table. The old category median multiple is
//   still computed and shown as peer evidence, and the
//   leave-one-out backtest below compares the two head to head.
// - Momentum: a tanh curve on the 7-day TVL change, bounded to about
//   -15%..+25%, so a one-week spike cannot dominate the ranking.
// - Age: a modest premium for time tracked with no token recorded,
//   1 + 0.12 x (1 - exp(-years/1.5)), capped at +12%.
// - Chain breadth: +1.5% per extra chain, capped at +7.5%.
// - Product discount: a wrapped, staked, bridged or exchange product of a
//   token that already trades (the watchlist's exclusion rule) is ranked
//   for completeness but discounted x0.08, because its underlying token
//   already exists and only a residual governance claim could ever be
//   issued; the dashboard tags these rows so the board separates genuine
//   pre-token protocols from products of traded tokens.
// Rows sort by implied value descending (slug breaks ties) and a $1
// epsilon decrement enforces a strictly decreasing board.
//
// Evidence layer (v7): the snapshot carries no launch outcomes, so the
// honest validation available is a leave-one-out backtest on the traded
// protocols that report a market cap: each labelled peer is predicted
// by a model fitted without it, and the errors are reported against
// two baselines (the v4 category-median model and a TVL-only global
// median). The same labelled peers fit a peer-odds logistic model
// (chance a protocol's mcap/TVL lands above its category median) and
// drive a seeded bootstrap that puts a rank range on the board's head.
// Pro-rata farm economics are scenario arithmetic on the implied
// value, labelled as scenarios wherever they appear.
//
// Farm plans (v4): every step carries concrete dollars and minutes. The
// capital tier comes from the protocol's own TVL band; amounts inside the
// band are picked per protocol, and each product family gets its own
// numeric parameters (pool splits and range widths for a DEX, LTV and
// health-factor targets for lending, trade size and leverage caps for
// perps, a transfer ramp for a bridge, vault splits for yield, tranche
// sizes for staking, item caps for NFT, collateral ratios for a CDP).
// The protocol's own 7-day change and tracked age bend the plan: a sharp
// TVL fall halves the first tranche, a spike stages entries over two
// weeks, a young listing stretches the test phase. Every plan ends with
// numeric exit triggers (the observable condition, the deadline to act,
// and what the exit costs) and names its main risk. No step is a slogan:
// each names what to do, what it costs, and how long it takes.
//
// Model health: buildRadar also computes a health block from the same
// snapshot figures — the implied-value distribution of the board
// against the market-cap distribution of already-trading protocols —
// plus the evidence block described above. Nothing in either block is
// typed in by hand.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  listed_at: string | null;
  watchlist: boolean;
  multiple: number; // effective multiple: sizeCurve(TVL) x category offset, per $1 of TVL
  category_median: number | null;
  comp_count: number;
  momentum_adj: number;
  age_adj: number;
  chain_adj: number;
  tvl_dampening: number; // size-curve factor relative to a flat multiple: TVL^(b-1), normalized at $100M
  product_adj: number;
  traded_product: boolean;
  plan_weeks: number;
  plan_budget_usd: number;
  plan_weekly_minutes: number;
  plan_risk: string;
  size_curve_usd: number; // exp(a) x TVL^b, before category offset and adjustments
  cat_offset: number; // exp(shrunk median log residual) for the category
  launch_value_usd: number; // value if the token launches: size curve x offset x kept adjustments
  launch_odds: number; // modelled chance (0..1) that a protocol like this records a token
  cat_traded: number; // protocols in this category (non-product universe) recording a token
  cat_total: number; // protocols in this category in the non-product universe
  rank_p10: number | null; // bootstrap rank range, top 40 rows only
  rank_p90: number | null;
  top10_freq: number | null; // share of bootstrap refits placing the row in the top 10
  breakeven_farmers: number; // farmers sharing a 5%-of-value pool pro-rata at which EV = plan budget
  ev_10k_usd: number; // pro-rata EV of a 5% pool split among 10,000 equal farmers
  peer_tvl_pct: number; // percentile of this TVL among the category's labelled peers (global peers if none)
  ev_rate: number; // category token-record rate in the non-product universe (cat_traded / cat_total)
  ev_lo_usd: number; // launch-rate-weighted EV of a 5% pool split among 50,000 farmers
  ev_hi_usd: number; // launch-rate-weighted EV of a 5% pool split among 1,000 farmers
  data_flags: number; // missing snapshot fields bitmask: 1 change_7d, 2 listed_at, 4 category
}

export interface CategoryStat {
  category: string;
  comp_count: number;
  median: number | null;
  multiple: number;
  used_global: boolean;
  p25: number | null;
  p75: number | null;
  offset_factor: number; // exp(shrunk median log residual) from the size-curve fit
  labelled_count: number; // traded peers with a reported market cap in this category
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string;
  symbol: string | null;
  tvl_usd: number;
  mcap_usd: number;
  ratio: number;
}

export interface Distribution {
  count: number;
  min: number;
  p25: number;
  median: number;
  p75: number;
  max: number;
}

export interface BacktestLine {
  med_abs_log: number; // median |log(pred/actual)| over the labelled peers
  within2_pct: number; // share predicted within a factor of 2
  within3_pct: number;
  spearman: number;
}

export interface GridSearch {
  combos: number; // launch-parameter combinations raced leave-one-out
  chosen: [number, number, number, number]; // [offset shrink, momentum weight, age weight, chain weight] in force
  mae_chosen: number; // leave-one-out mean |log(pred/actual)| of the chosen combo
  mae_v7: number; // same protocol, v7 combo (shrink 20, weights 0.5/0.5/0.5)
  within2_chosen: number;
  within2_v7: number;
  top20_chosen: number; // leave-one-out precision@20
  top20_v7: number;
  top: [number, number, number, number, number, number][]; // best 5 combos: [shrink, w_mom, w_age, w_chain, mae, top20]
  ablation: [number, number, number, number][]; // [term 0 offset/1 momentum/2 age/3 chains, weight in force, MAE with term removed (or set 0.5 when dropped), altered weight]
}

export interface OddsEvidence {
  n: number; // non-product universe size (traded + genuine pre-token)
  pos: number; // of those, protocols recording a token
  auc: number; // leave-one-out AUC of the final odds model
  brier: number; // leave-one-out Brier score
  base_brier: number; // Brier of predicting the global token-record rate for everyone
  terms: number[]; // kept feature indices into ODDS_TERMS after backward selection
  coef: number[]; // [intercept, then one coefficient per ODDS_TERMS entry, 0 when dropped]
  ablation: [number, number, number][]; // [term index, LOO Brier without it, LOO AUC without it]
  calib: [number, number, number][]; // quartiles by LOO odds: [n, mean predicted prob, actual token-record rate]
}

export interface Evidence {
  labelled: number; // traded peers with mcap and TVL reported: the launch-value backtest sample
  slope_b: number; // Huber size-curve slope on log TVL
  intercept_a: number;
  doubling: number; // value multiplier when TVL doubles: 2^b
  launch: BacktestLine; // v8 launch value, leave-one-out on labelled peers
  launch_v7: BacktestLine; // v7 model (shrink 20, weights 0.5/0.5/0.5), same protocol
  launch_mae: number; // mean |log(pred/actual)|, v8 launch
  launch_v7_mae: number;
  grid: GridSearch;
  twofold: [number, number, number, number]; // [v8 MAE, v8 within-2x, v7 MAE, v7 within-2x], two-fold split by slug hash
  cat_median: BacktestLine; // flat category-median baseline, same leave-one-out protocol
  tvl_only: BacktestLine; // global-median baseline
  auc_100m: number; // launch score discriminating actual mcap >= $100M among labelled peers
  auc_100m_pos: number;
  auc_100m_neg: number;
  odds: OddsEvidence;
  calib: [number, number, number][]; // quintiles by predicted launch value: [n, predicted median $, actual median $]
  bootstrap_runs: number;
  boot_top10_stable: number; // base top-10 rows in the top 10 in at least half the refits
  pct_calib: [number, number, number, number, number, number][]; // deciles by predicted launch value
  band_lo: number; // 10th percentile of log(actual/pred) over the launch LOO backtest, as a factor
  band_hi: number; // 90th percentile of the same, as a factor
  band_coverage: number; // share of peers whose actual value fell inside pred x [band_lo, band_hi]
  top_hit: [number, number, number, number]; // precision@20 for v8 launch / v7 / category-median / TVL-only
}

export interface ModelHealth {
  implied: Distribution; // board rows' implied values (launch x odds)
  launch: Distribution; // board rows' launch values (before odds)
  traded_mcap: Distribution; // market caps of already-trading protocols
  bands: [number, number, number, number]; // board rows by implied value: <$10M, $10-100M, $100M-1B, >=$1B
  above_traded_p75: number; // board rows valued above the traded market-cap p75
  within_traded_iqr: number; // board rows valued inside the traded market-cap middle half
}

export interface Accounting {
  total: number; // every protocol in the snapshot
  trading: number; // token recorded: never ranked, used as comparables
  products: number; // records no token but is a product of a traded token: excluded
  prod_category: number; // of products: Bridge/Canonical Bridge/Liquid Staking/Liquid Restaking/Restaked BTC/CEX
  prod_version: number; // of products: name ends in a version marker
  prod_wrapped: number; // of products: name carries wrapped/staked/staking
  prod_exchange: number; // of products: name begins with an exchange name
  ranked: number; // genuine pre-token protocols on the board
}

export interface Radar {
  as_of: string;
  floor_usd: number;
  scanned: number;
  pre_token: number; // genuine pre-token protocols ranked (== accounting.ranked)
  trading_count: number;
  accounting: Accounting;
  watchlist_total: number;
  watchlist_covered: number;
  global_median: number;
  categories: CategoryStat[];
  rows: BoardRow[];
  live_top: LiveRow[];
  live_by_category: Record<string, LiveRow[]>;
  health: ModelHealth;
  evidence: Evidence;
}

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot: protocols and watchlist must be arrays');
  }
  return raw;
}

function recordsNoToken(p: Protocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

function bySlug(a: { slug: string }, b: { slug: string }): number {
  return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
}

function median(sorted: number[]): number {
  const n = sorted.length;
  const mid = Math.floor(n / 2);
  return n % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function round4(x: number): number {
  return Math.round(x * 10000) / 10000;
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

function dayNumber(iso: string): number {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return Date.UTC(y, m - 1, d) / 86400000;
}

// ------------------------------------------------------------- adjustments

function momentumAdj(change7d: number | null): number {
  if (change7d === null) return 1;
  // Asymmetric tanh: gains can add up to +25%, losses take at most -15%.
  return change7d >= 0
    ? 1 + 0.25 * Math.tanh(change7d / 30)
    : 1 + 0.15 * Math.tanh(change7d / 20);
}

function ageAdj(ageDays: number | null): number {
  if (ageDays === null) return 1;
  const years = Math.max(0, ageDays) / 365;
  return 1 + 0.12 * (1 - Math.exp(-years / 1.5));
}

function chainAdj(chainCount: number): number {
  return 1 + Math.min(Math.max(chainCount - 1, 0), 5) * 0.015;
}

// ------------------------------------------------- size curve (Huber fit)

// A labelled peer: a traded protocol reporting both a market cap and
// TVL. These are the only snapshot rows with a value outcome, so they
// fit the size curve, fit the peer-odds model, and form the
// leave-one-out backtest sample.
interface LabelledPeer {
  p: Protocol;
  logTvl: number;
  logMcap: number;
  ratio: number;
  ageDays: number | null;
}

function olsLine(xs: number[], ys: number[]): { a: number; b: number } {
  const n = xs.length;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += xs[i]!;
    my += ys[i]!;
  }
  mx /= n;
  my /= n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) * (xs[i]! - mx);
  }
  const b = den === 0 ? 0 : num / den;
  return { a: my - b * mx, b };
}

// Huber regression by iteratively reweighted least squares: residuals
// past 1.345 robust sigmas (MAD scale) are downweighted, so a handful
// of extreme market caps cannot bend the size curve. Fixed iteration
// count and no randomness: the fit is byte-for-byte reproducible.
function huberLine(xs: number[], ys: number[]): { a: number; b: number } {
  let { a, b } = olsLine(xs, ys);
  const n = xs.length;
  for (let iter = 0; iter < 30; iter++) {
    const res = ys.map((y, i) => y - (a + b * xs[i]!));
    const med = median(res.slice().sort((x, y) => x - y));
    const mad = median(res.map((r) => Math.abs(r - med)).sort((x, y) => x - y));
    const scale = 1.4826 * mad || 1;
    const cut = 1.345 * scale;
    let sw = 0;
    let mx = 0;
    let my = 0;
    const w = res.map((r) => (Math.abs(r) <= cut ? 1 : cut / Math.abs(r)));
    for (let i = 0; i < n; i++) {
      sw += w[i]!;
      mx += w[i]! * xs[i]!;
      my += w[i]! * ys[i]!;
    }
    mx /= sw;
    my /= sw;
    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i++) {
      num += w[i]! * (xs[i]! - mx) * (ys[i]! - my);
      den += w[i]! * (xs[i]! - mx) * (xs[i]! - mx);
    }
    b = den === 0 ? b : num / den;
    a = my - b * mx;
  }
  return { a, b };
}

interface SizeCurveFit {
  a: number;
  b: number;
  offsetByCategory: Map<string, number>; // shrunk median log residual per category
  labelledByCategory: Map<string, number>;
}

const OFFSET_SHRINK = 5; // default offset weight n/(n+5); the grid search below may pick another shrink

function fitSizeCurve(peers: LabelledPeer[], shrink: number = OFFSET_SHRINK): SizeCurveFit {
  const { a, b } = huberLine(
    peers.map((q) => q.logTvl),
    peers.map((q) => q.logMcap),
  );
  const residByCategory = new Map<string, number[]>();
  for (const q of peers) {
    const cat = q.p.category ?? 'Uncategorized';
    const list = residByCategory.get(cat) ?? [];
    list.push(q.logMcap - (a + b * q.logTvl));
    residByCategory.set(cat, list);
  }
  const offsetByCategory = new Map<string, number>();
  const labelledByCategory = new Map<string, number>();
  for (const [cat, list] of residByCategory) {
    const med = median(list.slice().sort((x, y) => x - y));
    offsetByCategory.set(cat, (med * list.length) / (list.length + shrink));
    labelledByCategory.set(cat, list.length);
  }
  return { a, b, offsetByCategory, labelledByCategory };
}

function sizeCurveBase(fit: SizeCurveFit, tvl: number): number {
  return Math.exp(fit.a + fit.b * Math.log(Math.max(tvl, 1)));
}

function categoryOffset(fit: SizeCurveFit, category: string): number {
  return Math.exp(fit.offsetByCategory.get(category) ?? 0);
}

// ----------------------------------------------------- launch-odds model

// Launch odds: the modelled chance that a protocol like this one
// records a token. The snapshot carries no launch timeline, so its
// only launch-frequency evidence is cross-sectional: among the
// non-product universe (traded protocols plus genuine pre-token
// protocols), which ones record a token? A ridge logistic model on
// snapshot figures only: log TVL, tracked age, chain breadth, 7-day
// momentum, the category's token-record rate, and a
// listing-date-unreported indicator (older protocols predate
// DefiLlama's tracking records, so the gap itself carries age
// information). Backward selection in buildRadar keeps only terms
// whose removal worsens leave-one-out Brier score.
const ODDS_TERMS = ['logtvl', 'age', 'chains', 'mom', 'catrate', 'missage'];

function oddsFeatureValues(p: Protocol, ageDays: number | null, catRate: number): number[] {
  const rate = clamp(catRate, 0.001, 0.999);
  return [
    Math.log(Math.max(p.tvl_usd, 1)) - Math.log(100_000_000),
    Math.log1p(Math.max(ageDays ?? 0, 0) / 365),
    Math.log1p(p.chains.length),
    Math.tanh((p.change_7d ?? 0) / 25),
    Math.log(rate / (1 - rate)),
    ageDays === null ? 1 : 0,
  ];
}

function designRow(terms: number[], features: number[]): number[] {
  return [1, ...terms.map((t) => features[t]!)];
}

// Gaussian elimination with partial pivoting for the small IRLS systems.
function solveLinear(a: number[][], b: number[]): number[] {
  const k = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < k; col++) {
    let piv = col;
    for (let r = col + 1; r < k; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[piv]![col]!)) piv = r;
    const tmp = m[col]!;
    m[col] = m[piv]!;
    m[piv] = tmp;
    const d = m[col]![col]! || 1e-12;
    for (let r = 0; r < k; r++) {
      if (r === col) continue;
      const f = m[r]![col]! / d;
      for (let c = col; c <= k; c++) m[r]![c]! -= f * m[col]![c]!;
    }
  }
  return m.map((row, i) => row[k]! / (row[i]! || 1e-12));
}

// Ridge logistic regression by IRLS: Newton steps on the penalised
// log-likelihood (ridge 1 on every coefficient except the intercept).
// Deterministic: fixed iteration cap and tolerance, warm starts only
// from other fits inside this program.
function fitLogisticIrls(x: number[][], y: number[], start?: number[]): number[] {
  const k = x[0]!.length;
  const w = start ? start.slice() : new Array<number>(k).fill(0);
  for (let iter = 0; iter < 30; iter++) {
    const g = new Array<number>(k).fill(0);
    const h: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
    for (let i = 0; i < x.length; i++) {
      let z = 0;
      for (let j = 0; j < k; j++) z += w[j]! * x[i]![j]!;
      const pr = 1 / (1 + Math.exp(-clamp(z, -30, 30)));
      const v = pr * (1 - pr) + 1e-9;
      const r = pr - y[i]!;
      for (let j = 0; j < k; j++) {
        g[j]! += r * x[i]![j]!;
        for (let m2 = 0; m2 < k; m2++) h[j]![m2]! += v * x[i]![j]! * x[i]![m2]!;
      }
    }
    for (let j = 1; j < k; j++) {
      g[j]! += w[j]!;
      h[j]![j]! += 1;
    }
    const step = solveLinear(h, g);
    let mx = 0;
    for (let j = 0; j < k; j++) {
      w[j]! -= step[j]!;
      mx = Math.max(mx, Math.abs(step[j]!));
    }
    if (mx < 1e-9) break;
  }
  return w;
}

function logisticProb(w: number[], features: number[]): number {
  let z = 0;
  for (let j = 0; j < w.length; j++) z += w[j]! * features[j]!;
  return 1 / (1 + Math.exp(-clamp(z, -30, 30)));
}

function brierOf(pred: number[], y: number[]): number {
  let s = 0;
  for (let i = 0; i < pred.length; i++) s += (pred[i]! - y[i]!) * (pred[i]! - y[i]!);
  return s / pred.length;
}

// AUC by direct pair counting (ties score a half).
function aucOf(scores: number[], labels: boolean[]): { auc: number; pos: number; neg: number } {
  const posScores: number[] = [];
  const negScores: number[] = [];
  scores.forEach((s, i) => (labels[i] ? posScores : negScores).push(s));
  let wins = 0;
  for (const p of posScores) {
    for (const q of negScores) wins += p > q ? 1 : p === q ? 0.5 : 0;
  }
  const denom = posScores.length * negScores.length;
  return { auc: denom === 0 ? 0.5 : wins / denom, pos: posScores.length, neg: negScores.length };
}

function spearmanOf(pred: number[], actual: number[]): number {
  const rankOf = (v: number[]): number[] => {
    const order = v.map((_, i) => i).sort((x, y) => v[x]! - v[y]! || x - y);
    const r = new Array<number>(v.length);
    order.forEach((idx, pos) => {
      r[idx] = pos;
    });
    return r;
  };
  const rp = rankOf(pred);
  const ra = rankOf(actual);
  const n = pred.length;
  let d2 = 0;
  for (let i = 0; i < n; i++) d2 += (rp[i]! - ra[i]!) * (rp[i]! - ra[i]!);
  return 1 - (6 * d2) / (n * (n * n - 1));
}

function backtestLine(pred: number[], actual: number[]): BacktestLine {
  const errs = pred.map((p, i) => Math.abs(Math.log(p / actual[i]!)));
  const within = (k: number): number =>
    pred.filter((p, i) => Math.max(p / actual[i]!, actual[i]! / p) <= k).length / pred.length;
  return {
    med_abs_log: round4(median(errs.slice().sort((x, y) => x - y))),
    within2_pct: round4(within(2)),
    within3_pct: round4(within(3)),
    spearman: round4(spearmanOf(pred, actual)),
  };
}

// Deterministic PRNG for the bootstrap (Numerical Recipes LCG): the
// same seed every run, so two runs write identical bytes.
function lcg(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const PRODUCT_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);
const VERSION_TAIL = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_HEADS = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

// Why a no-token protocol is a wrapped/staked/bridged/exchange product
// of a token that already trades (mirrors the snapshot watchlist's
// rule), or null when it is a genuine pre-token protocol. Reasons are
// mutually exclusive in this priority order, so the published
// accounting adds up: product category, version marker, wrapped/staked
// name, exchange name.
function productReason(p: Protocol): string | null {
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return 'category';
  if (VERSION_TAIL.test(p.name)) return 'version';
  if (WRAPPED_WORD.test(p.name)) return 'wrapped';
  const lower = p.name.toLowerCase();
  return EXCHANGE_HEADS.some((head) => lower.startsWith(head.toLowerCase())) ? 'exchange' : null;
}

function isTradedProduct(p: Protocol): boolean {
  return productReason(p) !== null;
}

// ------------------------------------------------------------- farm plans

function slugHash(slug: string): number {
  let h = 2166136261;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pick(variants: string[], h: number, salt: number): string {
  return variants[(h >>> salt) % variants.length]!;
}

function gasUsd(chain: string): string {
  if (chain === 'Ethereum') return '$8-$25';
  if (chain === 'Solana') return 'under $0.01';
  if (chain === 'Bitcoin') return '$1-$4';
  return '$0.05-$0.60';
}

// Capital scaled to the protocol's own TVL band: deeper protocols justify
// a larger working position, thin ones stay small so the plan never asks
// for money the venue cannot absorb.
interface Tier {
  lo: number;
  hi: number;
  test: number;
  gasLo: number;
  gasHi: number;
}

function capitalTier(tvl: number): Tier {
  if (tvl >= 1_000_000_000) return { lo: 750, hi: 2500, test: 25, gasLo: 3, gasHi: 12 };
  if (tvl >= 300_000_000) return { lo: 400, hi: 1500, test: 25, gasLo: 2, gasHi: 8 };
  if (tvl >= 100_000_000) return { lo: 200, hi: 800, test: 15, gasLo: 1, gasHi: 6 };
  if (tvl >= 50_000_000) return { lo: 100, hi: 500, test: 15, gasLo: 1, gasHi: 5 };
  if (tvl >= 20_000_000) return { lo: 50, hi: 250, test: 10, gasLo: 1, gasHi: 3 };
  return { lo: 25, hi: 150, test: 10, gasLo: 1, gasHi: 2 };
}

function money(n: number): string {
  return `$${Math.round(n / 5) * 5}`;
}

// A per-protocol amount inside [lo, hi], rounded to $5 so plans read like
// amounts a person would actually send.
function amountIn(lo: number, hi: number, h: number, salt: number): number {
  const span = Math.max(0, hi - lo);
  const raw = lo + ((h >>> salt) % 101) / 100 * span;
  return Math.max(5, Math.round(raw / 5) * 5);
}

type Family = 'dex' | 'lending' | 'perps' | 'bridge' | 'yield' | 'staking' | 'nft' | 'cdp' | 'other';

function familyOf(category: string | null): Family {
  switch (category) {
    case 'Dexs':
      return 'dex';
    case 'Lending':
    case 'Uncollateralized Lending':
    case 'Collateral Markets':
    case 'Collateral Management':
      return 'lending';
    case 'Derivatives':
    case 'Options':
    case 'Options Vault':
    case 'Synthetics':
    case 'Interest Rate Derivatives':
    case 'Basis Trading':
    case 'Prediction Market':
      return 'perps';
    case 'Bridge':
    case 'Canonical Bridge':
    case 'Cross Chain Bridge':
      return 'bridge';
    case 'Yield':
    case 'Yield Aggregator':
    case 'Farm':
    case 'Leveraged Farming':
    case 'Liquidity Manager':
    case 'Risk Curators':
    case 'Onchain Capital Allocator':
      return 'yield';
    case 'Liquid Staking':
    case 'Liquid Restaking':
    case 'Restaking':
    case 'Restaked BTC':
    case 'Staking Pool':
    case 'Anchor BTC':
    case 'Decentralized BTC':
      return 'staking';
    case 'NFT Marketplace':
    case 'OTC Marketplace':
      return 'nft';
    case 'CDP':
    case 'CDP Manager':
    case 'Stablecoin Issuer':
    case 'Algo-Stables':
    case 'Dual-Token Stablecoin':
    case 'Reserve Currency':
      return 'cdp';
    default:
      return 'other';
  }
}

// Numeric working parameters per family, derived from the tier and a
// per-protocol hash so two protocols in one category still get different
// sizes, splits and thresholds.
interface PlanNums {
  core: number; // main position dollars
  second: number; // second-surface dollars
  test: number;
  weeklyGas: string;
  gasTotal: number; // weekly gas midpoint x weeks
  budget: number; // whole-plan dollar cap
  weeks: number;
  minutes: number;
  // family parameters (only the family's own are used)
  splitA: number; // percent into leg A
  rangePct: number; // dex range half-width / generic percent
  ltv: number; // lending borrow percent
  health: string; // lending health-factor target
  tradeSize: number; // perps dollars per trade
  levCap: number;
  trades: number;
  ramp: [number, number, number]; // bridge transfer sizes
  ratio: number; // cdp collateral percent
  itemCap: number; // nft max item dollars
}

function planNums(p: Protocol, h: number): PlanNums {
  const t = capitalTier(p.tvl_usd);
  const core = amountIn(t.lo, t.hi, h, 2);
  const second = Math.max(10, Math.round(core * 0.2 / 5) * 5);
  const weeks = 8 + (h % 5); // 8-12 week horizon
  const minutes = 15 + (h % 4) * 5; // 15-30 minutes per session
  const gasMid = (t.gasLo + t.gasHi) / 2;
  const budget = Math.round((core + second + gasMid * weeks + t.test) / 10) * 10;
  return {
    core,
    second,
    test: t.test,
    weeklyGas: `$${t.gasLo}-$${t.gasHi}`,
    gasTotal: Math.round(gasMid * weeks / 5) * 5,
    budget,
    weeks,
    minutes,
    splitA: 60 + (h % 3) * 5, // 60/65/70
    rangePct: 8 + (h % 4) * 2, // +/-8..14%
    ltv: 30 + (h % 3) * 5, // 30/35/40
    health: (1.7 + (h % 3) * 0.15).toFixed(2),
    tradeSize: Math.max(10, Math.round(core * 0.08 / 5) * 5),
    levCap: 2 + (h % 2), // 2x or 3x
    trades: 3 + (h % 2), // 3-4 trades a week
    ramp: [
      Math.max(20, Math.round(core * 0.15 / 5) * 5),
      Math.max(40, Math.round(core * 0.4 / 5) * 5),
      Math.max(60, Math.round(core * 0.8 / 5) * 5),
    ],
    ratio: 210 + (h % 3) * 20, // 210/230/250%
    itemCap: Math.max(15, Math.round(core * 0.12 / 5) * 5),
  };
}

interface Playbook {
  core: ((n: PlanNums) => string)[];
  weekly: ((n: PlanNums) => string)[];
  second: ((n: PlanNums) => string)[];
  risk: ((n: PlanNums) => string)[];
  exit: ((n: PlanNums) => string)[];
  mainRisk: string;
}

const PLAYBOOKS: Record<Family, Playbook> = {
  dex: {
    core: [
      (n) => `add ${money(n.core)} of liquidity split ${n.splitA}/${100 - n.splitA}: ${money(n.core * n.splitA / 100)} into the deepest stablecoin pool and ${money(n.core * (100 - n.splitA) / 100)} into the main volatile pair, set a concentrated range about ±${n.rangePct}% around spot, and route 3-5 real swaps a week through the venue`,
      (n) => `provide ${money(n.core)} to the highest-volume pool in a ±${n.rangePct}% range, then swap through the venue twice a week (about ${money(n.tradeSize)} a swap) so the account shows both LP and trader activity`,
      (n) => `open two LP positions totalling ${money(n.core)}: ${money(n.core * n.splitA / 100)} in a stable pair for steady fees and ${money(n.core * (100 - n.splitA) / 100)} in the busiest volatile pair inside a ±${n.rangePct}% range, and trade ${n.trades} small swaps a week`,
    ],
    weekly: [
      (n) => `collect accrued fees, check whether price still sits inside the ±${n.rangePct}% range, and re-centre only after 3 straight days outside it (one transaction, about 10 minutes)`,
      (n) => `compare both pools' APR against last week, harvest fees, and move at most ${money(n.second)} between pools if one APR halves (15 minutes)`,
      (n) => `review impermanent loss on the volatile leg against holding; if the leg drifts past 40% of the ${money(n.core)} position, trim it back toward ${100 - n.splitA}% (15 minutes)`,
    ],
    second: [
      (n) => `open a second LP position of ${money(n.second)} in a different pool family (for example a long-tail pair) so usage is not one pool deep`,
      (n) => `place one ${money(n.tradeSize)} limit order through the venue's limit or aggregator feature and leave it working for a week, covering more of the product surface for about 10 minutes of setup`,
      (n) => `add ${money(n.second)} to a third pool on a different fee tier, then leave it untouched for 3 weeks so the account shows patience as well as size`,
    ],
    risk: [
      (n) => `impermanent loss on the volatile pair: keep that leg under ${100 - n.splitA + 5}% of the position and exit it if pool APR halves for two straight weeks; a full exit costs about 20 minutes plus two transactions`,
      (n) => `range drift turning the LP into a one-sided bet: pull the volatile leg if it grows past 40% of the ${money(n.core)} deposit, and never widen the range in a falling market just to stay in range`,
      (n) => `thin-pool slippage on exit: before adding, simulate selling the full LP share; if price impact tops 1%, halve the volatile leg to ${money(n.core * (100 - n.splitA) / 200)}`,
    ],
    exit: [
      (n) => `leave the volatile leg within 24 hours if its pool TVL falls 30% in 7 days or the pair trades outside the ±${n.rangePct}% range for 5 straight days; a full exit is 2 transactions and about 20 minutes, costing at most one ${n.weeklyGas} gas week, and re-entry waits for 2 flat weeks`,
      (n) => `exit both pools within 48 hours if total pool TVL drops 40% from your entry week or fees fall under ${money(n.test / 2)} a week on the ${money(n.core)} position; budget one ${n.weeklyGas} gas week for the two exit transactions`,
      (n) => `pull the volatile leg the same day if impermanent loss passes 8% of the ${money(n.core * (100 - n.splitA) / 100)} leg or the pool's 7-day volume halves; keep the stable leg only while its APR stays above 3%`,
    ],
    mainRisk: 'impermanent loss on the volatile leg',
  },
  lending: {
    core: [
      (n) => `supply ${money(n.core)} of a stablecoin to the largest market, borrow ${money(n.core * n.ltv / 100)} against it (${n.ltv}% loan-to-value), repay after two weeks, and borrow again so both sides of the book see a full credit cycle`,
      (n) => `supply ${money(n.core)} of collateral, borrow at a conservative ${n.ltv}% loan-to-value, repay half in week 3, then re-borrow in week 5 so the account shows supply, borrow and repayment history`,
      (n) => `split ${money(n.core)} across two supply markets (${money(n.core * n.splitA / 100)} stablecoin, ${money(n.core * (100 - n.splitA) / 100)} a liquid-staking token), borrow ${money(n.core * n.ltv / 200)} against the stablecoin leg, and repay it inside 14 days`,
    ],
    weekly: [
      (n) => `check the health factor and top up collateral before it drops under ${n.health}; a top-up is one transaction and about 10 minutes`,
      (n) => `review supply and borrow rates and the health factor; repay ${money(n.test)} of the borrow if the borrow rate rose more than 3 points since last week (10 minutes)`,
      (n) => `confirm the health factor stays above ${n.health} and that supply APY still beats the borrow rate; log both numbers in a note (5 minutes)`,
    ],
    second: [
      (n) => `supply ${money(n.second)} of a second asset type (for example a liquid-staking token) to a different market so the account is not single-market`,
      (n) => `run one small ${money(n.test)} borrow-and-repay cycle on a second market inside a single week, so both markets show activity for about 20 minutes of work`,
      (n) => `move ${money(n.second)} of supply into the protocol's newer market (if one launched) and leave it for 3 weeks, covering the product's growth surface`,
    ],
    risk: [
      (n) => `liquidation if collateral falls fast: keep the health factor above ${n.health}, set a price alert (5 minutes to configure, $0 to run), and hold ${money(n.second)} outside the protocol ready to top up within an hour`,
      (n) => `rate spikes making the borrow leg expensive: repay in full if borrow APY beats supply APY by 8 points for a week; the repay is one transaction and about 10 minutes`,
      (n) => `oracle or market-freeze risk: never borrow against an asset whose market shows under $1M of available liquidity, and keep the borrow at or under ${n.ltv}% even if the UI allows more`,
    ],
    exit: [
      (n) => `repay the whole borrow within 1 hour if the health factor drops under 1.25 or collateral falls 15% in a day; closing the position costs 2 transactions and about 15 minutes, and the ${money(n.second)} reserve covers the top-up if you act before 1.10`,
      (n) => `exit supply and borrow together within 48 hours if market utilization tops 95% for 3 straight days (withdrawals may queue) or the protocol pauses a market; never leave the ${money(n.core * n.ltv / 100)} borrow open against a paused collateral market`,
      (n) => `close the borrow leg the same day if borrow APY exceeds supply APY by 10 points or the health factor cannot be held above ${n.health} with one ${money(n.second)} top-up; a full close is 2 transactions inside 20 minutes`,
    ],
    mainRisk: 'liquidation of the borrow leg',
  },
  perps: {
    core: [
      (n) => `fund margin with ${money(n.core)} and trade the most liquid pair at ${money(n.tradeSize)} a trade, ${n.trades} trades a week, leverage at or under ${n.levCap}x, alternating long and short across separate weeks; add ${money(n.second)} to the venue liquidity pool if one exists`,
      (n) => `open small fully-margined positions of ${money(n.tradeSize)} in both directions over separate weeks (${n.trades} trades a week, max ${n.levCap}x), and deposit ${money(n.second)} into the venue liquidity pool if it runs one`,
      (n) => `trade only the two deepest pairs: ${money(n.tradeSize)} a trade, ${n.trades} times a week, closing every position the same day for the first two weeks so the account builds volume without overnight risk`,
    ],
    weekly: [
      (n) => `close or roll every open position and review the week's fills; never leave a leveraged position unattended over a weekend (20 minutes)`,
      (n) => `check funding rates and open interest, flatten before major data releases, and log total volume traded against the ${money(n.core)} margin (15 minutes)`,
      (n) => `review slippage on the week's ${n.trades} trades; drop any pair where a ${money(n.tradeSize)} order moved price more than 0.3% (15 minutes)`,
    ],
    second: [
      (n) => `trade a second pair (for example an index or FX pair if listed) at half size, ${money(n.tradeSize / 2)} a trade, so activity spans the book`,
      (n) => `use the venue's limit-order and TP/SL flow once with a ${money(n.tradeSize)} order and let it fill or expire over 3 days, covering the full trading surface for about 10 minutes`,
      (n) => `deposit ${money(n.second)} into the margin liquidity pool for 3 weeks if one exists; if none does, add a third traded pair at ${money(n.tradeSize / 2)} a trade instead`,
    ],
    risk: [
      (n) => `liquidation and funding flips: cap leverage at ${n.levCap}x, size each trade under 5% of the ${money(n.core)} margin, and stop trading for the week after two losing trades in a row`,
      (n) => `thin books and slippage on exit: trade only pairs where a ${money(n.tradeSize)} order moves price under 0.3%, and never market-close into a funding spike`,
      (n) => `venue and custody risk: withdraw profits weekly so the balance never exceeds ${money(n.core * 1.2)}, and keep the final withdrawal test non-negotiable`,
    ],
    exit: [
      (n) => `flatten every position within 1 hour if margin equity falls 20% from the ${money(n.core)} start or funding flips against you by more than 0.1% per 8 hours twice running; closing costs about 15 minutes and the week's ${n.weeklyGas} gas budget`,
      (n) => `stop trading for 7 days after 3 losing trades in a week or a single loss over ${money(n.tradeSize * 0.5)}; resume only at half size, ${money(n.tradeSize / 2)} a trade, and withdraw the margin if the venue halts withdrawals for over 24 hours`,
      (n) => `close and withdraw within 48 hours if open interest on your pairs falls 40% in a week or spreads widen past 0.5% on a ${money(n.tradeSize)} order; a full exit is 2 transactions and about 20 minutes`,
    ],
    mainRisk: 'liquidation and funding flips',
  },
  bridge: {
    core: [
      (n) => `bridge on a ramp, not in one shot: ${money(n.ramp[0])} on the main route in week 1, ${money(n.ramp[1])} in week 2, ${money(n.ramp[2])} in week 4, using the funds on the destination chain for a week between crossings so both directions register`,
      (n) => `make one transfer on each of the two busiest routes (${money(n.ramp[1])} and ${money(n.ramp[0])}), a few days apart, then a ${money(n.ramp[2])} return crossing in week 3 instead of a single round trip in one sitting`,
      (n) => `cross the main route with ${money(n.ramp[1])}, keep the funds active on the destination chain for 7 days, bridge back ${money(n.ramp[0])}, and repeat the pair once at ${money(n.ramp[2])} in week 5`,
    ],
    weekly: [
      (n) => `make one small transfer of about ${money(n.ramp[0] / 2)} on a rotating route so activity spreads across weeks, not one day (10 minutes plus the route fee)`,
      (n) => `check route fees and completion times on the two main routes, then run one ${money(n.ramp[0] / 2)} transfer on the cheaper healthy route (10 minutes)`,
      (n) => `record each route's fee and settlement time in a note and pick next week's route from the data, keeping one transfer a week (15 minutes)`,
    ],
    second: [
      (n) => `bridge ${money(n.ramp[0] / 2)} to a third chain the protocol supports, even at small size, so the account covers more of the route map`,
      (n) => `use the bridge aggregator or fast-withdrawal option once for ${money(n.ramp[0])} and note the fee difference against the standard route (15 minutes)`,
      (n) => `send one ${money(n.ramp[0] / 2)} transfer in the reverse direction of your usual route, so the account shows both directions on two route pairs`,
    ],
    risk: [
      (n) => `bridge contract and relayer risk: never bridge more than you can leave stranded for 7 days, and split any transfer over ${money(n.ramp[2])} into two crossings a day apart`,
      (n) => `stuck transfers during congestion: keep transaction hashes and support links saved, avoid bridging in the hour after a chain upgrade, and never send the ${money(n.ramp[2])} leg until the ${money(n.ramp[1])} leg has settled`,
      (n) => `route deprecation: check the protocol's status page before each crossing (2 minutes); if a route is paused, wait rather than routing through an unofficial wrapper`,
    ],
    exit: [
      (n) => `stop all crossings within 24 hours if a transfer stays unsettled past 6 hours or the route fee triples against your logged baseline; bridge funds back only when the route shows 3 clean settlements in a row, budgeting 20 minutes and one ${n.weeklyGas} fee week per crossing`,
      (n) => `abandon the route for the rest of the ${n.weeks} weeks if 2 transfers in a row take over 2 hours or a relayer outage is announced; keep at most ${money(n.ramp[1])} stranded on the destination chain and wait for the official fix`,
      (n) => `halt the ramp if the bridge's locked value falls 30% in 7 days: cancel the ${money(n.ramp[2])} leg, bridge back in ${money(n.ramp[0])} pieces over 3 days, and re-check the status page (2 minutes) before each piece`,
    ],
    mainRisk: 'stuck or stranded transfers',
  },
  yield: {
    core: [
      (n) => `deposit ${money(n.core)} into the flagship vault, let rewards auto-compound, and add a second deposit of ${money(n.second)} in week 3 so the account shows duration, not a single touch`,
      (n) => `split ${money(n.core)} across two vaults (${money(n.core * n.splitA / 100)} flagship, ${money(n.core * (100 - n.splitA) / 100)} a smaller vault), then top up the better performer by ${money(n.second)} after a month`,
      (n) => `deposit ${money(n.core * n.splitA / 100)} into the flagship vault in week 1 and ${money(n.core * (100 - n.splitA) / 100)} into a second strategy in week 2, claiming rewards manually once in week 4 instead of auto-compounding`,
    ],
    weekly: [
      (n) => `review vault APY and any strategy change, and log where the ${money(n.core)} sits; act only if APY moved more than 5 points (10 minutes)`,
      (n) => `compare vault APY against plain lending rates and note any strategy swap; if the vault trails lending for 2 weeks, plan an exit (15 minutes)`,
      (n) => `check vault TVL and reward emissions; a TVL drop over 15% in a week triggers the risk review in step 5 (10 minutes)`,
    ],
    second: [
      (n) => `deposit ${money(n.second)} into a second strategy family (for example a stablecoin vault beside a volatile one) and leave it for at least 3 weeks`,
      (n) => `claim rewards and manually redeposit them once (about ${money(n.test)} of rewards is enough) instead of auto-compounding, so a claim transaction also registers (10 minutes)`,
      (n) => `open the protocol's newest vault with ${money(n.second)} in week 3 and hold it alongside the flagship position for the rest of the plan`,
    ],
    risk: [
      (n) => `strategy or depeg risk inside the vault: keep the split across two vaults once the position passes ${money(n.core * 0.8)}, and exit if vault TVL drops 25% in a week; a full exit is two transactions and about 20 minutes`,
      (n) => `yield sourced from incentives that can end without notice: treat any APY above 20% as temporary, re-underwrite monthly, and never add the ${money(n.second)} top-up while APY is falling`,
      (n) => `vault contract risk on a young strategy: keep the first deposit at ${money(n.core * n.splitA / 100)} until 4 clean weeks pass, then add the rest`,
    ],
    exit: [
      (n) => `withdraw everything within 24 hours if the vault's underlying asset trades 2% under par for 6 hours or vault TVL falls 25% in 7 days; a full exit is 2 transactions and about 20 minutes, inside one ${n.weeklyGas} gas week`,
      (n) => `exit within 48 hours if the vault swaps strategy without a 3-day notice, pauses withdrawals once, or APY drops under half the plain lending rate for 2 straight weeks; redeploy only after 2 stable weeks`,
      (n) => `pull the ${money(n.core * (100 - n.splitA) / 100)} second-vault leg the same day if its APY falls 10 points in a week or its TVL halves; keep the flagship leg only while withdrawals settle inside 1 hour`,
    ],
    mainRisk: 'strategy failure or depeg inside the vault',
  },
  staking: {
    core: [
      (n) => `stake ${money(n.core)} through the protocol in two tranches (${money(n.core * n.splitA / 100)} now, ${money(n.core * (100 - n.splitA) / 100)} in week 3), restake rewards at least twice, and use the receipt token in one partner protocol if supported`,
      (n) => `stake a first tranche of ${money(n.core * n.splitA / 100)}, restake rewards on a fixed weekly day, put the receipt token to work in one partner pool, and add ${money(n.core * (100 - n.splitA) / 100)} in week 4`,
      (n) => `stake ${money(n.core)} and split the receipt token: ${n.splitA}% stays idle earning the base rate, ${100 - n.splitA}% goes into one partner pool, with rewards restaked every week`,
    ],
    weekly: [
      (n) => `check validator or pool performance and restake rewards on a fixed day; skip restaking while rewards are under ${money(n.test / 2)} so gas stays under 5% of the reward (10 minutes)`,
      (n) => `compare the staking APR against direct staking and confirm the receipt token still trades within 1% of par; log both numbers (10 minutes)`,
      (n) => `confirm no slashing or downtime events hit your validator set this week, and restake rewards if they top ${money(n.test / 2)} (15 minutes)`,
    ],
    second: [
      (n) => `stake a second supported asset with ${money(n.second)}, or add a third tranche, so the account shows repeat commitment rather than one deposit`,
      (n) => `use ${money(n.second)} of the receipt token as collateral or LP in one partner protocol and leave it for 3 weeks`,
      (n) => `delegate a small ${money(n.test)} test stake to a second validator or pool for two weeks, then consolidate to whichever performed better (20 minutes)`,
    ],
    risk: [
      (n) => `slashing and lock-up risk: confirm the unbonding period before staking and never stake funds needed inside that window plus 7 days; the ${money(n.core * (100 - n.splitA) / 100)} second tranche waits until the first rewards land cleanly`,
      (n) => `receipt-token depeg against the underlying: exit the partner-pool leg if the receipt trades 2% under par for 3 days, and never lever the receipt token`,
      (n) => `validator concentration: if one validator holds over 20% of the protocol's stake, split the ${money(n.core)} across two pools instead of one`,
    ],
    exit: [
      (n) => `start unbonding within 24 hours if the receipt token trades 3% under par for 2 days or a slashing event hits your validator set; unbonding takes the protocol's stated window plus about 15 minutes of transactions, so start it before you need the ${money(n.core)}`,
      (n) => `exit the partner-pool leg the same day if the receipt token depegs past 2% or the pool's TVL falls 30% in a week, moving the ${money(n.second)} leg back to plain staking inside 20 minutes; keep the base stake only while the receipt holds within 1% of par for 7 straight days`,
      (n) => `unstake in full if staking APR falls under half the direct-staking rate for 3 straight weeks or one validator passes 25% of protocol stake; budget 2 transactions, 20 minutes and one ${n.weeklyGas} gas week, then wait out the unbonding window`,
    ],
    mainRisk: 'slashing and receipt-token depeg',
  },
  nft: {
    core: [
      (n) => `buy one item at or under ${money(n.itemCap)} from an active collection, list it within a week, and complete at least one real sale or accepted offer so the account is a trader, not a window shopper; keep total exposure under ${money(n.core)}`,
      (n) => `place bids capped at ${money(n.itemCap)} on two active collections, win one small item, and relist it within 10 days so both buy and sell sides register`,
      (n) => `buy two items at or under ${money(n.itemCap / 2)} each in different collections, list both, and accept the first reasonable offer on one so a completed sale exists inside ${money(n.core)} of budget`,
    ],
    weekly: [
      (n) => `check floor prices and your listings, refresh one listing, and place one fresh bid capped at ${money(n.itemCap)} (20 minutes)`,
      (n) => `review collection volume, adjust one listing price by at most 10%, and keep every bid inside the ${money(n.itemCap)} cap (15 minutes)`,
      (n) => `sweep your watchlist for items under ${money(n.itemCap)} with real 7-day volume; bid on at most one and log the floor trend (20 minutes)`,
    ],
    second: [
      (n) => `trade in a second collection or category (for example gaming items beside art) with a ${money(n.itemCap / 2)} cap, keeping total exposure under ${money(n.core)}`,
      (n) => `use the marketplace offer or auction feature once with a ${money(n.itemCap / 2)} bid instead of only instant buys, and let it run its full duration`,
      (n) => `list one item with the marketplace's bundle or trait-filter tools so the account uses the selling surface, not only buying (15 minutes)`,
    ],
    risk: [
      (n) => `illiquidity and wash-traded floors: cap any single item at ${money(n.itemCap)} (about 12% of budget) and assume exit takes days, not minutes; never chase a floor that rose on under 10 sales a week`,
      (n) => `fake collections and phishing listings: buy only through the verified collection page and double-check contract addresses before signing (5 minutes, $0)`,
      (n) => `royalty and fee changes mid-hold: recheck the marketplace fee before relisting, and price the exit so fees stay under 5% of the ${money(n.itemCap)} item value`,
    ],
    exit: [
      (n) => `cut the listing price 10% every 3 days if the item draws no bid in 7 days, and accept any offer within 15% of your ${money(n.itemCap)} cost after 14 days; a stuck item is worse than a small loss inside the ${money(n.core)} budget`,
      (n) => `exit the collection within 7 days if its 7-day volume falls 60% or the floor drops 30% on under 10 sales; delist, relist at the new floor minus 5%, and budget 20 minutes and at most ${money(n.test / 2)} in fees per item`,
      (n) => `stop buying and sell down if marketplace fees rise past 7.5% of the ${money(n.itemCap)} item cap or the collection's verified badge is removed; finish the plan holding cash, not items, by week ${n.weeks}`,
    ],
    mainRisk: 'illiquidity at exit',
  },
  cdp: {
    core: [
      (n) => `lock ${money(n.core)} of collateral, mint the stablecoin at a ${n.ratio}% collateral ratio (about ${money(n.core * 100 / n.ratio)} minted), use it in one partner protocol for two weeks, then repay part of the debt to show the full cycle`,
      (n) => `open a CDP with ${money(n.core)} above ${n.ratio}% collateralisation, spend the minted ${money(n.core * 100 / n.ratio)} in a partner pool for two weeks, then repay and remint once at the same ratio`,
      (n) => `lock ${money(n.core * n.splitA / 100)} and mint at ${n.ratio}%, hold the stablecoin in a partner savings product for 14 days, repay half, and keep the CDP open for the rest of the plan`,
    ],
    weekly: [
      (n) => `check the collateral ratio and the stablecoin peg; top up ${money(n.test)} of collateral if the ratio slides under ${n.ratio - 20}% (10 minutes)`,
      (n) => `watch the peg and your ratio, and repay ${money(n.test)} of debt if the peg trades under $0.995 for two days (10 minutes)`,
      (n) => `confirm the ratio stays above ${n.ratio - 20}% and log the peg's 7-day range; act only on a break, not on noise (5 minutes)`,
    ],
    second: [
      (n) => `open a second, smaller CDP with ${money(n.second)} of a different collateral type if supported, minted at the same ${n.ratio}% ratio`,
      (n) => `hold ${money(n.second)} of the minted stablecoin in a partner savings or LP product for two weeks before repaying, so usage spans two protocols`,
      (n) => `repay the full debt once in week 4 and remint at ${n.ratio}% a week later, showing the complete open-close-reopen cycle for about 30 minutes of work`,
    ],
    risk: [
      (n) => `peg loss and liquidation: hold a ${money(n.second)} reserve outside the CDP to top up collateral within an hour if the ratio slides toward ${n.ratio - 30}%`,
      (n) => `governance changing collateral parameters mid-flight: exit if the liquidation ratio is raised or the peg trades under $0.98 for 48 hours; a full close is two transactions and about 20 minutes`,
      (n) => `collateral price gaps: never run the ratio under ${n.ratio - 20}%, and set a price alert 15% above your liquidation price (5 minutes, $0 to run)`,
    ],
    exit: [
      (n) => `repay the full debt within 1 hour if the collateral ratio falls under ${n.ratio - 40}% or collateral drops 12% in a day; closing costs 2 transactions and about 15 minutes, and the ${money(n.second)} reserve covers a top-up if you act above ${n.ratio - 25}%`,
      (n) => `close the CDP within 24 hours if the stablecoin trades under $0.98 for 24 hours or governance raises the liquidation ratio; withdraw collateral only after the debt shows zero, budgeting 20 minutes end to end`,
      (n) => `exit if the peg breaks $0.97 at any print or the ratio cannot be held above ${n.ratio - 20}% with one ${money(n.second)} top-up; never remint until the peg holds $0.995-$1.005 for 7 straight days`,
    ],
    mainRisk: 'peg loss and liquidation',
  },
  other: {
    core: [
      (n) => `use the core product the way a real user would with ${money(n.core)}: complete the main flow end to end, then return on separate days so the account shows repeated genuine usage rather than one touch`,
      (n) => `complete the main user flow with a ${money(n.test)} test first, then repeat it at ${money(n.core)} on a different day, and a third time a week later at the same size`,
      (n) => `put ${money(n.core * n.splitA / 100)} through the core flow in week 1 and ${money(n.core * (100 - n.splitA) / 100)} in week 3, using the product's main feature each time rather than a side quest`,
    ],
    weekly: [
      (n) => `repeat the core action at ${money(n.test)}-${money(n.second)} scale and check for new features, quests or campaigns (15 minutes)`,
      (n) => `check in, repeat the core action, and note any new feature or campaign; keep weekly spend inside the ${n.weeklyGas} gas budget (15 minutes)`,
      (n) => `review what changed in the product this week and run the core flow once at ${money(n.second)} scale (20 minutes)`,
    ],
    second: [
      (n) => `use a second product surface (a different feature, market or chain) with ${money(n.second)} so usage is not one button deep`,
      (n) => `complete one optional flow the protocol offers, such as a free quest or a settings action, and log what it cost in time (about 15 minutes, $0 in fees if it is free)`,
      (n) => `repeat the core flow on a second chain or market the protocol supports with ${money(n.second)}, mirroring the main position at small size`,
    ],
    risk: [
      (n) => `smart-contract risk on a young protocol: start at the ${money(n.test)} test size and only scale toward ${money(n.core)} after 4 clean weeks with no incident reports`,
      (n) => `thin documentation and shifting rules: keep the position at or under ${money(n.core)} until the protocol publishes audits or a security page you can verify in 15 minutes of reading`,
      (n) => `incentive programs ending without notice: treat any reward as a bonus, never as the reason to hold, and recheck the program terms monthly (10 minutes)`,
    ],
    exit: [
      (n) => `withdraw everything within 24 hours if the protocol reports an exploit, pauses withdrawals once, or its TVL falls 40% in 7 days; a full exit is 2 transactions and about 20 minutes, and re-entry waits for a public post-mortem plus 2 clean weeks`,
      (n) => `cut the position to the ${money(n.test)} test size within 48 hours if the team changes rules without 3 days of notice or the main flow breaks twice in a week; finish the ${n.weeks} weeks at test size rather than forcing the ${money(n.core)}`,
      (n) => `exit in full if no audit or security page appears by week 6 or the protocol's own channels go silent for 14 days; budget 20 minutes to unwind and keep the ${money(n.second)} second-surface spend unspent`,
    ],
    mainRisk: 'smart-contract failure',
  },
};

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

// Data-driven bends: the protocol's own 7-day move and tracked age change
// the plan's pacing, so the plan reflects the snapshot, not just the tier.
function momentumNote(p: Protocol, n: PlanNums): string {
  if (p.change_7d === null) {
    return ` The snapshot reports no 7-day change for this protocol, so keep the ${money(n.test)} test phase a full week before committing the rest.`;
  }
  if (p.change_7d <= -10) {
    return ` TVL fell ${Math.abs(p.change_7d).toFixed(1)}% in the last 7 days: halve the first tranche to ${money(n.core / 2)} and add the rest only after a flat or rising week.`;
  }
  if (p.change_7d >= 25) {
    return ` TVL jumped ${p.change_7d.toFixed(1)}% in 7 days: do not chase it — stage the ${money(n.core)} over two weeks in two equal tranches.`;
  }
  if (p.change_7d >= 10) {
    return ` TVL is up ${p.change_7d.toFixed(1)}% on the week: commit on the normal schedule, but keep the test transaction first.`;
  }
  return ` TVL moved ${p.change_7d > 0 ? '+' : ''}${p.change_7d.toFixed(1)}% in 7 days, inside the calm band: commit on the normal schedule.`;
}

function ageNote(ageDays: number | null, n: PlanNums): string {
  if (ageDays === null) return '';
  if (ageDays < 180) {
    return ` Tracked for only ${ageDays} days with no token recorded: stretch the test phase to two weeks at ${money(n.test)} before scaling.`;
  }
  if (ageDays >= 730) {
    return ` Tracked ${(ageDays / 365).toFixed(1)} years with no token recorded: the longer ${n.weeks}-week horizon is justified, but the weekly cadence still rules.`;
  }
  return '';
}

export interface FarmPlan {
  steps: string[];
  weeks: number;
  budget: number;
  weeklyMinutes: number;
  mainRisk: string;
}

function farmPlan(p: Protocol, ageDays: number | null, onWatchlist: boolean, launchOdds: number): FarmPlan {
  const book = PLAYBOOKS[familyOf(p.category)];
  const chains = p.chains.length > 0 ? p.chains : ['Ethereum'];
  const first = chains[0]!;
  const second = chains.length > 1 ? chains[1]! : null;
  const h = slugHash(p.slug);
  const n = planNums(p, h);
  const weekday = WEEKDAYS[h % WEEKDAYS.length]!;
  const chainPlan =
    second === null
      ? `work on ${first} (fees ${gasUsd(first)} per transaction)`
      : `start on ${first} (fees ${gasUsd(first)} per transaction) and mirror a smaller position on ${second} in week 3 (fees ${gasUsd(second)})`;
  const watchNote = onWatchlist
    ? ' On the 40-protocol watchlist (≥$50M TVL), so full tier size is justified.'
    : '';
  const oddsNote =
    launchOdds < 0.3
      ? ` Launch odds are low (${Math.round(launchOdds * 100)}%): hold the first tranche at the ${money(n.test)} test size until the week-3 recheck.`
      : launchOdds >= 0.7
        ? ` Launch odds are high (${Math.round(launchOdds * 100)}%): commit on schedule; the withdrawal test still gates any claim.`
        : '';
  const tvlFmt = '$' + String(p.tvl_usd).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const ownFigures = ` Sizing figures: TVL ${tvlFmt} on ${chains.length} chain${chains.length === 1 ? '' : 's'}, 7-day ${p.change_7d === null ? 'n/a' : `${p.change_7d > 0 ? '+' : ''}${p.change_7d.toFixed(1)}%`}, tracked ${ageDays === null ? 'pre-records' : `${ageDays} days`} with no token recorded.`;
  const steps = [
    `Set up a fresh wallet and fund it with ${money(n.core)} of working capital plus a ${money(n.test)} test amount and a gas buffer, then ${chainPlan}. Whole-plan budget cap: ${money(n.budget)} over ${n.weeks} weeks. Setup: about 30 minutes, under $5 in fees.${watchNote}${ownFigures}${oddsNote}`,
    `Core position: ${pick(book.core, h, 3)(n)}. Start with the ${money(n.test)} test transaction (about 10 minutes) to verify the flow end to end, then commit the working capital over the following days.${momentumNote(p, n)}${ageNote(ageDays, n)}`,
    `Weekly cadence for ${n.weeks} weeks: every ${weekday}, ${pick(book.weekly, h, 5)(n)}. Budget ${n.minutes} minutes per session and ${n.weeklyGas} a week in gas or fees (about ${money(n.gasTotal)} across the plan); skip a week rather than forcing a transaction you do not understand.`,
    `Second surface: ${pick(book.second, h, 7)(n)}. Give it one ${n.minutes}-minute session in week 2 or 3, then fold it into the weekly review; total second-surface spend stays at or under ${money(n.second)}.`,
    `Risk guard: ${pick(book.risk, h, 9)(n)}. The plan's main risk is ${book.mainRisk}; every weekly session starts by checking it against the ${money(n.budget)} budget cap before any new transaction (5 minutes).`,
    `Exit triggers: ${pick(book.exit, h, 11)(n)}. Write the trigger numbers into the same note as the weekly log on day one (10 minutes, $0), so the exit decision is made before emotion is involved.`,
    `Withdrawal test and claim: at week ${n.weeks}, withdraw a ${money(n.test)} test amount to confirm withdrawals work (15 minutes plus gas), then check official claim or snapshot announcements weekly and claim only through the protocol's own site, budgeting 20 minutes for the claim.`,
  ];
  // A mid-course review on roughly a third of plans: a sixth step that
  // re-underwrites the position against the plan's own numbers.
  if (h % 3 === 0) {
    steps.splice(
      4,
      0,
      `Mid-course review at week ${Math.floor(n.weeks / 2)}: compare what the position earned or cost against the ${money(n.budget)} cap and the ${n.weeklyGas} weekly gas budget (20 minutes). If spend is running over budget or the protocol changed its rules, cut the position to ${money(n.core / 2)} and finish the plan at half size.`,
    );
  }
  return { steps, weeks: n.weeks, budget: n.budget, weeklyMinutes: n.minutes, mainRisk: book.mainRisk };
}

// ------------------------------------------------------------- radar build

export function buildRadar(snap: Snapshot): Radar {
  const watch = new Set(snap.watchlist);
  const trading = snap.protocols.filter((p) => !recordsNoToken(p));
  const noToken = snap.protocols.filter(recordsNoToken);
  const genuine = noToken.filter((p) => !isTradedProduct(p));
  const accounting: Accounting = {
    total: snap.protocols.length,
    trading: trading.length,
    products: noToken.length - genuine.length,
    prod_category: noToken.filter((p) => productReason(p) === 'category').length,
    prod_version: noToken.filter((p) => productReason(p) === 'version').length,
    prod_wrapped: noToken.filter((p) => productReason(p) === 'wrapped').length,
    prod_exchange: noToken.filter((p) => productReason(p) === 'exchange').length,
    ranked: genuine.length,
  };

  // Traded comparables: token recorded with both market cap and TVL.
  const ratiosByCategory = new Map<string, number[]>();
  const allRatios: number[] = [];
  for (const p of trading) {
    if (p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0) {
      const ratio = clamp(p.mcap_usd / p.tvl_usd, 0.02, 10); // winsorize
      allRatios.push(ratio);
      const cat = p.category ?? 'Uncategorized';
      const list = ratiosByCategory.get(cat) ?? [];
      list.push(ratio);
      ratiosByCategory.set(cat, list);
    }
  }
  allRatios.sort((a, b) => a - b);
  const globalMedian = clamp(median(allRatios), 0.1, 4);

  const asOfDay = dayNumber(snap.as_of);
  const ageOf = (p: Protocol): number | null =>
    p.listed_at === null ? null : Math.max(0, asOfDay - dayNumber(p.listed_at));

  // Labelled peers and the size-curve fit they support.
  const labelled: LabelledPeer[] = trading
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .map((p) => ({
      p,
      logTvl: Math.log(p.tvl_usd),
      logMcap: Math.log(p.mcap_usd!),
      ratio: p.mcap_usd! / p.tvl_usd,
      ageDays: ageOf(p),
    }))
    .sort((x, y) => bySlug(x.p, y.p));

  // Launch-value parameter selection, leave-one-out on the labelled
  // peers. The Huber size curve is refit without each peer; what the
  // grid tunes is the category-offset shrink and the momentum / age /
  // chain adjustment weights (applied in log space: adj^w). Weights
  // may be 0: a term that does not improve held-out error is dropped
  // from launch value (age and chains can still enter through launch
  // odds). Objective: mean |log(pred/actual)|, ties broken by
  // within-2x rate, then closeness to the v7 combo. The v7 combo
  // (shrink 20, weights 0.5/0.5/0.5) is inside the grid, so the
  // chosen launch model is v7 unless a change earns its place
  // held-out; the ablation table below prices every term.
  const GRID_SHRINKS = [5, 10, 20, 40];
  const GRID_WEIGHTS = [0, 0.25, 0.5, 1];
  const V7_COMBO = { shrink: 20, wm: 0.5, wa: 0.5, wc: 0.5 };
  const actualMcap = labelled.map((q) => q.p.mcap_usd!);
  const logAdj = labelled.map((q) => [
    Math.log(momentumAdj(q.p.change_7d)),
    Math.log(ageAdj(q.ageDays)),
    Math.log(chainAdj(q.p.chains.length)),
  ]);
  const looBase = new Map<number, number[]>();
  for (const shrink of GRID_SHRINKS) {
    looBase.set(
      shrink,
      labelled.map((q) => {
        const loo = fitSizeCurve(labelled.filter((x) => x.p.slug !== q.p.slug), shrink);
        return sizeCurveBase(loo, q.p.tvl_usd) * categoryOffset(loo, q.p.category ?? 'Uncategorized');
      }),
    );
  }
  const looCurveOnly: number[] = labelled.map((q) => {
    const loo = fitSizeCurve(labelled.filter((x) => x.p.slug !== q.p.slug), 20);
    return sizeCurveBase(loo, q.p.tvl_usd);
  });
  const top20ActualSet = new Set(
    labelled.map((_, i) => i).sort((x, y) => actualMcap[x]! - actualMcap[y]!).slice(-20),
  );
  interface Combo { shrink: number; wm: number; wa: number; wc: number; mae: number; within2: number; top20: number }
  const evalCombo = (shrink: number, wm: number, wa: number, wc: number, baseOverride?: number[]): Combo => {
    const base = baseOverride ?? looBase.get(shrink)!;
    let maeSum = 0;
    let within2 = 0;
    const pred = base.map((b, i) => {
      const v = b * Math.exp(wm * logAdj[i]![0]! + wa * logAdj[i]![1]! + wc * logAdj[i]![2]!);
      maeSum += Math.abs(Math.log(v / actualMcap[i]!));
      if (Math.max(v / actualMcap[i]!, actualMcap[i]! / v) <= 2) within2++;
      return v;
    });
    const top = labelled.map((_, i) => i).sort((x, y) => pred[y]! - pred[x]!).slice(0, 20);
    return {
      shrink, wm, wa, wc,
      mae: maeSum / labelled.length,
      within2: within2 / labelled.length,
      top20: top.filter((i) => top20ActualSet.has(i)).length / 20,
    };
  };
  const combos: Combo[] = [];
  for (const shrink of GRID_SHRINKS) {
    for (const wm of GRID_WEIGHTS) {
      for (const wa of GRID_WEIGHTS) {
        for (const wc of GRID_WEIGHTS) combos.push(evalCombo(shrink, wm, wa, wc));
      }
    }
  }
  const v7Dist = (c: Combo): number =>
    Math.abs(Math.log(c.shrink / V7_COMBO.shrink)) + Math.abs(c.wm - V7_COMBO.wm) + Math.abs(c.wa - V7_COMBO.wa) + Math.abs(c.wc - V7_COMBO.wc);
  combos.sort((x, y) => x.mae - y.mae || y.within2 - x.within2 || v7Dist(x) - v7Dist(y));
  const chosenCombo = combos[0]!;
  const v7Combo = evalCombo(V7_COMBO.shrink, V7_COMBO.wm, V7_COMBO.wa, V7_COMBO.wc);
  // Term ablation: price each launch term against the chosen combo.
  // A kept term is removed (weight 0, offset dropped); a dropped term
  // is switched on at weight 0.5. The dashboard shows both MAEs.
  const ablation: [number, number, number, number][] = [];
  {
    const noOffset = evalCombo(chosenCombo.shrink, chosenCombo.wm, chosenCombo.wa, chosenCombo.wc, looCurveOnly);
    ablation.push([0, chosenCombo.shrink, round4(noOffset.mae), 0]);
    const weights: [number, number, number] = [chosenCombo.wm, chosenCombo.wa, chosenCombo.wc];
    weights.forEach((w, t) => {
      const alt: [number, number, number] = [...weights];
      alt[t] = w === 0 ? 0.5 : 0;
      const c = evalCombo(chosenCombo.shrink, alt[0], alt[1], alt[2]);
      ablation.push([t + 1, w, round4(c.mae), alt[t]!]);
    });
  }
  const grid: GridSearch = {
    combos: combos.length,
    chosen: [chosenCombo.shrink, chosenCombo.wm, chosenCombo.wa, chosenCombo.wc],
    mae_chosen: round4(chosenCombo.mae),
    mae_v7: round4(v7Combo.mae),
    within2_chosen: round4(chosenCombo.within2),
    within2_v7: round4(v7Combo.within2),
    top20_chosen: round4(chosenCombo.top20),
    top20_v7: round4(v7Combo.top20),
    top: combos.slice(0, 5).map((c) => [c.shrink, c.wm, c.wa, c.wc, round4(c.mae), round4(c.top20)]),
    ablation,
  };
  // Two-fold stability check: split the labelled peers by slug hash,
  // fit each config on one half and predict the other, both ways.
  // Selection used the full LOO protocol; this checks that the chosen
  // config's edge over v7 is not an artefact of that selection.
  const twofold: [number, number, number, number] = (() => {
    const foldOf = (q: LabelledPeer): number => slugHash(q.p.slug) % 2;
    const run = (cfg: { shrink: number; wm: number; wa: number; wc: number }): [number, number] => {
      let maeSum = 0;
      let within2 = 0;
      for (let fold = 0; fold < 2; fold++) {
        const train = labelled.filter((q) => foldOf(q) !== fold);
        const test = labelled.filter((q) => foldOf(q) === fold);
        const f = fitSizeCurve(train, cfg.shrink);
        for (const q of test) {
          const v =
            sizeCurveBase(f, q.p.tvl_usd) *
            categoryOffset(f, q.p.category ?? 'Uncategorized') *
            Math.exp(
              cfg.wm * Math.log(momentumAdj(q.p.change_7d)) +
                cfg.wa * Math.log(ageAdj(q.ageDays)) +
                cfg.wc * Math.log(chainAdj(q.p.chains.length)),
            );
          maeSum += Math.abs(Math.log(v / q.p.mcap_usd!));
          if (Math.max(v / q.p.mcap_usd!, q.p.mcap_usd! / v) <= 2) within2++;
        }
      }
      return [round4(maeSum / labelled.length), round4(within2 / labelled.length)];
    };
    const a = run(chosenCombo);
    const b = run(V7_COMBO);
    return [a[0], a[1], b[0], b[1]];
  })();
  const fit = fitSizeCurve(labelled, chosenCombo.shrink);
  // Adjustment weights in force, applied in log space everywhere the
  // board is scored (full fit, bootstrap refits, backtest).
  const weighted = (mom: number, age: number, chain: number): [number, number, number] => [
    Math.pow(mom, chosenCombo.wm),
    Math.pow(age, chosenCombo.wa),
    Math.pow(chain, chosenCombo.wc),
  ];

  const categoryNames = new Set<string>();
  for (const p of snap.protocols) categoryNames.add(p.category ?? 'Uncategorized');
  const categories: CategoryStat[] = [...categoryNames].sort().map((category) => {
    const list = (ratiosByCategory.get(category) ?? []).slice().sort((a, b) => a - b);
    const n = list.length;
    const med = n > 0 ? median(list) : null;
    const usedGlobal = n < 3;
    const multiple = usedGlobal ? globalMedian : clamp(med!, 0.1, 4);
    const p25 = n >= 4 ? list[Math.floor((n - 1) * 0.25)]! : null;
    const p75 = n >= 4 ? list[Math.ceil((n - 1) * 0.75)]! : null;
    return {
      category,
      comp_count: n,
      median: med === null ? null : round4(med),
      multiple: round4(multiple),
      used_global: usedGlobal,
      p25: p25 === null ? null : round4(p25),
      p75: p75 === null ? null : round4(p75),
      offset_factor: round4(categoryOffset(fit, category)),
      labelled_count: fit.labelledByCategory.get(category) ?? 0,
    };
  });
  const statByCategory = new Map(categories.map((c) => [c.category, c]));

  // Launch-odds universe: every protocol that is not a traded-token
  // product — the traded protocols plus the genuine pre-token field.
  // The label is "records a token". Category token-record rates are
  // computed on this universe, shrunk toward the global rate with 10
  // pseudo-protocols; leave-one-out folds recompute the rate without
  // the held-out protocol so no row grades its own homework.
  const universe = snap.protocols.filter((p) => !recordsNoToken(p) || !isTradedProduct(p));
  const uniY = universe.map((p) => (recordsNoToken(p) ? 0 : 1));
  const uniAge = universe.map((p) => ageOf(p));
  const globalRate = uniY.reduce((a, b) => a + b, 0) / Math.max(universe.length, 1);
  const catTotal = new Map<string, number>();
  const catTraded = new Map<string, number>();
  universe.forEach((p, i) => {
    const c = p.category ?? 'Uncategorized';
    catTotal.set(c, (catTotal.get(c) ?? 0) + 1);
    if (uniY[i] === 1) catTraded.set(c, (catTraded.get(c) ?? 0) + 1);
  });
  const catRateFull = (p: Protocol): number => {
    const c = p.category ?? 'Uncategorized';
    return ((catTraded.get(c) ?? 0) + 10 * globalRate) / ((catTotal.get(c) ?? 0) + 10);
  };
  const uniFeatFull = universe.map((p, i) => oddsFeatureValues(p, uniAge[i]!, catRateFull(p)));
  const uniFeatLoo = universe.map((p, i) => {
    const c = p.category ?? 'Uncategorized';
    const gLoo = (uniY.reduce((a, b) => a + b, 0) - uniY[i]!) / Math.max(universe.length - 1, 1);
    const rate = ((catTraded.get(c) ?? 0) - uniY[i]! + 10 * gLoo) / ((catTotal.get(c) ?? 0) - 1 + 10);
    return oddsFeatureValues(p, uniAge[i]!, rate);
  });
  interface OddsEval { brier: number; auc: number; preds: number[] }
  const evalOddsLoo = (terms: number[]): OddsEval => {
    const xFull = uniFeatFull.map((f) => designRow(terms, f));
    const warm = fitLogisticIrls(xFull, uniY);
    const preds = universe.map((_, i) => {
      const xtr: number[][] = [];
      const ytr: number[] = [];
      for (let j = 0; j < universe.length; j++) {
        if (j === i) continue;
        xtr.push(designRow(terms, uniFeatLoo[j]!));
        ytr.push(uniY[j]!);
      }
      const w = fitLogisticIrls(xtr, ytr, warm);
      return logisticProb(w, designRow(terms, uniFeatLoo[i]!));
    });
    return { brier: brierOf(preds, uniY), auc: aucOf(preds, uniY.map((y) => y === 1)).auc, preds };
  };
  // Backward selection: drop a term only when doing so improves the
  // leave-one-out Brier score by more than 0.0005. What survives is
  // the odds model; the ablation prices every kept term.
  let oddsTerms = ODDS_TERMS.map((_, i) => i);
  let oddsEval = evalOddsLoo(oddsTerms);
  for (;;) {
    let bestDrop = -1;
    let bestEval: OddsEval | null = null;
    for (const t of oddsTerms) {
      const rest = oddsTerms.filter((x) => x !== t);
      const ev = evalOddsLoo(rest);
      if (bestEval === null || ev.brier < bestEval.brier) {
        bestEval = ev;
        bestDrop = t;
      }
    }
    if (bestEval !== null && bestEval.brier < oddsEval.brier - 0.0005) {
      oddsTerms = oddsTerms.filter((x) => x !== bestDrop);
      oddsEval = bestEval;
    } else break;
  }
  const oddsW = fitLogisticIrls(uniFeatFull.map((f) => designRow(oddsTerms, f)), uniY);
  const oddsCoef: number[] = [round4(oddsW[0]!), ...ODDS_TERMS.map((_, t) => {
    const at = oddsTerms.indexOf(t);
    return at < 0 ? 0 : round4(oddsW[at + 1]!);
  })];
  const oddsAblation: [number, number, number][] = oddsTerms.map((t) => {
    const ev = evalOddsLoo(oddsTerms.filter((x) => x !== t));
    return [t, round4(ev.brier), round4(ev.auc)];
  });
  const oddsLoo = oddsEval.preds;
  const oddsOf = (p: Protocol, ageDays: number | null): number =>
    logisticProb(oddsW, designRow(oddsTerms, oddsFeatureValues(p, ageDays, catRateFull(p))));
  const peerTvlPctOf = (p: Protocol): number => {
    const peers = labelled.filter((q) => (q.p.category ?? 'Uncategorized') === (p.category ?? 'Uncategorized'));
    const pool = peers.length > 0 ? peers : labelled;
    const below = pool.filter((q) => q.p.tvl_usd < p.tvl_usd).length;
    return round4(below / pool.length);
  };

  interface Scored {
    p: Protocol;
    launch: number;
    odds: number;
    implied: number;
    ageDays: number | null;
    stat: CategoryStat;
    mom: number;
    age: number;
    chain: number;
    damp: number;
    sizeBase: number;
    offset: number;
  }
  const launchWith = (f: SizeCurveFit, p: Protocol, ageDays: number | null): number => {
    const base = sizeCurveBase(f, p.tvl_usd) * categoryOffset(f, p.category ?? 'Uncategorized');
    const [mom, age, chain] = weighted(momentumAdj(p.change_7d), ageAdj(ageDays), chainAdj(p.chains.length));
    return base * mom * age * chain;
  };
  const impliedWith = (f: SizeCurveFit, w: number[], p: Protocol, ageDays: number | null): number =>
    launchWith(f, p, ageDays) *
    logisticProb(w, designRow(oddsTerms, oddsFeatureValues(p, ageDays, catRateFull(p))));
  const scored: Scored[] = genuine.map((p) => {
    const stat = statByCategory.get(p.category ?? 'Uncategorized')!;
    const ageDays = ageOf(p);
    const [mom, age, chain] = weighted(momentumAdj(p.change_7d), ageAdj(ageDays), chainAdj(p.chains.length));
    const sizeBase = sizeCurveBase(fit, p.tvl_usd);
    const offset = categoryOffset(fit, p.category ?? 'Uncategorized');
    const damp = Math.pow(Math.max(p.tvl_usd, 1) / 100_000_000, fit.b - 1);
    const launch = sizeBase * offset * mom * age * chain;
    const odds = oddsOf(p, ageDays);
    const implied = Math.max(1, Math.round(launch * odds));
    return { p, launch, odds, implied, ageDays, stat, mom, age, chain, damp, sizeBase, offset };
  });
  scored.sort((a, b) => b.implied - a.implied || bySlug(a.p, b.p));

  const rows: BoardRow[] = [];
  let previous = Number.POSITIVE_INFINITY;
  scored.forEach((s, i) => {
    let value = Math.min(s.implied, 100_000_000_000_000);
    if (value >= previous) value = previous - 1; // epsilon decrement on ties
    if (value < 1) value = 1;
    previous = value;
    const plan = farmPlan(s.p, s.ageDays, watch.has(s.p.slug), s.odds);
    const catName = s.p.category ?? 'Uncategorized';
    const cTraded = catTraded.get(catName) ?? 0;
    const cTotal = catTotal.get(catName) ?? 0;
    const catRate = cTotal > 0 ? cTraded / cTotal : globalRate;
    const evLo = Math.round((value * 0.05) / 50000);
    const evHi = Math.round((value * 0.05) / 1000);
    const beFarmers = Math.max(1, Math.round((value * 0.05) / Math.max(plan.budget, 1)));
    const money = (n: number): string => '$' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const evStep =
      `expected-value check before week 3: launch odds ${Math.round(s.odds * 100)}% (${cTraded} of ${cTotal} ${catName} protocols in the non-product universe record a token); the implied ${money(value)} already weights the ${money(Math.round(s.launch))} launch value by those odds, so a 5% farmer pool pays about ${money(evLo)}-${money(evHi)} per farmer across 50,000-1,000 farmers against the ${money(plan.budget)} cap and breaks even while farmers stay under ${String(beFarmers).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}; stop adding capital if the protocol reports a token delay or TVL halves`;
    rows.push({
      slug: s.p.slug,
      name: s.p.name,
      rank: i + 1,
      implied_value_usd: value,
      farm_steps: [...plan.steps, evStep],
      category: catName,
      chains: s.p.chains.slice(),
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      age_days: s.ageDays,
      listed_at: s.p.listed_at,
      watchlist: watch.has(s.p.slug),
      multiple: round4(s.launch / Math.max(s.p.tvl_usd, 1)),
      category_median: s.stat.median,
      comp_count: s.stat.comp_count,
      momentum_adj: round4(s.mom),
      age_adj: round4(s.age),
      chain_adj: round4(s.chain),
      tvl_dampening: round4(s.damp),
      product_adj: 1,
      traded_product: false,
      plan_weeks: plan.weeks,
      plan_budget_usd: plan.budget,
      plan_weekly_minutes: plan.weeklyMinutes,
      plan_risk: plan.mainRisk,
      size_curve_usd: Math.round(s.sizeBase),
      cat_offset: round4(s.offset),
      launch_value_usd: Math.round(s.launch),
      launch_odds: clamp(Math.round(s.odds * 1e6) / 1e6, 0.001, 0.999), // 6dp so launch x odds reproduces implied within dollars
      cat_traded: cTraded,
      cat_total: cTotal,
      rank_p10: null,
      rank_p90: null,
      top10_freq: null,
      breakeven_farmers: beFarmers,
      ev_10k_usd: Math.round((value * 0.05) / 10000),
      peer_tvl_pct: peerTvlPctOf(s.p),
      ev_rate: round4(catRate),
      ev_lo_usd: evLo,
      ev_hi_usd: evHi,
      data_flags: (s.p.change_7d === null ? 1 : 0) | (s.p.listed_at === null ? 2 : 0) | (s.p.category === null ? 4 : 0),
    });
  });

  // Bootstrap rank ranges: resample the labelled peers (launch
  // refit) and the odds universe (odds refit) with replacement,
  // recompute implied values, and re-rank the whole board. The head
  // of the board gets a rank range instead of a false point
  // estimate. Seeded LCG, fixed run count: deterministic.
  const BOOT_RUNS = 240;
  const bootTop = rows.slice(0, 40);
  const bootSamples = new Map<string, number[]>(bootTop.map((r) => [r.slug, []]));
  const bootTop10 = new Map<string, number>(bootTop.map((r) => [r.slug, 0]));
  {
    const rand = lcg(0x9e3779b9);
    const n = labelled.length;
    const m = universe.length;
    for (let run = 0; run < BOOT_RUNS; run++) {
      const sample: LabelledPeer[] = [];
      for (let i = 0; i < n; i++) sample.push(labelled[Math.floor(rand() * n)]!);
      const refit = fitSizeCurve(sample, chosenCombo.shrink);
      const ux: number[][] = [];
      const uy: number[] = [];
      for (let i = 0; i < m; i++) {
        const j = Math.floor(rand() * m);
        ux.push(designRow(oddsTerms, uniFeatFull[j]!));
        uy.push(uniY[j]!);
      }
      const refitW = fitLogisticIrls(ux, uy, oddsW);
      const rescored = scored
        .map((s) => ({ slug: s.p.slug, value: impliedWith(refit, refitW, s.p, s.ageDays) }))
        .sort((x, y) => y.value - x.value || (x.slug < y.slug ? -1 : 1));
      rescored.forEach((r, i) => {
        const list = bootSamples.get(r.slug);
        if (list !== undefined) {
          list.push(i + 1);
          if (i < 10) bootTop10.set(r.slug, bootTop10.get(r.slug)! + 1);
        }
      });
    }
  }
  for (const row of bootTop) {
    const samples = bootSamples.get(row.slug)!.slice().sort((x, y) => x - y);
    row.rank_p10 = samples[Math.floor((samples.length - 1) * 0.1)]!;
    row.rank_p90 = samples[Math.ceil((samples.length - 1) * 0.9)]!;
    row.top10_freq = round4(bootTop10.get(row.slug)! / BOOT_RUNS);
  }

  const liveRows: LiveRow[] = trading
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category ?? 'Uncategorized',
      symbol: p.symbol,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd!,
      ratio: round4(p.mcap_usd! / p.tvl_usd),
    }))
    .sort((a, b) => b.mcap_usd - a.mcap_usd || bySlug(a, b));
  const liveByCategory: Record<string, LiveRow[]> = {};
  for (const row of liveRows) {
    const list = liveByCategory[row.category] ?? [];
    if (list.length < 5) list.push(row);
    liveByCategory[row.category] = list;
  }

  // Model health: everything below is computed from the same snapshot
  // figures the board uses, so the dashboard's credibility panel can be
  // checked against the board itself.
  const distribution = (values: number[]): Distribution => {
    const sorted = values.slice().sort((a, b) => a - b);
    const n = sorted.length;
    return {
      count: n,
      min: Math.round(sorted[0]!),
      p25: Math.round(sorted[Math.floor((n - 1) * 0.25)]!),
      median: Math.round(median(sorted)),
      p75: Math.round(sorted[Math.ceil((n - 1) * 0.75)]!),
      max: Math.round(sorted[n - 1]!),
    };
  };
  const impliedDist = distribution(rows.map((r) => r.implied_value_usd));
  const tradedDist = distribution(liveRows.map((l) => l.mcap_usd));
  const bands: [number, number, number, number] = [0, 0, 0, 0];
  let aboveTradedP75 = 0;
  let withinTradedIqr = 0;
  for (const r of rows) {
    const v = r.implied_value_usd;
    if (v < 10_000_000) bands[0]++;
    else if (v < 100_000_000) bands[1]++;
    else if (v < 1_000_000_000) bands[2]++;
    else bands[3]++;
    if (v > tradedDist.p75) aboveTradedP75++;
    if (v >= tradedDist.p25 && v <= tradedDist.p75) withinTradedIqr++;
  }
  const health: ModelHealth = {
    implied: impliedDist,
    launch: distribution(rows.map((r) => r.launch_value_usd)),
    traded_mcap: tradedDist,
    bands,
    above_traded_p75: aboveTradedP75,
    within_traded_iqr: withinTradedIqr,
  };

  // Leave-one-out backtest of launch value on the labelled peers:
  // every peer is predicted by a model fitted without it. Four models
  // race on the same protocol: v8 launch (chosen combo), the v7 model
  // (shrink 20, weights 0.5/0.5/0.5), the flat category-median
  // multiple, and a TVL-only global median. Launch value is the
  // quantity traded peers can validate — their market cap is a
  // launch value that happened; implied value multiplies it by odds.
  const actual = labelled.map((q) => q.p.mcap_usd!);
  const predOf = (cfg: { shrink: number; wm: number; wa: number; wc: number }): number[] => {
    const base = looBase.get(cfg.shrink)!;
    return labelled.map((q, i) => {
      const [mom, age, chain] = [
        Math.pow(momentumAdj(q.p.change_7d), cfg.wm),
        Math.pow(ageAdj(q.ageDays), cfg.wa),
        Math.pow(chainAdj(q.p.chains.length), cfg.wc),
      ];
      return base[i]! * mom * age * chain;
    });
  };
  const predLaunch = predOf(chosenCombo);
  const predV7 = predOf(V7_COMBO);
  const predCat: number[] = [];
  const predTvl: number[] = [];
  const catMultipleExcl = (q: LabelledPeer): number => {
    const peers = labelled.filter(
      (x) => x.p.slug !== q.p.slug && (x.p.category ?? 'Uncategorized') === (q.p.category ?? 'Uncategorized'),
    );
    if (peers.length < 3) {
      const rest = labelled.filter((x) => x.p.slug !== q.p.slug).map((x) => clamp(x.ratio, 0.02, 10));
      return clamp(median(rest.sort((x, y) => x - y)), 0.1, 4);
    }
    return clamp(median(peers.map((x) => clamp(x.ratio, 0.02, 10)).sort((x, y) => x - y)), 0.1, 4);
  };
  for (const q of labelled) {
    const rest = labelled.filter((x) => x.p.slug !== q.p.slug);
    const dampOld = q.p.tvl_usd <= 100_000_000 ? 1 : Math.pow(100_000_000 / q.p.tvl_usd, 0.12);
    predCat.push(
      q.p.tvl_usd * catMultipleExcl(q) * momentumAdj(q.p.change_7d) * ageAdj(q.ageDays) * chainAdj(q.p.chains.length) * dampOld,
    );
    const restRatios = rest.map((x) => clamp(x.ratio, 0.02, 10)).sort((x, y) => x - y);
    predTvl.push(q.p.tvl_usd * clamp(median(restRatios), 0.1, 4));
  }
  const maeOf = (pred: number[]): number =>
    round4(pred.reduce((acc, p, i) => acc + Math.abs(Math.log(p / actual[i]!)), 0) / pred.length);
  const auc100 = aucOf(predLaunch, actual.map((m) => m >= 100_000_000));
  const byPred = labelled.map((_, i) => i).sort((x, y) => predLaunch[x]! - predLaunch[y]!);
  const calib: [number, number, number][] = [];
  for (let k = 0; k < 5; k++) {
    const chunk = byPred.slice(Math.floor((k * byPred.length) / 5), Math.floor(((k + 1) * byPred.length) / 5));
    calib.push([
      chunk.length,
      Math.round(median(chunk.map((i) => predLaunch[i]!).sort((x, y) => x - y))),
      Math.round(median(chunk.map((i) => actual[i]!).sort((x, y) => x - y))),
    ]);
  }
  const actualOrder = labelled.map((_, i) => i).sort((x, y) => actual[x]! - actual[y]!);
  const actualPct = new Array<number>(labelled.length);
  actualOrder.forEach((idx, rank) => { actualPct[idx] = rank / Math.max(labelled.length - 1, 1); });
  const logResid = predLaunch.map((p, i) => Math.log(actual[i]! / p)).sort((x, y) => x - y);
  const bandLoF = Math.exp(logResid[Math.floor((logResid.length - 1) * 0.1)]!);
  const bandHiF = Math.exp(logResid[Math.ceil((logResid.length - 1) * 0.9)]!);
  const inBand = (i: number): boolean => actual[i]! >= predLaunch[i]! * bandLoF && actual[i]! <= predLaunch[i]! * bandHiF;
  const pctCalib: [number, number, number, number, number, number][] = [];
  for (let k = 0; k < 10; k++) {
    const chunk = byPred.slice(Math.floor((k * byPred.length) / 10), Math.floor(((k + 1) * byPred.length) / 10));
    const pcts = chunk.map((i) => actualPct[i]!).sort((x, y) => x - y);
    pctCalib.push([
      chunk.length,
      round4((k + 0.5) / 10),
      round4(median(pcts)),
      round4(pcts[Math.floor((pcts.length - 1) * 0.25)]!),
      round4(pcts[Math.ceil((pcts.length - 1) * 0.75)]!),
      round4(chunk.filter(inBand).length / Math.max(chunk.length, 1)),
    ]);
  }
  const bandCoverage = round4(labelled.filter((_, i) => inBand(i)).length / Math.max(labelled.length, 1));
  const top20Actual = new Set(actualOrder.slice(-20));
  const hitAt20 = (pred: number[]): number => {
    const top = labelled.map((_, i) => i).sort((x, y) => pred[y]! - pred[x]!).slice(0, 20);
    return round4(top.filter((i) => top20Actual.has(i)).length / 20);
  };
  // Odds calibration quartiles from the leave-one-out odds.
  const byOdds = universe.map((_, i) => i).sort((x, y) => oddsLoo[x]! - oddsLoo[y]!);
  const oddsCalib: [number, number, number][] = [];
  for (let k = 0; k < 4; k++) {
    const chunk = byOdds.slice(Math.floor((k * byOdds.length) / 4), Math.floor(((k + 1) * byOdds.length) / 4));
    oddsCalib.push([
      chunk.length,
      round4(chunk.reduce((acc, i) => acc + oddsLoo[i]!, 0) / chunk.length),
      round4(chunk.reduce((acc, i) => acc + uniY[i]!, 0) / chunk.length),
    ]);
  }
  const evidence: Evidence = {
    labelled: labelled.length,
    slope_b: round4(fit.b),
    intercept_a: round4(fit.a),
    doubling: round4(Math.pow(2, fit.b)),
    launch: backtestLine(predLaunch, actual),
    launch_v7: backtestLine(predV7, actual),
    launch_mae: maeOf(predLaunch),
    launch_v7_mae: maeOf(predV7),
    grid,
    twofold,
    cat_median: backtestLine(predCat, actual),
    tvl_only: backtestLine(predTvl, actual),
    auc_100m: round4(auc100.auc),
    auc_100m_pos: auc100.pos,
    auc_100m_neg: auc100.neg,
    odds: {
      n: universe.length,
      pos: uniY.reduce((a, b) => a + b, 0),
      auc: round4(oddsEval.auc),
      brier: round4(oddsEval.brier),
      base_brier: round4(brierOf(universe.map(() => globalRate), uniY)),
      terms: oddsTerms,
      coef: oddsCoef,
      ablation: oddsAblation,
      calib: oddsCalib,
    },
    calib,
    bootstrap_runs: BOOT_RUNS,
    boot_top10_stable: rows.slice(0, 10).filter((r) => (r.top10_freq ?? 0) >= 0.5).length,
    pct_calib: pctCalib,
    band_lo: round4(bandLoF),
    band_hi: round4(bandHiF),
    band_coverage: bandCoverage,
    top_hit: [hitAt20(predLaunch), hitAt20(predV7), hitAt20(predCat), hitAt20(predTvl)],
  };

  return {
    as_of: snap.as_of,
    floor_usd: snap.floor_usd,
    scanned: snap.protocols.length,
    pre_token: genuine.length,
    trading_count: trading.length,
    accounting,
    watchlist_total: snap.watchlist.length,
    watchlist_covered: rows.filter((r) => r.watchlist).length,
    global_median: round4(globalMedian),
    categories,
    rows,
    live_top: liveRows.slice(0, 15),
    live_by_category: liveByCategory,
    health,
    evidence,
  };
}

export function boardIssue(rows: BoardRow[], snap: Snapshot): string | null {
  if (rows.length < 100 || rows.length > 4000) return `board holds ${rows.length} rows, outside 100-4000`;
  const known = new Set(snap.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  const ranks = new Set<number>();
  for (const r of rows) {
    if (!known.has(r.slug)) return `slug ${r.slug} is not a snapshot protocol`;
    if (seen.has(r.slug)) return `slug ${r.slug} appears twice`;
    seen.add(r.slug);
    if (ranks.has(r.rank)) return `rank ${r.rank} appears twice`;
    ranks.add(r.rank);
    if (!Number.isInteger(r.implied_value_usd) || r.implied_value_usd < 1 || r.implied_value_usd > 100_000_000_000_000) {
      return `${r.slug}: implied_value_usd ${r.implied_value_usd} is not a positive whole number in range`;
    }
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug}: farm_steps holds ${r.farm_steps.length} steps`;
    for (const step of r.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `${r.slug}: a farm step is ${len} characters`;
    }
  }
  for (let i = 1; i <= rows.length; i++) {
    if (!ranks.has(i)) return `rank ${i} is missing`;
  }
  const byRank = rows.slice().sort((a, b) => a.rank - b.rank);
  for (let i = 1; i < byRank.length; i++) {
    if (byRank[i]!.implied_value_usd > byRank[i - 1]!.implied_value_usd) return `implied value rises at rank ${byRank[i]!.rank}`;
  }
  for (const slug of snap.watchlist) {
    if (!seen.has(slug)) return `watchlist protocol ${slug} is missing from the board`;
  }
  const bySlugMap = new Map(snap.protocols.map((p) => [p.slug, p]));
  for (const r of rows) {
    const p = bySlugMap.get(r.slug)!;
    if (!recordsNoToken(p)) return `${r.slug} records a token and must not be ranked`;
    if (isTradedProduct(p)) return `${r.slug} is a product of a traded token and must not be ranked`;
  }
  return null;
}

// Compact dashboard data: short keys and row arrays keep zdata.js small.
// Row layout: [rank, slug, name, catIdx, chainIdx[], tvl, change7d, ageDays,
//   implied, multiple, momentumAdj, ageAdj, chainAdj, dampening, compCount,
//   watchlistFlag, listedAt, productAdj, farmSteps[], planWeeks,
//   planBudgetUsd, planWeeklyMinutes, planRisk, sizeCurveUsd, catOffset,
//   peerOdds, rankP10, rankP90, top10Freq, breakevenFarmers, ev10kUsd]
// Category layout: [name, compCount, median, multiple, usedGlobal, p25, p75,
//   offsetFactor, labelledCount]
// Evidence layout: [labelled, slopeB, interceptA, doubling,
//   tuned[medAbsLog, within2, within3, spearman], catMedian[...], tvlOnly[...],
//   auc100m, aucPos, aucNeg, oddsAuc, oddsPos, oddsNeg,
//   calib[[n, predMedian, actualMedian] x5],
//   oddsCalib[[n, meanProb, actualRate] x4], bootstrapRuns, bootTop10Stable]
export function dataScript(radar: Radar): string {
  const catNames = radar.categories.map((c) => c.category);
  const catIdx = new Map(catNames.map((c, i) => [c, i]));
  const chainNames: string[] = [];
  const chainIdx = new Map<string, number>();
  const chainOf = (name: string): number => {
    let i = chainIdx.get(name);
    if (i === undefined) {
      i = chainNames.length;
      chainNames.push(name);
      chainIdx.set(name, i);
    }
    return i;
  };
  const rows = radar.rows.map((r) => [
    r.rank,
    r.slug,
    r.name,
    catIdx.get(r.category)!,
    r.chains.map(chainOf),
    r.tvl_usd,
    r.change_7d,
    r.age_days,
    r.implied_value_usd,
    r.multiple,
    r.momentum_adj,
    r.age_adj,
    r.chain_adj,
    r.tvl_dampening,
    r.comp_count,
    r.watchlist ? 1 : 0,
    r.listed_at,
    r.product_adj,
    r.farm_steps,
    r.plan_weeks,
    r.plan_budget_usd,
    r.plan_weekly_minutes,
    r.plan_risk,
    r.size_curve_usd,
    r.cat_offset,
    r.launch_odds,
    r.rank_p10,
    r.rank_p90,
    r.top10_freq,
    r.breakeven_farmers,
    r.ev_10k_usd,
    r.peer_tvl_pct,
    r.ev_rate,
    r.ev_lo_usd,
    r.ev_hi_usd,
    r.data_flags,
    r.launch_value_usd,
    r.cat_traded,
    r.cat_total,
  ]);
  const live = radar.live_top.map((l) => [l.name, l.symbol, catIdx.get(l.category)!, l.tvl_usd, l.mcap_usd, l.ratio]);
  const liveCat: Record<string, unknown[]> = {};
  for (const [cat, list] of Object.entries(radar.live_by_category)) {
    liveCat[String(catIdx.get(cat)!)] = list.map((l) => [l.name, l.symbol, l.tvl_usd, l.mcap_usd, l.ratio]);
  }
  const h = radar.health;
  const distArr = (d: Distribution): number[] => [d.count, d.min, d.p25, d.median, d.p75, d.max];
  const data = {
    asof: radar.as_of,
    scanned: radar.scanned,
    pre: radar.pre_token,
    trading: radar.trading_count,
    wl: [radar.watchlist_covered, radar.watchlist_total],
    acct: [
      radar.accounting.total,
      radar.accounting.trading,
      radar.accounting.products,
      radar.accounting.prod_category,
      radar.accounting.prod_version,
      radar.accounting.prod_wrapped,
      radar.accounting.prod_exchange,
      radar.accounting.ranked,
    ],
    gmed: radar.global_median,
    cats: radar.categories.map((c) => [
      c.category,
      c.comp_count,
      c.median,
      c.multiple,
      c.used_global ? 1 : 0,
      c.p25,
      c.p75,
      c.offset_factor,
      c.labelled_count,
    ]),
    chains: chainNames,
    rows,
    live,
    liveCat,
    // Model health: [implied dist, traded mcap dist, value bands,
    //   rows above traded p75, rows inside traded middle half]
    health: [distArr(h.implied), distArr(h.traded_mcap), h.bands, h.above_traded_p75, h.within_traded_iqr, distArr(h.launch)],
    evidence: (() => {
      const e = radar.evidence;
      const line = (l: BacktestLine): number[] => [l.med_abs_log, l.within2_pct, l.within3_pct, l.spearman];
      // [labelled, slope, intercept, doubling, launchLine, v7Line,
      //  catLine, tvlLine, launchMae, v7Mae, auc100, aucPos, aucNeg,
      //  odds[n,pos,auc,brier,baseBrier,terms,coef,ablation,calib],
      //  calib, pctCalib, bandLo, bandHi, bandCoverage,
      //  topHit[launch,v7,cat,tvl],
      //  grid[combos,shrink,wm,wa,wc,maeChosen,maeV7,w2Chosen,w2V7,
      //       top20Chosen,top20V7,top5,ablation],
      //  twofold[mae8,w28,mae7,w27], bootstrapRuns, bootTop10Stable]
      return [
        e.labelled,
        e.slope_b,
        e.intercept_a,
        e.doubling,
        line(e.launch),
        line(e.launch_v7),
        line(e.cat_median),
        line(e.tvl_only),
        e.launch_mae,
        e.launch_v7_mae,
        e.auc_100m,
        e.auc_100m_pos,
        e.auc_100m_neg,
        [e.odds.n, e.odds.pos, e.odds.auc, e.odds.brier, e.odds.base_brier, e.odds.terms, e.odds.coef, e.odds.ablation, e.odds.calib],
        e.calib,
        e.pct_calib,
        e.band_lo,
        e.band_hi,
        e.band_coverage,
        e.top_hit,
        [
          e.grid.combos,
          e.grid.chosen[0],
          e.grid.chosen[1],
          e.grid.chosen[2],
          e.grid.chosen[3],
          e.grid.mae_chosen,
          e.grid.mae_v7,
          e.grid.within2_chosen,
          e.grid.within2_v7,
          e.grid.top20_chosen,
          e.grid.top20_v7,
          e.grid.top,
          e.grid.ablation,
        ],
        e.twofold,
        e.bootstrap_runs,
        e.boot_top10_stable,
      ];
    })(),
  };
  return `window.RADAR_DATA=${JSON.stringify(data)};\n`;
}
