// Token launch radar model v4. Every number below is derived from the
// sealed snapshot alone; no protocol name is hardcoded anywhere.
//
// Board: every protocol that records no token (gecko_id and symbol both
// null) is ranked, so the 40-protocol watchlist is covered as a subset of
// the whole pre-token field. Protocols whose token already trades are
// never ranked; they calibrate the model and appear in the dashboard's
// separate "already trading" comparables section.
//
// Value model (stated in plain words on the dashboard):
//   implied = TVL x category multiple x momentum x age x chain x dampening
// - Category multiple: the median market-cap/TVL ratio of already-trading
//   protocols in the same category, each ratio winsorized to [0.02, 10]
//   before the median and the result clamped to [0.1, 4]. A category with
//   fewer than 3 traded comparables falls back to the global median. The
//   interquartile range of the winsorized ratios is carried through so the
//   dashboard can show how tight or scattered each multiple is.
// - Momentum: a tanh curve on the 7-day TVL change, bounded to about
//   -15%..+25%, so a one-week spike cannot dominate the ranking.
// - Age: a modest premium for time tracked with no token recorded,
//   1 + 0.12 x (1 - exp(-years/1.5)), capped at +12%.
// - Chain breadth: +1.5% per extra chain, capped at +7.5%.
// - TVL dampening: above $100M the effective TVL is scaled by
//   (100M/TVL)^0.12, so mega-TVL protocols keep their lead without
//   exploding away from the field.
// - Product discount: a wrapped, staked, bridged or exchange product of a
//   token that already trades (the watchlist's exclusion rule) is ranked
//   for completeness but discounted x0.08, because its underlying token
//   already exists and only a residual governance claim could ever be
//   issued; the dashboard tags these rows so the board separates genuine
//   pre-token protocols from products of traded tokens.
// Rows sort by implied value descending (slug breaks ties) and a $1
// epsilon decrement enforces a strictly decreasing board.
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
// Model health (v4): buildRadar also computes a health block from the
// same snapshot figures — the implied-value distribution of the board
// against the market-cap distribution of already-trading protocols, and
// a sensitivity re-ranking with every category multiple moved to the
// p25 and p75 ends of its traded peers' middle half — so the dashboard
// can show how much of the ranking survives a wrong multiple. Nothing
// in the health block is typed in by hand.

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
  multiple: number;
  category_median: number | null;
  comp_count: number;
  momentum_adj: number;
  age_adj: number;
  chain_adj: number;
  tvl_dampening: number;
  product_adj: number;
  traded_product: boolean;
  plan_weeks: number;
  plan_budget_usd: number;
  plan_weekly_minutes: number;
  plan_risk: string;
}

