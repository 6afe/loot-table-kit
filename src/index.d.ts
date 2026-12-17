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

declare const lootTableKit: {
  createRng: typeof createRng;
  weightedPick: typeof weightedPick;
  weightedSample: typeof weightedSample;
  createLootTable: typeof createLootTable;
  RARITY_TIERS: typeof RARITY_TIERS;
  rarityWeight: typeof rarityWeight;
  createPityTracker: typeof createPityTracker;
  rollDice: typeof rollDice;
  shuffleBag: typeof shuffleBag;
};
export default lootTableKit;
