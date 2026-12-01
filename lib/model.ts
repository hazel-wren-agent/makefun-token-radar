// The token radar's model (radar-2): one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and every
// rankable pre-token protocol below that floor: the early rows the radar exists to find. A protocol
// is pre-token when its index entry records no token (no market cap, no CoinGecko id, no symbol).
// Pre-token protocols above the floor that the watchlist rule leaves out (wrapped, staked or bridged
// products of a token that already trades, exchange products, versioned pools) are not ranked: they
// are set aside with the reason, and the dashboard shows them apart. The snapshot's live-token
// protocols are kept apart too, shown at the market's own values, never mixed into the ranked board.
//
// Implied value follows only from the snapshot's own figures:
//
//   multiple   = the category's calibrated multiple: the median market-cap / TVL ratio of the
//                snapshot's own live-token protocols in the same category, shrunk toward the
//                global median by sample size and capped to a sane band. It is what the market
//                itself pays for a launched protocol of this kind, measured on this snapshot.
//   growth     = clamp(change_7d, -60, 120) per cent;  growthMult = 1 + (growth / 100) x 0.40
//   maturity   = 0.6 + min(age_days, 1095) / 1095 x 0.4   (age_days unknown: 365)
//   breadth    = 1 + 0.02 x min(chains - 1, 8): a protocol live on more chains has more surface
//                for a launch to reach.
//   implied    = max(1, round(tvl_usd x multiple x growthMult x maturity x breadth))
//
// No protocol name is ever special-cased: the same function scores every row, and the dashboard
// states the calibration table the multiples came from.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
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

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's tunable constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  breadth_weight: number;
  breadth_max_extra_chains: number;
  shrink_k: number;
  multiple_floor: number;
  multiple_cap: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.4,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
  breadth_weight: 0.02,
  breadth_max_extra_chains: 8,
  shrink_k: 4,
  multiple_floor: 0.02,
  multiple_cap: 2.5,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** One category's calibration: the launched peers the multiple was measured on. */
export interface CalibrationEntry {
  category: string;
  samples: number;
  median_multiple: number;
  multiple: number;
}

/** The whole calibration: every category's multiple, plus the global fallback they shrink toward. */
export interface Calibration {
  global_median: number;
  global_samples: number;
  entries: CalibrationEntry[];
}

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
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
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's view of one board row: the figures, the factors, the reason and the farm plan. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  base_multiple: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
  on_watchlist: boolean;
  why: string;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** A pre-token protocol the board does not rank, with the reason it is set aside. */
export interface AsideRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  reason: string;
}

/** Everything the dashboard needs: the board, the live set, the set-aside set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  calibration: Calibration;
  universe: { protocols: number; pre_token: number; live_token: number };
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  aside_size: number;
  rows: RadarRow[];
  live: LiveRow[];
  aside: AsideRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The median of a non-empty list of numbers. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * The calibration: for every category, the market-cap / TVL ratios of the snapshot's live-token
 * protocols in it. A category's multiple is its median ratio shrunk toward the global median by
 * its sample size, so a category with two launched peers borrows most of its multiple from the
 * market as a whole and one with thirty stands nearly on its own.
 */
export function calibrate(snapshot: Snapshot, model: ModelConstants = MODEL): Calibration {
  const ratiosByCategory = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (isPreToken(p) || p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    all.push(ratio);
    const key = p.category ?? 'Other';
    const list = ratiosByCategory.get(key);
    if (list === undefined) ratiosByCategory.set(key, [ratio]);
    else list.push(ratio);
  }
  const globalMedian = all.length > 0 ? median(all) : 0.2;
  const entries: CalibrationEntry[] = [];
  for (const [category, ratios] of ratiosByCategory) {
    const med = median(ratios);
    const shrunk = (ratios.length * med + model.shrink_k * globalMedian) / (ratios.length + model.shrink_k);
    entries.push({
      category,
      samples: ratios.length,
      median_multiple: round4(med),
      multiple: round4(Math.min(model.multiple_cap, Math.max(model.multiple_floor, shrunk))),
    });
  }
  entries.sort((a, b) => (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));
  return { global_median: round4(globalMedian), global_samples: all.length, entries };
}

