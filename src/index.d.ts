export type Seed = string | number;

export interface Rng {
  readonly seed: Seed;
  /** Next float in [0, 1). */
  next(): number;
  /** Float in [min, max). */
  float(min?: number, max?: number): number;
  /** Integer in [min, max], inclusive. */
  int(min: number, max: number): number;
  /** True with the given probability (0..1). */
  chance(probability: number): boolean;
  pick<T>(array: readonly T[]): T;
  /** Shuffled copy; input is not mutated. */
  shuffle<T>(array: readonly T[]): T[];
  /** Generator position (32-bit integer) for save files. */
  getState(): number;
  /** Resume from a value returned by getState(). */
  setState(state: number): void;
  /** Independent derived stream; consumes one parent value. */
  fork(label: string | number): Rng;
}

export declare function createRng(seed?: Seed): Rng;

/** An rng from createRng(), or any () => [0,1) function. */
export type RngLike = Rng | (() => number);

export interface WeightedEntry<T> {
  item: T;
  weight: number;
}

export declare function weightedPick<T>(rng: RngLike, entries: WeightedEntry<T>[]): T;
export declare function weightedSample<T>(
  rng: RngLike,
  entries: WeightedEntry<T>[],
  count: number,
): T[];

export type Rarity =
  | "common" | "uncommon" | "rare" | "epic" | "legendary" | "mythic";

export interface RarityTier {
  rarity: Rarity;
  weight: number;
}

export declare const RARITY_TIERS: readonly RarityTier[];
export declare function rarityWeight(rarity: Rarity): number;

export interface LootEntry<T> {
  item: T;
  /** Relative weight; defaults to rarityWeight(rarity), else 1. */
  weight?: number;
  rarity?: Rarity;
  /** Quantity range for stackable drops (default 1..1). */
  min?: number;
  max?: number;
}

export interface LootRoll<T> {
  item: T;
  quantity: number;
  rarity: Rarity | null;
  weight: number;
}

export interface LootProbability<T> {
  item: T;
  rarity: Rarity | null;
  weight: number;
  probability: number;
}

export interface LootTable<T> {
  readonly entries: readonly Required<LootEntry<T>>[];
  readonly totalWeight: number;
  roll(rng?: RngLike): LootRoll<T>;
  rollMany(count: number, rng?: RngLike): LootRoll<T>[];
  /** Distinct entries without replacement, weighted. */
  rollDistinct(count: number, rng?: RngLike): LootRoll<T>[];
  /** New table keeping entries where predicate is true. */
  filter(predicate: (entry: Required<LootEntry<T>>) => boolean): LootTable<T>;
  /** New table with weights from fn(entry); undefined keeps the weight. */
  reweight(fn: (entry: Required<LootEntry<T>>) => number | undefined): LootTable<T>;
  probabilities(): LootProbability<T>[];
  expectedQuantities(): Array<{
    item: T;
    rarity: string | null;
    probability: number;
    expectedQuantity: number;
  }>;
}

export declare function createLootTable<T>(
  entries: LootEntry<T>[],
  options?: { rng?: RngLike },
): LootTable<T>;

export interface PityOptions {
  /** Base success rate in (0, 1], e.g. 0.006 for 0.6%. */
  baseRate: number;
  /** Guaranteed success on or before this attempt number. */
  hardPity: number;
  /** Attempt number where the soft-pity ramp begins. */
  softPityStart?: number | null;
  /** Rate added per attempt once soft pity starts. */
  softPityIncrement?: number;
  /** Restore a saved attempt counter. */
  attempts?: number;
}

export interface PityRollResult {
  success: boolean;
  /** Rate this roll used. */
  rate: number;
  /** Attempt number this roll was (before reset on success). */
  attempts: number;
}

export interface PityTracker {
  readonly nextRate: number;
  readonly state: {
    attempts: number;
    baseRate: number;
    hardPity: number;
    softPityStart: number | null;
    softPityIncrement: number;
  };
  roll(rng: RngLike): PityRollResult;
  probabilityWithin(n: number): number;
  expectedAttempts(): number;
  reset(): void;
}

