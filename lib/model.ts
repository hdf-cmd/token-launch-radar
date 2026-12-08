// Token launch radar model: every number below is derived from the sealed
// snapshot alone. No protocol name is hardcoded anywhere in this file.
//
// Universe: a protocol is rankable when it records no token (gecko_id and
// symbol both null) and is not a wrapped / staked / bridged / exchange
// product of a token that already trades. The exclusion rule mirrors the
// watchlist definition at any TVL, so the board is the whole rankable
// pre-token field, with the 40-protocol watchlist as a subset.
//
// Value model (stated on the dashboard):
//   implied = TVL x category multiple x growth factor x maturity factor
//             x breadth factor
// The category multiple is calibrated from live protocols (token recorded,
// market cap and TVL both present): the per-category median of mcap/TVL,
// shrunk toward the global median with weight n/(n+6). Categories with no
// live sample use the global median. Growth maps the 7-day TVL change,
// clamped to [-35, +80] percent, onto [0.75, 1.45]. Maturity log-scales the
// days since listing onto [0.85, 1.35]. Breadth adds 2% per extra chain,
// capped at +12%. Rows sort by implied value descending (slug breaks ties)
// and values are nudged down by $1 steps so the ranking is strictly
// decreasing and byte-stable across runs.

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
  grade: string;
  tier: string;
  momentum: string;
  thesis: string;
  multiple: number;
  category_median: number | null;
  category_n: number;
  global_median: number;
  growth_factor: number;
  maturity_factor: number;
  breadth_factor: number;
}

export interface CategoryStat {
  category: string;
  n: number;
  median: number | null;
  multiple: number;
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
  live_count: number;
  rankable: number;
  watchlist_total: number;
  watchlist_covered: number;
  global_median: number;
  categories: CategoryStat[];
  rows: BoardRow[];
  live_top: LiveRow[];
}

