// Token launch radar model v2. Every number below is derived from the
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
//   fewer than 3 traded comparables falls back to the global median.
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
}

export interface CategoryStat {
  category: string;
  comp_count: number;
  median: number | null;
  multiple: number;
  used_global: boolean;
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

function capitalTier(tvl: number): { range: string; test: string; weeklyGas: string } {
  if (tvl >= 1_000_000_000) return { range: '$750-$2,500', test: '$25', weeklyGas: '$3-$12' };
  if (tvl >= 300_000_000) return { range: '$400-$1,500', test: '$25', weeklyGas: '$2-$8' };
  if (tvl >= 100_000_000) return { range: '$200-$800', test: '$15', weeklyGas: '$1-$6' };
  if (tvl >= 50_000_000) return { range: '$100-$500', test: '$15', weeklyGas: '$1-$5' };
  if (tvl >= 20_000_000) return { range: '$50-$250', test: '$10', weeklyGas: '$0.50-$3' };
  return { range: '$25-$150', test: '$10', weeklyGas: '$0.50-$2' };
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

interface Playbook {
  core: string[];
  weekly: string[];
  second: string[];
  risk: string[];
}

const PLAYBOOKS: Record<Family, Playbook> = {
  dex: {
    core: [
      'add liquidity to the two deepest pools (one stablecoin pair, one main volatile pair) and route 3-5 real swaps a week through them',
      'provide liquidity to the highest-volume pool, then swap through the venue twice a week so the account shows both LP and trader activity',
    ],
    weekly: [
      'rebalance pool weights and harvest fees or points accrual',
      'check pool APR and range position; re-centre the range only when price sits outside it for 3 straight days',
    ],
    second: [
      'open a second, smaller LP position in a different pool family (for example a long-tail pair) so usage is not one pool deep',
      'use the venue aggregator or limit-order feature once, with a small order, to cover more of the product surface',
    ],
    risk: [
      'impermanent loss on the volatile pair; keep that leg under 30% of the position and exit if pool APR halves for two straight weeks',
      'range drift turning the LP position into a one-sided bet; pull the volatile leg if it grows past 40% of the deposit',
    ],
  },
  lending: {
    core: [
      'supply a stablecoin to the largest market, borrow a small amount against it (under 40% loan-to-value), repay, and repeat so both sides of the book see activity',
      'supply collateral, borrow at a conservative 35% loan-to-value, repay half after two weeks, then borrow again so the account shows a full credit cycle',
    ],
    weekly: [
      'check collateral health and top up before the health factor drops under 1.6',
      'review borrow rates and health factor, and repay a slice if the borrow rate jumped',
    ],
    second: [
      'supply a second asset type (for example a liquid-staking token) to a different market so the account is not single-market',
      'use the protocol borrow side once for a small, fully repaid loan so both supply and borrow history exist',
    ],
    risk: [
      'liquidation if collateral falls fast; keep the buffer above 1.6 health factor and set a price alert (5 minutes to configure, $0 to run)',
      'rate spikes making the borrow leg expensive; repay in full if borrow APY beats supply APY by 8 points for a week',
    ],
  },
  perps: {
    core: [
      'open small, fully-collateralised positions in both directions over separate weeks and deposit into the venue liquidity pool if one exists',
      'trade the most liquid pair with small size three times a week and add margin liquidity if the venue runs a pool',
    ],
    weekly: [
      'close or roll positions; never leave a leveraged position unattended over a weekend',
      'review open interest and funding, and flatten before major data releases',
    ],
    second: [
      'trade a second pair (for example an index or FX pair if listed) at half size so activity spans the book',
      'try the venue limit-order or TP/SL flow once with a small order to cover the full trading surface',
    ],
    risk: [
      'liquidation and funding-rate flips; keep leverage at or under 3x and size each trade under 5% of the farm budget',
      'thin books and slippage on exit; trade only pairs where a $100 order moves price under 0.3%',
    ],
  },
  bridge: {
    core: [
      'bridge a mid-size amount across the main route, use the funds on the destination chain for a week, then bridge back on a different day so both directions register',
      'make one transfer on each of the two busiest routes, a few days apart, instead of a single round trip in one sitting',
    ],
    weekly: [
      'make one small transfer (about $20-$50) on a rotating route so activity spreads across weeks, not one day',
      'check route fees and completion times, then run one transfer on the cheapest healthy route',
    ],
    second: [
      'bridge to a third chain the protocol supports, even at small size, so the account covers more of the route map',
      'use the bridge aggregator or fast-withdrawal option once if offered, and note the fee difference',
    ],
    risk: [
      'bridge contract and relayer risk; never bridge more than you can leave stranded for 7 days, and split transfers over $500 into two',
      'stuck transfers during congestion; keep the transaction hashes and support links saved, and avoid bridging in the hour after a chain upgrade',
    ],
  },
  yield: {
    core: [
      'deposit into the flagship vault, let rewards auto-compound, and add a second smaller deposit two weeks later so the account shows duration, not a single touch',
      'split the deposit across the flagship vault and one smaller vault, then top up the better performer after a month',
    ],
    weekly: [
      'review vault APY and any strategy change, and log where capital sits',
      'compare vault APY against plain lending rates and note any strategy swap',
    ],
    second: [
      'deposit a smaller amount into a second strategy family (for example a stablecoin vault beside a volatile one)',
      'claim and manually redeposit rewards once instead of auto-compounding, so a claim transaction also registers',
    ],
    risk: [
      'strategy or depeg risk inside the vault; split across two vaults once the position passes $500 and exit if vault TVL drops 25% in a week',
      'yield sourced from incentives that can end without notice; treat any APY above 20% as temporary and re-underwrite monthly',
    ],
  },
  staking: {
    core: [
      'stake through the protocol, claim or restake rewards at least twice, and use the receipt token in one partner protocol if supported',
      'stake a first tranche, restake rewards on a fixed weekly day, and put the receipt token to work in one partner pool',
    ],
    weekly: [
      'check validator or pool performance and restake rewards on a fixed day',
      'compare the staking APR against direct staking and confirm the receipt token still trades near par',
    ],
    second: [
      'add a second tranche after two weeks, or stake a second supported asset, so the account shows repeat commitment',
      'use the receipt token as collateral or LP in one partner protocol at small size',
    ],
    risk: [
      'slashing and lock-up risk; confirm the unbonding period before staking and never stake funds needed within that window plus 7 days',
      'receipt-token depeg against the underlying; exit the partner-pool leg if the receipt trades 2% under par for 3 days',
    ],
  },
  nft: {
    core: [
      'buy one low-priced item from an active collection, list it, and complete at least one real sale or accepted offer so the account is a trader, not a window shopper',
      'place bids on two active collections, win one small item, and relist it so both buy and sell sides register',
    ],
    weekly: [
      'check floor prices and your listings, refresh one listing, and place one fresh bid',
      'review collection volume, adjust one listing price, and keep bids inside your preset cap',
    ],
    second: [
      'trade in a second collection or category (for example gaming items beside art) at small size',
      'use the marketplace offer or auction feature once instead of only instant buys',
    ],
    risk: [
      'illiquidity and wash-traded floors; cap any single item at 10% of the farm budget and assume exit takes days, not minutes',
      'fake collections and phishing listings; buy only through the verified collection page and double-check contract addresses (5 minutes, $0)',
    ],
  },
  cdp: {
    core: [
      'lock collateral, mint the stablecoin at a conservative ratio (above 200%), use it in one partner protocol, then repay part of the debt to show the full cycle',
      'open a CDP above 220% collateralisation, spend the minted stablecoin in a partner pool for two weeks, then repay and remint once',
    ],
    weekly: [
      'check the collateral ratio and the stablecoin peg, and top up collateral if the ratio slides',
      'watch the peg and your ratio, and repay a slice of debt if the peg trades soft',
    ],
    second: [
      'open a second, smaller CDP with a different collateral type if supported',
      'hold the minted stablecoin in a partner savings or LP product for two weeks before repaying',
    ],
    risk: [
      'peg loss and liquidation; hold a 15% reserve outside the CDP to top up collateral within an hour if the ratio slides',
      'governance changing collateral parameters mid-flight; exit if the liquidation ratio is raised or the peg trades under $0.98 for 48 hours',
    ],
  },
  other: {
    core: [
      'use the core product the way a real user would: deposit or transact, then return on separate days so the account shows repeated genuine usage',
      'complete the main user flow end to end, then repeat it on a different day with a slightly larger amount',
    ],
    weekly: [
      'repeat the core action and check for new features, quests or campaigns',
      'check in, repeat the core action, and note any new feature or campaign',
    ],
    second: [
      'use a second product surface (a different feature, market or chain) at small size so usage is not one button deep',
      'complete one optional flow the protocol offers, such as a referral-free quest or a settings action, if it is free',
    ],
    risk: [
      'smart-contract risk on a young protocol; start at the low end of the range and only scale after 4 clean weeks',
      'thin documentation and shifting rules; keep the position small until the protocol publishes audits or a security page you can verify',
    ],
  },
};

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

function farmSteps(p: Protocol): string[] {
  const book = PLAYBOOKS[familyOf(p.category)];
  const chains = p.chains.length > 0 ? p.chains : ['Ethereum'];
  const first = chains[0]!;
  const second = chains.length > 1 ? chains[1]! : null;
  const cap = capitalTier(p.tvl_usd);
  const h = slugHash(p.slug);
  const weeks = 8 + (h % 5); // 8-12 week horizon
  const minutes = 15 + (h % 4) * 5; // 15-30 minutes per session
  const weekday = WEEKDAYS[h % WEEKDAYS.length]!;
  const chainPlan =
    second === null
      ? `work on ${first} (fees ${gasUsd(first)} per transaction)`
      : `start on ${first} (fees ${gasUsd(first)} per transaction) and mirror a smaller position on ${second} in week 3 (fees ${gasUsd(second)})`;
  return [
    `Set up a fresh wallet and fund it with ${cap.range} plus a gas buffer, then ${chainPlan}. Allow about 30 minutes and under $5 in bridge or funding fees for this setup step.`,
    `Core position: ${pick(book.core, h, 3)}. Start with a ${cap.test} test transaction (about 10 minutes) to verify the flow, then commit the rest of the ${cap.range} range over the following days.`,
    `Weekly cadence for ${weeks} weeks: every ${weekday}, ${pick(book.weekly, h, 5)}. Budget ${minutes} minutes per session and ${cap.weeklyGas} a week in gas or fees; skip a week rather than forcing a transaction you do not understand.`,
    `Second surface: ${pick(book.second, h, 7)}. Keep this leg near 20% of the budget (about ${cap.test}-${cap.range.split('-')[0]}) and give it one ${minutes}-minute session in week 2 or 3, then check it during the weekly review.`,
    `Risk guard and exit: ${pick(book.risk, h, 9)}. At week ${weeks}, withdraw a ${cap.test} test amount to confirm withdrawals work (15 minutes plus gas), then check official claim or snapshot announcements weekly and claim only through the protocol's own site, budgeting 20 minutes for the claim.`,
  ];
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
    return {
      category,
      comp_count: n,
      median: med === null ? null : round4(med),
      multiple: round4(multiple),
      used_global: usedGlobal,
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
    rows.push({
      slug: s.p.slug,
      name: s.p.name,
      rank: i + 1,
      implied_value_usd: value,
      farm_steps: farmSteps(s.p),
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
    if (list.length < 4) list.push(row);
    liveByCategory[row.category] = list;
  }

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
//   watchlistFlag, listedAt, productAdj, farmSteps[]]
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
  ]);
  const live = radar.live_top.map((l) => [l.name, l.symbol, catIdx.get(l.category)!, l.tvl_usd, l.mcap_usd, l.ratio]);
  const liveCat: Record<string, unknown[]> = {};
  for (const [cat, list] of Object.entries(radar.live_by_category)) {
    liveCat[String(catIdx.get(cat)!)] = list.map((l) => [l.name, l.symbol, l.tvl_usd, l.mcap_usd, l.ratio]);
  }
  const data = {
    asof: radar.as_of,
    scanned: radar.scanned,
    pre: radar.pre_token,
    trading: radar.trading_count,
    wl: [radar.watchlist_covered, radar.watchlist_total],
    gmed: radar.global_median,
    cats: radar.categories.map((c) => [c.category, c.comp_count, c.median, c.multiple, c.used_global ? 1 : 0]),
    chains: chainNames,
    rows,
    live,
    liveCat,
  };
  return `window.RADAR_DATA=${JSON.stringify(data)};\n`;
}