export declare function createPityTracker(options: PityOptions): PityTracker;

export interface BannerOptions extends PityOptions {
  /** Chance a top-rarity success is the featured item. Default 0.5. */
  featuredRate?: number;
  /** Restore the saved "next success is guaranteed featured" flag. */
  guaranteed?: boolean;
  /** After losing the coin flip, guarantee the next success. Default true. */
  guaranteeAfterLoss?: boolean;
}

export interface BannerRollResult extends PityRollResult {
  /** Success AND it is the featured item. */
  featured: boolean;
  /** Whether this roll was already under the guarantee. */
  guaranteed: boolean;
}

export interface BannerTracker {
  readonly nextRate: number;
  readonly state: PityTracker["state"] & {
    featuredRate: number;
    guaranteed: boolean;
    guaranteeAfterLoss: boolean;
  };
  roll(rng: RngLike): BannerRollResult;
  /** Exact probability of the featured item within n attempts. */
  probabilityWithin(n: number): number;
  /** Exact expected attempts until the featured item. */
  expectedAttempts(): number;
  reset(): void;
}

export declare function createBannerTracker(options: BannerOptions): BannerTracker;

export interface DiceResult {
  total: number;
  /** Every die rolled. */
  rolls: number[];
  /** Dice that counted toward the total (after kh/kl). */
  kept: number[];
  modifier: number;
  notation: string;
}

export declare function rollDice(notation: string, rng: RngLike): DiceResult;

export interface ShuffleBag<T> {
  /** Next item; undefined when exhausted and refill is false. */
  draw(): T | undefined;
  remaining(): number;
  reset(): void;
}

export declare function shuffleBag<T>(
  items: readonly T[],
  rng: RngLike,
  options?: { refill?: boolean; avoidRepeat?: boolean },
): ShuffleBag<T>;

export declare function weightedPickMany<T>(
  rng: RngLike,
  entries: WeightedEntry<T>[],
  count: number,
  options?: { replace?: boolean; uniqueBy?: (item: T) => unknown },
): T[];

export interface PityOddsRow {
  attempt: number;
  rate: number;
  /** P(success lands exactly on this attempt). */
  exact: number;
  /** P(success by this attempt). */
  cumulative: number;
}

/** Exact per-attempt pity odds table (no simulation). */
export declare function pityOdds(options: PityOptions): PityOddsRow[];

export interface PitySimulation {
  trials: number;
  seed: Seed | null;
  mean: number;
  median: number;
  p90: number;
  p99: number;
  min: number;
  max: number;
  expectedAttempts: number;
  histogram: Record<number, number>;
}

export declare function simulatePity(
  options: PityOptions & { trials?: number; seed?: Seed; rng?: RngLike },
): PitySimulation;

export interface LootSimulation<T> {
  rolls: number;
  seed: Seed | null;
  results: Array<{
    item: T;
    rarity: string | null;
    probability: number;
    expectedPercent: number;
    count: number;
    observedPercent: number;
  }>;
  chiSquare: number;
  degreesOfFreedom: number;
}

export declare function simulateLootTable<T>(
  tableOrEntries: LootTable<T> | LootEntry<T>[],
  options?: { rolls?: number; seed?: Seed; rng?: RngLike },
): LootSimulation<T>;

declare const ghanima: {
  createRng: typeof createRng;
  weightedPick: typeof weightedPick;
  weightedSample: typeof weightedSample;
  weightedPickMany: typeof weightedPickMany;
  createLootTable: typeof createLootTable;
  RARITY_TIERS: typeof RARITY_TIERS;
  rarityWeight: typeof rarityWeight;
  createPityTracker: typeof createPityTracker;
  createBannerTracker: typeof createBannerTracker;
  pityOdds: typeof pityOdds;
  simulatePity: typeof simulatePity;
  simulateLootTable: typeof simulateLootTable;
  rollDice: typeof rollDice;
  shuffleBag: typeof shuffleBag;
};
export default ghanima;