const EXCLUDED_CATEGORIES = new Set([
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

function isRankable(p: Protocol): boolean {
  if (!recordsNoToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSION_TAIL.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  const lower = p.name.toLowerCase();
  for (const head of EXCHANGE_HEADS) {
    if (lower.startsWith(head.toLowerCase())) return false;
  }
  return true;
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

function dayNumber(iso: string): number {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return Date.UTC(y, m - 1, d) / 86400000;
}

function growthFactor(change7d: number | null): number {
  if (change7d === null) return 1;
  const c = Math.max(-35, Math.min(80, change7d));
  return 0.75 + ((c + 35) / 115) * 0.7;
}

function maturityFactor(ageDays: number | null): number {
  if (ageDays === null) return 1;
  const t = Math.min(1, Math.log(1 + Math.max(0, ageDays)) / Math.log(1 + 1800));
  return 0.85 + 0.5 * t;
}

function breadthFactor(chainCount: number): number {
  return 1 + Math.min(Math.max(chainCount - 1, 0), 6) * 0.02;
}

function tierOf(tvl: number): string {
  if (tvl >= 500_000_000) return 'Mega';
  if (tvl >= 150_000_000) return 'Large';
  if (tvl >= 50_000_000) return 'Mid';
  if (tvl >= 15_000_000) return 'Early';
  return 'Micro';
}

function momentumOf(change7d: number | null): string {
  if (change7d === null) return 'Unreported';
  if (change7d >= 15) return 'Surging';
  if (change7d >= 3) return 'Rising';
  if (change7d > -3) return 'Flat';
  if (change7d > -10) return 'Cooling';
  return 'Falling';
}

function gradeOf(p: Protocol): string {
  let score = 0;
  if (p.listed_at !== null) score++;
  if (p.change_7d !== null) score++;
  if (p.chains.length >= 2) score++;
  return score === 3 ? 'A' : score === 2 ? 'B' : 'C';
}

function moneyShort(usd: number): string {
  if (usd >= 1_000_000_000) return `$${(usd / 1_000_000_000).toFixed(2)}B`;
  if (usd >= 1_000_000) return `$${(usd / 1_000_000).toFixed(1)}M`;
  return `$${Math.round(usd / 1000)}K`;
}

function pctText(change7d: number | null): string {
  if (change7d === null) return 'no 7-day change reported';
  const sign = change7d > 0 ? '+' : '';
  return `${sign}${change7d.toFixed(1)}% over 7 days`;
}

function thesisOf(p: Protocol, ageDays: number | null, multiple: number): string {
  const cat = p.category ?? 'Uncategorized';
  const tier = tierOf(p.tvl_usd).toLowerCase();
  const mom = momentumOf(p.change_7d).toLowerCase();
  const ageText = ageDays === null ? 'an unreported listing date' : `${ageDays} days tracked with no token recorded`;
  const chainText = p.chains.length === 1 ? `on ${p.chains[0]}` : `across ${p.chains.length} chains`;
  return `${p.name} is a ${tier}-tier ${cat} protocol holding ${moneyShort(p.tvl_usd)} of TVL ${chainText}, ${mom} (${pctText(p.change_7d)}), with ${ageText}; live ${cat} peers trade near ${multiple.toFixed(2)}x TVL, which anchors its implied value.`;
}

// ---------------------------------------------------------------- farm plans

function slugHash(slug: string): number {
  let h = 2166136261;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function gasNote(chain: string): string {
  if (chain === 'Ethereum') return 'Ethereum mainnet gas often runs $8-25 per transaction, so batch actions';
  if (chain === 'Solana') return 'Solana fees stay under $0.01 per transaction';
  if (chain === 'Base' || chain === 'Arbitrum' || chain === 'Optimism' || chain === 'Polygon' || chain === 'BNB Chain' || chain === 'Avalanche') {
    return `${chain} fees usually run $0.05-0.60 per transaction`;
  }
  return `${chain} fees usually run $0.10-1.00 per transaction`;
}

function capitalTier(tvl: number): string {
  if (tvl >= 500_000_000) return '$500-$2,000';
  if (tvl >= 150_000_000) return '$250-$1,000';
  if (tvl >= 50_000_000) return '$100-$500';
  if (tvl >= 15_000_000) return '$50-$250';
  return '$25-$150';
}

interface Playbook {
  core: string;
  cadence: string;
  risk: string;
}

const PLAYBOOKS: Record<string, Playbook> = {
  Dexs: {
    core: 'add liquidity to the two deepest pools (a stablecoin pair and the main volatile pair) and route 3-5 real swaps a week through them',
    cadence: 'rebalance pool weights once a week and harvest any fee or points accrual',
    risk: 'impermanent loss on the volatile pair; keep that leg under 30% of the position and exit if the pool APR halves for two straight weeks',
  },
  Lending: {
    core: 'supply a stablecoin to the largest market, borrow a small amount against it (under 40% loan-to-value), repay, and repeat so both sides of the book see activity',
    cadence: 'check collateral health twice a week and top up before the health factor drops under 1.6',
    risk: 'liquidation if collateral falls fast; keep the buffer above 1.6 and set a price alert that costs nothing but 5 minutes to configure',
  },
  Yield: {
    core: 'deposit into the flagship vault, let rewards auto-compound, and add a second smaller deposit two weeks later so the account shows duration, not a single touch',
    cadence: 'review the vault APY and strategy changes every Sunday, about 15 minutes',
    risk: 'strategy or depeg risk inside the vault; split across two vaults when the position passes $500 and exit if TVL drops 25% in a week',
  },
  'Yield Aggregator': {
    core: 'route deposits through the aggregator into two different underlying strategies instead of one, so usage spans the product surface',
    cadence: 'compare net APY after fees every two weeks and move only when the gap beats 2 percentage points',
    risk: 'double smart-contract exposure (aggregator plus strategy); cap any single strategy at half the position',
  },
  Derivatives: {
    core: 'open small, fully-collateralised positions in both directions over separate weeks and provide margin liquidity if the venue has a liquidity pool',
    cadence: 'close or roll positions weekly; never leave a leveraged position unattended over a weekend',
    risk: 'liquidation and funding-rate flips; keep leverage at or under 3x and size each trade under 5% of the farm budget',
  },
  CDP: {
    core: 'lock collateral, mint the stablecoin at a conservative ratio (above 200%), use it in one partner protocol, then repay part of the debt to show the full cycle',
    cadence: 'check the collateral ratio twice a week and the stablecoin peg daily for the first month',
    risk: 'peg loss and liquidation; hold a 15% reserve outside the CDP to top up collateral within an hour if the ratio slides',
  },
  RWA: {
    core: 'complete any identity or eligibility checks the issuer requires, buy the smallest lot of the tokenised asset, and hold through at least one distribution cycle',
    cadence: 'check distribution notices monthly and reinvest payouts within a week of receipt',
    risk: 'issuer, custody and redemption risk; confirm redemption terms in writing before sizing past $250 and keep the position under 10% of the farm budget',
  },
  'Onchain Capital Allocator': {
    core: 'deposit into the allocator vault and stay through at least two allocation cycles so the position earns whatever points or fee share tracks duration',
    cadence: 'read the allocation report each cycle (about 20 minutes) and note where capital moved',
    risk: 'allocator discretion risk; exit if allocations concentrate into one strategy above 60% or reporting stops for a cycle',
  },
  'Risk Curators': {
    core: 'deposit into the curator-managed vault with the longest track record, and a second smaller deposit into a newer vault the same curator runs',
    cadence: 'review curator risk-parameter changes weekly; curators publish them, reading takes about 10 minutes',
    risk: 'curator parameter changes can raise risk overnight; set a weekly reminder and exit within 48 hours of any collateral whitelist expansion you cannot verify',
  },
  'Basis Trading': {
    core: 'run the cash-and-carry leg the venue is built for: hold spot (or the spot-equivalent vault share) against the offsetting short, sized so funding, not direction, drives returns',
    cadence: 'check funding rates every 2-3 days and rebalance when the basis moves more than 3 percentage points',
    risk: 'funding can flip negative and margin can be called; keep 25% of the position in reserve and close if funding stays negative for 5 days',
  },
  'Staking Pool': {
    core: 'stake through the pool rather than directly, claim or restake rewards at least twice, and use the pool receipt token in one partner protocol if supported',
    cadence: 'check validator or pool performance weekly, about 10 minutes, and restake on a fixed day',
    risk: 'slashing and lock-up risk; confirm the unbonding period before staking and never stake funds needed within that window plus 7 days',
  },
};

const GENERIC_PLAYBOOK: Playbook = {
  core: 'use the core product the way a real user would: deposit, transact, and return on separate days so the account shows repeated genuine usage',
  cadence: 'return once a week for about 20 minutes to repeat the core action and check for new features or quests',
  risk: 'smart-contract risk on a young protocol; start at the low end of the range and only scale after 4 clean weeks',
};

function farmSteps(p: Protocol, rank: number): string[] {
  const book = PLAYBOOKS[p.category ?? ''] ?? GENERIC_PLAYBOOK;
  const chains = p.chains.length > 0 ? p.chains : ['Ethereum'];
  const first = chains[0]!;
  const second = chains.length > 1 ? chains[1]! : null;
  const capital = capitalTier(p.tvl_usd);
  const h = slugHash(p.slug);
  const weeklyMinutes = 15 + (h % 4) * 10;
  const weeks = 6 + (h % 5);
  const chainPlan = second === null
    ? `Work on ${first} (${gasNote(first)}).`
    : `Start on ${first} (${gasNote(first)}); mirror a smaller position on ${second} in week 3 (${gasNote(second)}) so activity spans two chains.`;
  const steps = [
    `Set up a fresh wallet, fund it with ${capital} plus a gas buffer, and ${chainPlan} Budget about 30 minutes and under $5 in bridge fees for this step.`,
    `Core position: ${book.core}. Size it inside the ${capital} range for this protocol's TVL tier and keep the first transaction small (about $10) to verify the flow before committing the rest.`,
    `Cadence for ${weeks} weeks: ${book.cadence}. That is roughly ${weeklyMinutes} minutes a week; skip a week rather than forcing a transaction you do not understand.`,
    `Points and quests: check the protocol's points page, quests and announcements every Monday (about 10 minutes) and complete only free, on-chain tasks; never pay for boosts or buy third-party points.`,
    `Risk guard: ${book.risk}. Write the exit trigger down before depositing and review it at the weekly check-in.`,
    `Exit and claim check: at week ${weeks}, withdraw a small test amount (about $10) to confirm withdrawals work, then check the official claim or snapshot announcements weekly; claim only through links from the protocol's own site and budget 15 minutes plus gas for the claim.`,
  ];
  void rank;
  return steps;
}

// ---------------------------------------------------------------- radar build

export function buildRadar(snap: Snapshot): Radar {
  const watch = new Set(snap.watchlist);
  const live = snap.protocols.filter((p) => !recordsNoToken(p));
  const preToken = snap.protocols.filter(recordsNoToken);

  const ratiosByCategory = new Map<string, number[]>();
  const allRatios: number[] = [];
  for (const p of live) {
    if (p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0) {
      const ratio = p.mcap_usd / p.tvl_usd;
      allRatios.push(ratio);
      const cat = p.category ?? 'Uncategorized';
      const list = ratiosByCategory.get(cat) ?? [];
      list.push(ratio);
      ratiosByCategory.set(cat, list);
    }
  }
  allRatios.sort((a, b) => a - b);
  const globalMedian = median(allRatios);

  const categoryNames = new Set<string>();
  for (const p of snap.protocols) categoryNames.add(p.category ?? 'Uncategorized');
  const categories: CategoryStat[] = [...categoryNames].sort().map((category) => {
    const list = (ratiosByCategory.get(category) ?? []).slice().sort((a, b) => a - b);
    const n = list.length;
    const med = n > 0 ? median(list) : null;
    const shrunk = med === null ? globalMedian : (n / (n + 6)) * med + (6 / (n + 6)) * globalMedian;
    return { category, n, median: med === null ? null : round4(med), multiple: round4(Math.max(0.05, Math.min(10, shrunk))) };
  });
  const statByCategory = new Map(categories.map((c) => [c.category, c]));

  const asOfDay = dayNumber(snap.as_of);
  const rankable = preToken.filter(isRankable);

  interface Scored {
    p: Protocol;
    implied: number;
    ageDays: number | null;
    stat: CategoryStat;
    growth: number;
    maturity: number;
    breadth: number;
  }
  const scored: Scored[] = rankable.map((p) => {
    const stat = statByCategory.get(p.category ?? 'Uncategorized')!;
    const ageDays = p.listed_at === null ? null : Math.max(0, asOfDay - dayNumber(p.listed_at));
    const growth = growthFactor(p.change_7d);
    const maturity = maturityFactor(ageDays);
    const breadth = breadthFactor(p.chains.length);
    const implied = Math.round(p.tvl_usd * stat.multiple * growth * maturity * breadth);
    return { p, implied, ageDays, stat, growth, maturity, breadth };
  });
  scored.sort((a, b) => (b.implied - a.implied) || bySlug(a.p, b.p));

  const rows: BoardRow[] = [];
  let previous = Number.POSITIVE_INFINITY;
  scored.forEach((s, i) => {
    let value = Math.min(s.implied, 100_000_000_000_000);
    if (value >= previous) value = previous - 1;
    if (value < 1) value = 1;
    previous = value;
    rows.push({
      slug: s.p.slug,
      name: s.p.name,
      rank: i + 1,
      implied_value_usd: value,
      farm_steps: farmSteps(s.p, i + 1),
      category: s.p.category ?? 'Uncategorized',
      chains: s.p.chains.slice(),
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      age_days: s.ageDays,
      listed_at: s.p.listed_at,
      watchlist: watch.has(s.p.slug),
      grade: gradeOf(s.p),
      tier: tierOf(s.p.tvl_usd),
      momentum: momentumOf(s.p.change_7d),
      thesis: thesisOf(s.p, s.ageDays, s.stat.multiple),
      multiple: s.stat.multiple,
      category_median: s.stat.median,
      category_n: s.stat.n,
      global_median: round4(globalMedian),
      growth_factor: round4(s.growth),
      maturity_factor: round4(s.maturity),
      breadth_factor: round4(s.breadth),
    });
  });

  const liveTop: LiveRow[] = live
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
    .sort((a, b) => (b.mcap_usd - a.mcap_usd) || bySlug(a, b))
    .slice(0, 12);

  return {
    as_of: snap.as_of,
    floor_usd: snap.floor_usd,
    scanned: snap.protocols.length,
    pre_token: preToken.length,
    live_count: live.length,
    rankable: rows.length,
    watchlist_total: snap.watchlist.length,
    watchlist_covered: rows.filter((r) => r.watchlist).length,
    global_median: round4(globalMedian),
    categories,
    rows,
    live_top: liveTop,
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

export function dataScript(radar: Radar): string {
  return `window.RADAR_DATA = ${JSON.stringify(radar)};\n`;
}