/** A category's calibrated multiple under a calibration; the global median when it has no peers. */
export function multipleFor(calibration: Calibration, category: string | null): { multiple: number; samples: number; median: number } {
  const key = category ?? 'Other';
  const entry = calibration.entries.find((e) => e.category === key);
  if (entry !== undefined) return { multiple: entry.multiple, samples: entry.samples, median: entry.median_multiple };
  return { multiple: calibration.global_median, samples: 0, median: calibration.global_median };
}

/** The factors and the implied value one protocol gets under `model` and `calibration`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  calibration: Calibration,
): { implied: number; baseMultiple: number; peers: number; peerMedian: number; growthPct: number; growthMult: number; maturityMult: number; breadthMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const breadthMult = 1 + model.breadth_weight * Math.min(Math.max(protocol.chains.length - 1, 0), model.breadth_max_extra_chains);
  const cal = multipleFor(calibration, protocol.category);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * cal.multiple * growthMult * maturityMult * breadthMult));
  return { implied, baseMultiple: cal.multiple, peers: cal.samples, peerMedian: cal.median, growthPct, growthMult, maturityMult, breadthMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

const PRODUCT_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Why a pre-token protocol is set aside rather than ranked, in the watchlist rule's own terms. */
export function asideReason(p: SnapshotProtocol): string {
  if (p.category === 'CEX') return 'An exchange order book: the record is the venue\u2019s own book, not a protocol waiting on a launch.';
  if (VERSIONED.test(p.name)) return 'A versioned release of another protocol: any launch belongs to the parent protocol, not to this pool.';
  if (p.category === 'Bridge' || p.category === 'Canonical Bridge') return 'A bridge for assets that already trade: the token it moves exists, so there is no launch to come.';
  if (p.category === 'Liquid Staking' || p.category === 'Liquid Restaking' || p.category === 'Restaked BTC') return 'A staking product of an asset that already trades: the receipt is the product, not a token still to come.';
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return 'Its name states the product: a wrapped or staked form of an asset that already trades.';
  if (EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x))) return 'An exchange\u2019s own product: the exchange decides its tokens, and this record names none of its own.';
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return 'A product of a token that already trades, not a protocol still waiting on a launch of its own.';
  return 'Above the watchlist floor, and left off the ranked board by the same rule that drew the watchlist.';
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL, calibration: Calibration = calibrate(snapshot, model)): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but
  // the board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every rankable pre-token protocol below the watchlist floor. No TVL cap: the
  // radar's job is to find the early ones, and a cap would blind it to all but the largest.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => ({ p, ...impliedValue(p, snapshot.as_of, model, calibration) }));
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: s.baseMultiple,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      breadth_multiplier: round4(s.breadthMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The gas token a chain settles in, for the chains a farmer meets most. */
function gasToken(chain: string): string {
  if (chain === 'Solana') return 'SOL';
  if (chain === 'Bitcoin') return 'BTC';
  if (chain === 'Tron') return 'TRX';
  if (chain === 'BSC' || chain === 'opBNB') return 'BNB';
  if (chain === 'Polygon' || chain === 'Polygon zkEVM') return 'POL';
  if (chain === 'Avalanche') return 'AVAX';
  if (chain === 'Near') return 'NEAR';
  if (chain === 'Sui') return 'SUI';
  if (chain === 'Aptos') return 'APT';
  if (chain === 'Sei') return 'SEI';
  if (chain === 'Mantle') return 'MNT';
  if (chain === 'Fantom' || chain === 'Sonic') return 'the chain\u2019s gas token';
  return 'ETH';
}

/** What one transaction costs on a chain, in the plain terms a farmer budgets by. */
function gasCost(chain: string): string {
  if (chain === 'Ethereum') return 'about $8 of mainnet gas at typical fees';
  if (chain === 'Solana') return 'well under $0.05 of Solana fees';
  if (chain === 'Bitcoin') return 'about $1 of Bitcoin network fees';
  return `under $1 of gas on ${chain}`;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 500;
  if (p.tvl_usd >= 1_000_000_000) return 250;
  if (p.tvl_usd >= 250_000_000) return 150;
  if (p.tvl_usd >= 50_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The shape of a protocol's business, which decides its farm actions and its risk line. */
type Kind = 'lending' | 'dex' | 'bridge' | 'staking' | 'restaking' | 'cdp' | 'curator' | 'allocator' | 'yield' | 'derivatives' | 'rwa' | 'stable' | 'btc' | 'chain' | 'prediction' | 'insurance' | 'payments' | 'index' | 'basis' | 'other';

function kindOf(p: SnapshotProtocol): Kind {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('canonical bridge') || c.includes('bridge')) return 'bridge';
  if (c.includes('liquid restaking') || c.includes('restaking')) return 'restaking';
  if (c.includes('liquid staking') || c.includes('staking')) return 'staking';
  if (c.includes('curator')) return 'curator';
  if (c.includes('allocator')) return 'allocator';
  if (c.includes('cdp') || c.includes('collateral')) return 'cdp';
  if (c.includes('lend')) return 'lending';
  if (c.includes('interest rate')) return 'derivatives';
  if (c.includes('derivative') || c.includes('perpetual')) return 'derivatives';
  if (c.includes('basis')) return 'basis';
  if (c.includes('dex') || c.includes('liquidity manager')) return 'dex';
  if (c.includes('yield') || c.includes('farm') || c.includes('leveraged')) return 'yield';
  if (c.includes('rwa')) return 'rwa';
  if (c.includes('stable')) return 'stable';
  if (c.includes('btc')) return 'btc';
  if (c.includes('prediction')) return 'prediction';
  if (c.includes('insurance')) return 'insurance';
  if (c.includes('payment') || c.includes('card')) return 'payments';
  if (c.includes('index')) return 'index';
  if (c.includes('chain')) return 'chain';
  return 'other';
}

/** The primary qualifying action for a protocol of this kind, in words a farmer can follow. */
function actionFor(kind: Kind, p: SnapshotProtocol, capital: number, chain: string): string {
  const name = p.name;
  switch (kind) {
    case 'lending': return `Supply $${capital} of USDC to ${name}'s largest market on ${chain} and leave the supply position open.`;
    case 'dex': return `Provide $${capital} of liquidity to ${name}'s deepest USDC pool on ${chain} and keep the LP position open.`;
    case 'bridge': return `Bridge $${capital} of USDC from Ethereum to ${chain} through ${name}, then use the bridged funds in one app on the far side.`;
    case 'staking': return `Stake $${capital} of ${gasToken(chain) === 'ETH' ? 'ETH' : 'the chain\u2019s staking asset'} through ${name} on ${chain} and keep the staking receipt in the wallet.`;
    case 'restaking': return `Deposit $${capital} of a supported staking asset into ${name} on ${chain} and hold the restaked position.`;
    case 'cdp': return `Deposit $${capital} of collateral into ${name} on ${chain} and mint no more than a third of its value as the protocol's stablecoin, so the position keeps a wide safety margin.`;
    case 'curator': return `Deposit $${capital} of USDC into one of ${name}'s curated vaults on ${chain} and keep the vault shares.`;
    case 'allocator': return `Allocate $${capital} of USDC to a ${name} vault on ${chain} and keep the shares it issues.`;
    case 'yield': return `Deposit $${capital} of USDC into ${name}'s main vault on ${chain} and turn on auto-compounding if it offers it.`;
    case 'derivatives': return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position, sized so a stopped-out trade cannot take the deposit.`;
    case 'rwa': return `Mint $${capital} of ${name}'s yield asset on ${chain} after its onboarding and hold the asset in the wallet.`;
    case 'stable': return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it rather than swapping out.`;
    case 'btc': return `Deposit $${capital} of BTC-denominated value into ${name} on ${chain} and hold the position it issues.`;
    case 'chain': return `Bridge $${capital} of USDC to ${name} and make it the wallet's working chain: one deposit into its largest app counts more than idle funds.`;
    case 'prediction': return `Fund $${capital} and take one position in ${name}'s most liquid market, then hold it to settlement.`;
    case 'insurance': return `Buy $${capital} of cover from ${name} on ${chain} for a position you actually hold, and keep the policy to expiry.`;
    case 'payments': return `Route $${capital} of ordinary spending or transfers through ${name} over the month instead of a one-off deposit.`;
    case 'index': return `Mint $${capital} of ${name}'s index token on ${chain} and hold it.`;
    case 'basis': return `Deposit $${capital} of USDC into ${name}'s basis vault on ${chain} and keep the position while funding stays positive.`;
    default: return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
  }
}

/** The second qualifying action: the move that makes the wallet look like a user, not a passer-by. */
function secondActionFor(kind: Kind, p: SnapshotProtocol, chain: string): string {
  const name = p.name;
  switch (kind) {
    case 'lending': return `Borrow no more than 30% against the supply for one week, then repay in full: a completed borrow-and-repay is the activity lending markets count.`;
    case 'dex': return `Make two ordinary swaps through ${name} in the same week, in sizes a real user would trade, rather than one round trip.`;
    case 'bridge': return `Bridge a small amount back the other way once, so the wallet has a completed round trip and not a one-way deposit.`;
    case 'staking': return `Claim the staking rewards once and restake them, so the wallet shows a full cycle of the protocol's own loop.`;
    case 'restaking': return `Claim any points or rewards ${name} shows for the position and restake the proceeds once.`;
    case 'cdp': return `Repay a slice of the minted stablecoin and mint it again a week later, keeping the collateral ratio wide throughout.`;
    case 'curator': return `Split a second, smaller deposit across a second ${name} vault on ${chain}, so the wallet uses the curator the way its own users do.`;
    case 'allocator': return `Move a small part of the allocation between two ${name} strategies once, following its own rebalancing route.`;
    case 'yield': return `Claim the vault's rewards once and redeposit them, rather than letting them sit idle.`;
    case 'derivatives': return `Close the hedge and open one fresh small position the following week: volume with a flat book is what perps venues record.`;
    case 'rwa': return `Redeem a small slice once and mint it back, so the wallet has used both directions of ${name}'s door.`;
    case 'stable': return `Spend or transfer a small amount of the stable asset once, then top the holding back up: circulation is the activity stablecoin issuers see.`;
    case 'btc': return `Withdraw a small slice once and deposit it back, proving the round trip while the main position stays.`;
    case 'chain': return `Use a second app on ${name} in the same week: a swap or a small deposit, so the wallet is active on the chain and not parked.`;
    case 'prediction': return `Take one position in a second market on ${name}, in a different category from the first.`;
    case 'insurance': return `Renew or extend the cover once before it lapses, keeping an unbroken insured window.`;
    case 'payments': return `Keep the flow going for a second month at ordinary size: payment products count continuity, not a single burst.`;
    case 'index': return `Redeem a small slice once and mint it back, so both directions of ${name}'s issuance are on the wallet.`;
    case 'basis': return `Check the funding rate weekly and note it in the farm log: the exit signal for a basis position is funding turning negative.`;
    default: return `Repeat the deposit once on a second week, so the wallet's activity spans more than a single day.`;
  }
}

/** The weekly cadence line for this kind of protocol. */
function cadenceFor(kind: Kind, p: SnapshotProtocol): string {
  const name = p.name;
  switch (kind) {
    case 'lending': return `Check the position's health weekly and make one small action, a top-up supply or a partial repay, so no week passes idle.`;
    case 'dex': return `Make one swap a week through ${name} at ordinary size, and check the pool's range or share before you leave it.`;
    case 'bridge': return `Bridge one small amount a week in either direction: bridges count distinct active weeks, not one large transfer.`;
    case 'curator':
    case 'allocator': return `Review the vault's allocation weekly and claim any rewards ${name} posts, so the shares keep compounding.`;
    case 'derivatives': return `Keep one small position open each week and log the margin: consistent weeks count more than one large day.`;
    case 'chain': return `Do one ordinary transaction a week on ${name} (a swap, a deposit or a vote), so the wallet reads as a resident, not a visitor.`;
    default: return `Make one qualifying action each week on ${name}, such as a deposit, a claim or a vote, so the activity is spread across snapshots.`;
  }
}

/** The risk line for this kind of protocol: the way this farm actually loses money. */
function riskFor(kind: Kind, p: SnapshotProtocol): string {
  const name = p.name;
  switch (kind) {
    case 'lending': return `Risk: a borrowed position can be liquidated if collateral falls; keep the borrow small, and never farm ${name} with funds you cannot leave locked.`;
    case 'dex': return `Risk: liquidity positions earn fees but carry impermanent loss when prices move apart; a USDC pair halves that risk, it does not remove it.`;
    case 'bridge': return `Risk: a bridge is a contract holding other people's money; keep bridged sums modest and prefer ${name}'s own interface over aggregators you do not know.`;
    case 'staking':
    case 'restaking': return `Risk: staking receipts can trade below the asset they claim, and restaking adds slashing exposure; size the position so an exit at a discount is survivable.`;
    case 'cdp': return `Risk: the minted position is liquidated if collateral falls past the protocol's line; the one-third mint in step two is the buffer, keep it.`;
    case 'curator':
    case 'allocator': return `Risk: a curated vault is only as good as its curator's allocations; read ${name}'s vault breakdown before the deposit, not after.`;
    case 'yield': return `Risk: vault yield is variable and the share price can fall with the strategy; check what the vault holds before treating its rate as income.`;
    case 'derivatives': return `Risk: margin positions can be stopped out in minutes on a volatile day; the hedge in step two is sized to lose small, keep it that way.`;
    case 'rwa': return `Risk: real-world-asset tokens depend on an off-chain issuer's reporting and redemption window; confirm how redemptions work before minting more.`;
    case 'stable': return `Risk: a stable asset can depeg; hold no more in ${name}'s asset than you would hold in any single issuer.`;
    case 'btc': return `Risk: wrapped and synthetic BTC products carry custodian and bridge risk on top of Bitcoin's own price moves.`;
    case 'chain': return `Risk: a young chain's apps are young contracts; keep per-app deposits small until the chain has a longer record.`;
    case 'prediction': return `Risk: a prediction position can settle at zero; treat the stake as spent when you place it.`;
    case 'insurance': return `Risk: cover pays on the insurer's terms, not on your loss alone; read the policy wording for what counts as a claim.`;
    case 'payments': return `Risk: payment products hold balances with a company, not a contract; keep working balances small and withdraw regularly.`;
    case 'index': return `Risk: an index token is the basket's risk in one asset; check the basket's weights before holding more.`;
    case 'basis': return `Risk: a basis trade bleeds when funding turns negative; the weekly funding check in step three is the exit discipline, follow it.`;
    default: return `Risk: every position here is a smart contract that can fail or be exploited; farm only with funds whose loss would not change your plans.`;
  }
}

/** The trend sentence for the hold step, from the protocol's own seven-day figure. */
function trendFor(p: SnapshotProtocol): string {
  if (p.change_7d === null) return 'DefiLlama reports no seven-day TVL change for it, so size by the base plan and nothing more.';
  const pct = `${p.change_7d > 0 ? '+' : ''}${p.change_7d.toFixed(1)}%`;
  if (p.change_7d >= 10) return `Its TVL climbed ${pct} in seven days: momentum is on the farmer's side, but do not add size after a spike.`;
  if (p.change_7d <= -10) return `Its TVL fell ${pct} in seven days: keep the position small enough that a further slide never forces an exit.`;
  return `Its TVL moved ${pct} in seven days, roughly flat: a steady book, sized by the plan below and no larger.`;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (kind of business, chains, TVL, age, seven-day trend), never from
 * a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const kind = kindOf(p);
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasCost(chain);
  const multiChain = p.chains.length >= 3 ? ` It runs on ${p.chains.length} chains; ${chain} is the cheapest door in this plan.` : '';
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, fund it with ${gasToken(chain)} for gas on ${chain}, and keep its seed phrase offline.${multiChain}`,
      cost: gas,
      time: '10 minutes',
    },
    {
      text: actionFor(kind, p, capital, chain),
      cost: `$${capital} of capital and ${gas}`,
      time: '15 minutes to set up',
    },
    {
      text: secondActionFor(kind, p, chain),
      cost: gas,
      time: '10 minutes, one week after step two',
    },
    {
      text: cadenceFor(kind, p),
      cost: `${gas}, each week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot. ${trendFor(p)}`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open ${p.name}'s own points or rewards page and claim only from the link it publishes; a claim that asks for a fee or a signature on an unknown page is a drain, not a reward.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `${riskFor(kind, p)} Write the wallet, the dates and every transaction in a farm log, and exit by the same route you entered.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** One line of reasoning for a row: why the model ranks it where it does, in its own figures. */
export function whyLine(p: SnapshotProtocol, cal: { multiple: number; samples: number; median: number }, growthMult: number, maturityMult: number, breadthMult: number, age: number | null): string {
  const cat = p.category ?? 'uncategorised';
  const base = cal.samples > 0
    ? `priced at ${cal.multiple.toFixed(2)}x TVL, the multiple the market pays for launched ${cat} protocols (median ${cal.median.toFixed(2)}x over ${cal.samples} of them in this snapshot, shrunk toward the market median)`
    : `priced at ${cal.multiple.toFixed(2)}x TVL, the market-wide median multiple, because this snapshot holds no launched ${cat} protocol to measure`;
  const growth = p.change_7d === null ? 'no seven-day growth on record' : `${p.change_7d > 0 ? '+' : ''}${p.change_7d.toFixed(1)}% in seven days (x${growthMult.toFixed(2)})`;
  const ageText = age === null ? 'an unrecorded age, scored as one year' : `${age >= 365 ? `${(age / 365).toFixed(1)} years` : `${age} days`} with no token (x${maturityMult.toFixed(2)})`;
  const breadth = p.chains.length > 1 ? `, live on ${p.chains.length} chains (x${breadthMult.toFixed(2)})` : '';
  return `It is ${base}; ${growth}; ${ageText}${breadth}.`;
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** The pre-token protocols the board does not rank, with their reasons, largest first. */
export function asideRows(snapshot: Snapshot, boardSlugs: Set<string>): AsideRow[] {
  return snapshot.protocols
    .filter((p) => isPreToken(p) && !boardSlugs.has(p.slug))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      reason: asideReason(p),
    }));
}

/** A board row's dashboard form: the figures, the factors, the reason and the farm plan itself. */
export function radarRow(row: BoardRow, snapshot: Snapshot, calibration: Calibration): RadarRow {
  const p = bySlug(snapshot.protocols).get(row.slug)!;
  const cal = multipleFor(calibration, row.category);
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    base_multiple: row.model.base_multiple,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
    on_watchlist: snapshot.watchlist.includes(row.slug),
    why: whyLine(p, cal, row.model.growth_multiplier, row.model.maturity_multiplier, row.model.breadth_multiplier, row.age_days),
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const calibration = calibrate(snapshot, model);
  const board = buildBoard(snapshot, model, calibration);
  const live = liveRows(snapshot);
  const boardSlugs = new Set(board.map((r) => r.slug));
  const aside = asideRows(snapshot, boardSlugs);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    calibration,
    universe: {
      protocols: snapshot.protocols.length,
      pre_token: snapshot.protocols.filter(isPreToken).length,
      live_token: snapshot.protocols.filter((p) => !isPreToken(p)).length,
    },
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    aside_size: aside.length,
    rows: board.map((row) => radarRow(row, snapshot, calibration)),
    live,
    aside,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