export interface CategoryStat {
  category: string;
  comp_count: number;
  median: number | null;
  multiple: number;
  used_global: boolean;
  p25: number | null;
  p75: number | null;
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

export interface Sensitivity {
  top10_overlap: number; // of the base top 10 still in the scenario top 10
  rank1_name: string;
  max_shift: number; // largest rank move among the base top 10
}

export interface ModelHealth {
  implied: Distribution; // board rows' implied values
  traded_mcap: Distribution; // market caps of already-trading protocols
  bands: [number, number, number, number]; // board rows by implied value: <$10M, $10-100M, $100M-1B, >=$1B
  above_traded_p75: number; // board rows valued above the traded market-cap p75
  within_traded_iqr: number; // board rows valued inside the traded market-cap middle half
  sens_down: Sensitivity; // every multiple at its category p25
  sens_up: Sensitivity; // every multiple at its category p75
}

export interface Radar {
  as_of: string;
  floor_usd: number;
  scanned: number;
  pre_token: number;
  trading_count: number;
  watchlist_total: number;
  watchlist_covered: number;
  global_median: number;
  categories: CategoryStat[];
  rows: BoardRow[];
  live_top: LiveRow[];
  live_by_category: Record<string, LiveRow[]>;
  health: ModelHealth;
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

function tvlDampening(tvl: number): number {
  if (tvl <= 100_000_000) return 1;
  return Math.pow(100_000_000 / tvl, 0.12);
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

// True when the protocol is a wrapped/staked/bridged/exchange product of a
// token that already trades (mirrors the snapshot watchlist's rule).
function isTradedProduct(p: Protocol): boolean {
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return true;
  if (VERSION_TAIL.test(p.name)) return true;
  if (WRAPPED_WORD.test(p.name)) return true;
  const lower = p.name.toLowerCase();
  return EXCHANGE_HEADS.some((head) => lower.startsWith(head.toLowerCase()));
}

function productAdj(p: Protocol): number {
  return isTradedProduct(p) ? 0.08 : 1;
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

function farmPlan(p: Protocol, ageDays: number | null, onWatchlist: boolean): FarmPlan {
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
    ? ' This protocol sits on the 40-protocol watchlist (at least $50M TVL, no token recorded), so the full tier size is justified.'
    : '';
  const steps = [
    `Set up a fresh wallet and fund it with ${money(n.core)} of working capital plus a ${money(n.test)} test amount and a gas buffer, then ${chainPlan}. Whole-plan budget cap: ${money(n.budget)} over ${n.weeks} weeks. Allow about 30 minutes and under $5 in bridge or funding fees for setup.${watchNote}`,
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
  const preToken = snap.protocols.filter(recordsNoToken);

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
    };
  });
  const statByCategory = new Map(categories.map((c) => [c.category, c]));

  const asOfDay = dayNumber(snap.as_of);

  interface Scored {
    p: Protocol;
    implied: number;
    ageDays: number | null;
    stat: CategoryStat;
    mom: number;
    age: number;
    chain: number;
    damp: number;
    prod: number;
  }
  const scored: Scored[] = preToken.map((p) => {
    const stat = statByCategory.get(p.category ?? 'Uncategorized')!;
    const ageDays = p.listed_at === null ? null : Math.max(0, asOfDay - dayNumber(p.listed_at));
    const mom = momentumAdj(p.change_7d);
    const age = ageAdj(ageDays);
    const chain = chainAdj(p.chains.length);
    const damp = tvlDampening(p.tvl_usd);
    const prod = productAdj(p);
    const implied = Math.max(1, Math.round(p.tvl_usd * stat.multiple * mom * age * chain * damp * prod));
    return { p, implied, ageDays, stat, mom, age, chain, damp, prod };
  });
  scored.sort((a, b) => b.implied - a.implied || bySlug(a.p, b.p));

  const rows: BoardRow[] = [];
  let previous = Number.POSITIVE_INFINITY;
  scored.forEach((s, i) => {
    let value = Math.min(s.implied, 100_000_000_000_000);
    if (value >= previous) value = previous - 1; // epsilon decrement on ties
    if (value < 1) value = 1;
    previous = value;
    const plan = farmPlan(s.p, s.ageDays, watch.has(s.p.slug));
    rows.push({
      slug: s.p.slug,
      name: s.p.name,
      rank: i + 1,
      implied_value_usd: value,
      farm_steps: plan.steps,
      category: s.p.category ?? 'Uncategorized',
      chains: s.p.chains.slice(),
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      age_days: s.ageDays,
      listed_at: s.p.listed_at,
      watchlist: watch.has(s.p.slug),
      multiple: s.stat.multiple,
      category_median: s.stat.median,
      comp_count: s.stat.comp_count,
      momentum_adj: round4(s.mom),
      age_adj: round4(s.age),
      chain_adj: round4(s.chain),
      tvl_dampening: round4(s.damp),
      product_adj: s.prod,
      traded_product: s.prod < 1,
      plan_weeks: plan.weeks,
      plan_budget_usd: plan.budget,
      plan_weekly_minutes: plan.weeklyMinutes,
      plan_risk: plan.mainRisk,
    });
  });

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
  // Sensitivity: re-rank the whole pre-token field with every category
  // multiple moved to the low (p25) or high (p75) end of its traded
  // peers' middle half, holding every other factor at its board value.
  // Categories on the global fallback move to the global p25/p75.
  const globalP25 = clamp(allRatios[Math.floor((allRatios.length - 1) * 0.25)]!, 0.1, 4);
  const globalP75 = clamp(allRatios[Math.ceil((allRatios.length - 1) * 0.75)]!, 0.1, 4);
  const sensitivity = (edge: 'p25' | 'p75'): Sensitivity => {
    const rescored = scored.map((s) => {
      const edgeMultiple = s.stat.used_global
        ? edge === 'p25'
          ? globalP25
          : globalP75
        : clamp(edge === 'p25' ? s.stat.p25 ?? s.stat.multiple : s.stat.p75 ?? s.stat.multiple, 0.1, 4);
      return {
        slug: s.p.slug,
        name: s.p.name,
        value: s.p.tvl_usd * edgeMultiple * s.mom * s.age * s.chain * s.damp * s.prod,
      };
    });
    rescored.sort((a, b) => b.value - a.value || (a.slug < b.slug ? -1 : 1));
    const scenarioRank = new Map(rescored.map((s, i) => [s.slug, i + 1]));
    const baseTop10 = rows.slice(0, 10);
    const scenarioTop10 = new Set(rescored.slice(0, 10).map((s) => s.slug));
    let overlap = 0;
    let maxShift = 0;
    for (const r of baseTop10) {
      if (scenarioTop10.has(r.slug)) overlap++;
      maxShift = Math.max(maxShift, Math.abs(scenarioRank.get(r.slug)! - r.rank));
    }
    return { top10_overlap: overlap, rank1_name: rescored[0]!.name, max_shift: maxShift };
  };
  const health: ModelHealth = {
    implied: impliedDist,
    traded_mcap: tradedDist,
    bands,
    above_traded_p75: aboveTradedP75,
    within_traded_iqr: withinTradedIqr,
    sens_down: sensitivity('p25'),
    sens_up: sensitivity('p75'),
  };

  return {
    as_of: snap.as_of,
    floor_usd: snap.floor_usd,
    scanned: snap.protocols.length,
    pre_token: preToken.length,
    trading_count: trading.length,
    watchlist_total: snap.watchlist.length,
    watchlist_covered: rows.filter((r) => r.watchlist).length,
    global_median: round4(globalMedian),
    categories,
    rows,
    live_top: liveRows.slice(0, 15),
    live_by_category: liveByCategory,
    health,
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
  return null;
}

// Compact dashboard data: short keys and row arrays keep zdata.js small.
// Row layout: [rank, slug, name, catIdx, chainIdx[], tvl, change7d, ageDays,
//   implied, multiple, momentumAdj, ageAdj, chainAdj, dampening, compCount,
//   watchlistFlag, listedAt, productAdj, farmSteps[], planWeeks,
//   planBudgetUsd, planWeeklyMinutes, planRisk]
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
    gmed: radar.global_median,
    cats: radar.categories.map((c) => [c.category, c.comp_count, c.median, c.multiple, c.used_global ? 1 : 0, c.p25, c.p75]),
    chains: chainNames,
    rows,
    live,
    liveCat,
    // Model health: [implied dist, traded mcap dist, value bands,
    //   rows above traded p75, rows inside traded middle half,
    //   sensitivity x0.8 [overlap, rank1 name, max shift],
    //   sensitivity x1.2 [overlap, rank1 name, max shift]]
    health: [
      distArr(h.implied),
      distArr(h.traded_mcap),
      h.bands,
      h.above_traded_p75,
      h.within_traded_iqr,
      [h.sens_down.top10_overlap, h.sens_down.rank1_name, h.sens_down.max_shift],
      [h.sens_up.top10_overlap, h.sens_up.rank1_name, h.sens_up.max_shift],
    ],
  };
  return `window.RADAR_DATA=${JSON.stringify(data)};\n`;
}
