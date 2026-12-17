/**
 * loot-table-kit — deterministic loot/drop systems for games.
 *
 * Everything here is seedable: the same seed always produces the same
 * sequence, on every machine. That makes drops reproducible for bug
 * reports, replays, anti-cheat verification, and unit tests.
 *
 * Zero dependencies. ESM. Works in Node, browsers, and game engines
 * that run JavaScript (Phaser, PixiJS, Cocos, Construct, ...).
 */

// ---------------------------------------------------------------- RNG

/**
 * Hash a string seed to a 32-bit unsigned integer (FNV-1a + finalizer).
 * Number seeds are coerced to uint32 directly.
 */
function hashSeed(seed) {
  if (typeof seed === "number") {
    if (!Number.isFinite(seed)) throw new TypeError("seed must be finite");
    return Math.floor(seed) >>> 0;
  }
  if (typeof seed === "string") {
    let h = 0x811c9dc5;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    // splitmix32-style finalizer for better avalanche on short strings
    h ^= h >>> 16;
    h = Math.imul(h, 0x21f0aaad);
    h ^= h >>> 15;
    h = Math.imul(h, 0x735a2d97);
    h ^= h >>> 15;
    return h >>> 0;
  }
  throw new TypeError("seed must be a string or a number");
}

/**
 * Create a seeded pseudo-random number generator (mulberry32).
 *
 * The same seed always yields the same sequence. Note: this is a fast
 * game PRNG, NOT a cryptographic RNG — never use it for security,
 * gambling certification, or anything an adversary profits from
 * predicting.
 *
 * @param {string|number} seed
 * @returns {{
 *   next(): number,
 *   int(min: number, max: number): number,
 *   float(min?: number, max?: number): number,
 *   chance(probability: number): boolean,
 *   pick<T>(array: T[]): T,
 *   shuffle<T>(array: T[]): T[],
 *   fork(label: string|number): object,
 *   seed: string|number,
 * }}
 */
export function createRng(seed = 0) {
  let state = hashSeed(seed);

  function next() {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  const rng = {
    seed,
    next,
    /** Random float in [min, max). Defaults to [0, 1). */
    float(min = 0, max = 1) {
      if (!Number.isFinite(min) || !Number.isFinite(max) || !(max > min)) {
        throw new RangeError("min and max must be finite with max > min");
      }
      return min + next() * (max - min);
    },
    /** Random integer in [min, max], both inclusive. */
    int(min, max) {
      if (!Number.isInteger(min) || !Number.isInteger(max)) {
        throw new TypeError("min and max must be integers");
      }
      if (max < min) throw new RangeError("max must be >= min");
      if (max - min >= 4294967296) {
        throw new RangeError("int range must span fewer than 2^32 values");
      }
      return min + Math.floor(next() * (max - min + 1));
    },
    /** True with the given probability (0..1). */
    chance(probability) {
      if (!(probability >= 0 && probability <= 1)) {
        throw new RangeError("probability must be between 0 and 1");
      }
      return next() < probability;
    },
    /** Pick a uniformly random element. */
    pick(array) {
      if (!Array.isArray(array) || array.length === 0) {
        throw new TypeError("pick expects a non-empty array");
      }
      return array[Math.floor(next() * array.length)];
    },
    /** Return a shuffled copy (Fisher–Yates); input is not mutated. */
    shuffle(array) {
      if (!Array.isArray(array)) throw new TypeError("shuffle expects an array");
      const result = array.slice();
      for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
      }
      return result;
    },
    /**
     * Derive an independent stream from this one, e.g.
     * rng.fork("boss-drops") and rng.fork("chest") never interfere,
     * and adding a new system does not reshuffle existing sequences.
     * Forking consumes one value from the parent stream.
     */
    fork(label) {
      const parentValue = Math.floor(next() * 4294967296);
      return createRng(`${String(seed)}:${String(label)}:${parentValue}`);
    },
  };
  return rng;
}

/** Accept an rng object or a raw () => [0,1) function. */
function asNext(rng) {
  if (typeof rng === "function") return rng;
  if (rng && typeof rng.next === "function") return () => rng.next();
  throw new TypeError("rng must come from createRng() or be a () => number function");
}

// ------------------------------------------------------- weighted picks

function validateEntries(entries) {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new TypeError("entries must be a non-empty array of { item, weight }");
  }
  for (const entry of entries) {
    if (!entry || typeof entry !== "object" || !("item" in entry)) {
      throw new TypeError("each entry must be an object with an item");
    }
    if (typeof entry.weight !== "number" || !Number.isFinite(entry.weight) || entry.weight < 0) {
      throw new TypeError("each entry weight must be a finite non-negative number");
    }
  }
  const total = entries.reduce((sum, e) => sum + e.weight, 0);
  if (!(total > 0)) throw new RangeError("at least one entry must have weight > 0");
  return total;
}

/**
 * Pick one item with probability proportional to its weight.
 * Entries with weight 0 are never picked.
 */
export function weightedPick(rng, entries) {
  const next = asNext(rng);
  const total = validateEntries(entries);
  let roll = next() * total;
  for (const entry of entries) {
    roll -= entry.weight;
    if (roll < 0) return entry.item;
  }
  // Floating-point guard: return the last positive-weight entry.
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].weight > 0) return entries[i].item;
  }
}

/**
 * Pick `count` distinct items without replacement, weighted.
 * Uses exponential-race keys (Efraimidis–Spirakis), so heavier items
 * tend to appear earlier. Zero-weight entries are never sampled.
 */
export function weightedSample(rng, entries, count) {
  const next = asNext(rng);
  validateEntries(entries);
  if (!Number.isInteger(count) || count < 0) {
    throw new TypeError("count must be a non-negative integer");
  }
  const pool = entries.filter((e) => e.weight > 0);
  if (count > pool.length) {
    throw new RangeError(
      `cannot sample ${count} distinct items from ${pool.length} positive-weight entries`,
    );
  }
  return pool
    .map((entry) => ({ item: entry.item, key: Math.pow(next(), 1 / entry.weight) }))
    .sort((a, b) => b.key - a.key)
    .slice(0, count)
    .map((r) => r.item);
}

// ----------------------------------------------------------- loot table

/**
 * Standard rarity tiers with sensible default weights. Use them as a
 * starting point and tune per game — weights are relative, so
 * legendary at weight 1 vs common at 1000 means roughly 1 in ~1400.
 */
export const RARITY_TIERS = Object.freeze([
  { rarity: "common", weight: 1000 },
  { rarity: "uncommon", weight: 400 },
  { rarity: "rare", weight: 120 },
  { rarity: "epic", weight: 30 },
  { rarity: "legendary", weight: 5 },
  { rarity: "mythic", weight: 1 },
]);

/** Look up the default weight for a rarity name. */
export function rarityWeight(rarity) {
  const tier = RARITY_TIERS.find((t) => t.rarity === rarity);
  if (!tier) {
    throw new RangeError(
      `unknown rarity "${rarity}"; known: ${RARITY_TIERS.map((t) => t.rarity).join(", ")}`,
    );
  }
  return tier.weight;
}

/**
 * Create a loot table.
 *
 * Entries: [{ item, weight?, rarity?, min?, max? }]
 * - weight defaults to rarityWeight(rarity), or 1 when neither is given.
 * - min/max (default 1/1) roll a quantity for stackable drops.
 *
 * @example
 * const table = createLootTable([
 *   { item: "gold", rarity: "common", min: 5, max: 50 },
 *   { item: "potion", rarity: "uncommon" },
 *   { item: "dragon-sword", rarity: "legendary" },
 * ]);
 * const rng = createRng("player-42:boss-7");
 * table.roll(rng); // { item: "gold", quantity: 23, rarity: "common", weight: 1000 }
 */
export function createLootTable(entries, options = {}) {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new TypeError("entries must be a non-empty array");
  }
  const normalized = entries.map((entry) => {
    if (!entry || typeof entry !== "object" || !("item" in entry)) {
      throw new TypeError("each entry must be an object with an item");
    }
    const weight =
      entry.weight ?? (entry.rarity ? rarityWeight(entry.rarity) : 1);
    if (typeof weight !== "number" || !Number.isFinite(weight) || weight < 0) {
      throw new TypeError("entry weight must be a finite non-negative number");
    }
    const min = entry.min ?? 1;
    const max = entry.max ?? min;
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max < min) {
      throw new RangeError("entry min/max must be integers with 0 <= min <= max");
    }
    return { ...entry, weight, min, max };
  });
  const totalWeight = validateEntries(normalized);
  const defaultRng = options.rng ?? null;

  function resolveRng(rng) {
    const chosen = rng ?? defaultRng;
    if (!chosen) {
      throw new TypeError(
        "pass an rng to roll(rng), or set options.rng in createLootTable — loot must be seeded to stay reproducible",
      );
    }
    return chosen;
  }

  const table = {
    entries: Object.freeze(normalized.slice()),
    totalWeight,

    /** Roll once. Returns { item, quantity, rarity, weight }. */
    roll(rng) {
      const chosen = resolveRng(rng);
      const next = asNext(chosen);
      let roll = next() * totalWeight;
      let picked = normalized[normalized.length - 1];
      for (const entry of normalized) {
        roll -= entry.weight;
        if (roll < 0) {
          picked = entry;
          break;
        }
      }
      const quantity =
        picked.max > picked.min
          ? picked.min + Math.floor(next() * (picked.max - picked.min + 1))
          : picked.min;
      return {
        item: picked.item,
        quantity,
        rarity: picked.rarity ?? null,
        weight: picked.weight,
      };
    },

    /** Roll `count` times; returns an array of roll results. */
    rollMany(count, rng) {
      if (!Number.isInteger(count) || count < 0) {
        throw new TypeError("count must be a non-negative integer");
      }
      const chosen = resolveRng(rng);
      return Array.from({ length: count }, () => table.roll(chosen));
    },

    /**
     * Exact probability of each entry (weight / totalWeight),
     * sorted most-likely first. Use this in design docs and to
     * display honest drop rates to players.
     */
    /**
     * Expected quantity of each entry per roll
     * (probability * mean quantity), most valuable first.
     */
    expectedQuantities() {
      return normalized
        .map((entry) => ({
          item: entry.item,
          rarity: entry.rarity ?? null,
          probability: entry.weight / totalWeight,
          expectedQuantity:
            (entry.weight / totalWeight) * ((entry.min + entry.max) / 2),
        }))
        .sort((a, b) => b.expectedQuantity - a.expectedQuantity);
    },

    probabilities() {
      return normalized
        .map((entry) => ({
          item: entry.item,
          rarity: entry.rarity ?? null,
          weight: entry.weight,
          probability: entry.weight / totalWeight,
        }))
        .sort((a, b) => b.probability - a.probability);
    },
  };
  return table;
}

// ------------------------------------------------------------ pity/gacha

/**
 * Gacha-style pity tracker: a guaranteed success by `hardPity`
 * attempts, with an optional soft-pity ramp before that.
 *
 * Rate model for attempt number n (1-based, counting attempts since
 * the last success):
 * - n >= hardPity            -> rate 1 (guaranteed)
 * - n >= softPityStart       -> baseRate + (n - softPityStart + 1) * softPityIncrement, capped at 1
 * - otherwise                -> baseRate
 *
 * @example
 * const pity = createPityTracker({
 *   baseRate: 0.006,        // 0.6% base
 *   softPityStart: 74,      // rate climbs from attempt 74
 *   softPityIncrement: 0.06,
 *   hardPity: 90,           // guaranteed by attempt 90
 * });
 * const result = pity.roll(rng); // { success, rate, attempts }
 * // persist pity.state.attempts in the save file between sessions
 */
export function createPityTracker(options = {}) {
  const {
    baseRate,
    hardPity,
    softPityStart = null,
    softPityIncrement = 0,
    attempts: initialAttempts = 0,
  } = options;

  if (!(baseRate > 0 && baseRate <= 1)) {
    throw new RangeError("baseRate must be in (0, 1]");
  }
  if (!Number.isInteger(hardPity) || hardPity < 1) {
    throw new RangeError("hardPity must be a positive integer");
  }
  if (softPityStart !== null) {
    if (!Number.isInteger(softPityStart) || softPityStart < 1 || softPityStart > hardPity) {
      throw new RangeError("softPityStart must be an integer between 1 and hardPity");
    }
    if (!(softPityIncrement >= 0)) {
      throw new RangeError("softPityIncrement must be >= 0");
    }
  }
  if (!Number.isInteger(initialAttempts) || initialAttempts < 0) {
    throw new RangeError("attempts must be a non-negative integer");
  }

  let attempts = initialAttempts;

  function rateForAttempt(n) {
    if (n >= hardPity) return 1;
    if (softPityStart !== null && n >= softPityStart) {
      return Math.min(1, baseRate + (n - softPityStart + 1) * softPityIncrement);
    }
    return baseRate;
  }

  return {
    /** Rate that the NEXT roll will use. */
    get nextRate() {
      return rateForAttempt(attempts + 1);
    },
    /** Serializable state; save `attempts` and pass it back on load. */
    get state() {
      return { attempts, baseRate, hardPity, softPityStart, softPityIncrement };
    },
    /**
     * Attempt once. On success the counter resets to 0.
     * Returns { success, rate, attempts } where attempts is the
     * attempt number this roll was (before any reset).
     */
    roll(rng) {
      const next = asNext(rng);
      attempts += 1;
      const rate = rateForAttempt(attempts);
      const success = rate >= 1 || next() < rate;
      const result = { success, rate, attempts };
      if (success) attempts = 0;
      return result;
    },
    /**
     * Exact probability of at least one success within the next
     * `n` attempts, from the current counter (soft/hard pity aware).
     */
    probabilityWithin(n) {
      if (!Number.isInteger(n) || n < 0) {
        throw new TypeError("n must be a non-negative integer");
      }
      let miss = 1;
      for (let i = 1; i <= n; i++) {
        miss *= 1 - rateForAttempt(attempts + i);
        if (miss === 0) break;
      }
      return 1 - miss;
    },
    /**
     * Exact expected number of attempts until the next success,
     * from the current counter. Use it to price banners honestly:
     * expected cost = expectedAttempts() * cost per pull.
     */
    expectedAttempts() {
      let expected = 0;
      let survival = 1; // P(no success before this attempt)
      for (let i = 1; ; i++) {
        expected += survival;
        survival *= 1 - rateForAttempt(attempts + i);
        if (survival === 0) return expected;
      }
    },
    /** Manually reset the counter (e.g. after a banner change). */
    reset() {
      attempts = 0;
    },
  };
}

// ------------------------------------------------------------------ dice

const DICE_PATTERN =
  /^\s*(\d*)\s*d\s*(\d+)\s*(?:(kh|kl)\s*(\d+))?\s*([+-]\s*\d+)?\s*$/i;

/**
 * Roll dice notation: "2d6+3", "d20", "1d8-1", "2d20kh1" (advantage:
 * keep highest 1), "2d20kl1" (disadvantage: keep lowest 1).
 *
 * Returns { total, rolls, kept, modifier, notation } where `rolls`
 * is every die rolled and `kept` is what counted toward the total.
 */
export function rollDice(notation, rng) {
  if (typeof notation !== "string") throw new TypeError("notation must be a string");
  const match = DICE_PATTERN.exec(notation);
  if (!match) {
    throw new SyntaxError(
      `invalid dice notation "${notation}"; expected forms like "2d6+3", "d20", "2d20kh1"`,
    );
  }
  const count = match[1] === "" ? 1 : Number.parseInt(match[1], 10);
  const sides = Number.parseInt(match[2], 10);
  const keepMode = match[3]?.toLowerCase() ?? null;
  const keepCount = match[4] ? Number.parseInt(match[4], 10) : null;
  const modifier = match[5] ? Number.parseInt(match[5].replace(/\s+/g, ""), 10) : 0;

  if (count < 1 || count > 1000) throw new RangeError("dice count must be 1..1000");
  if (sides < 2 || sides > 10000) throw new RangeError("dice sides must be 2..10000");
  if (keepMode && (keepCount < 1 || keepCount > count)) {
    throw new RangeError("keep count must be between 1 and the dice count");
  }

  const next = asNext(rng);
  const rolls = Array.from({ length: count }, () => 1 + Math.floor(next() * sides));
  let kept = rolls;
  if (keepMode) {
    const sorted = rolls.slice().sort((a, b) => (keepMode === "kh" ? b - a : a - b));
    kept = sorted.slice(0, keepCount);
  }
  const total = kept.reduce((sum, r) => sum + r, 0) + modifier;
  return { total, rolls, kept, modifier, notation: notation.trim() };
}

// ------------------------------------------------------------ shuffle bag

/**
 * Shuffle bag: draws every item exactly once before reshuffling.
 * Perfect for "no repeat until the pool is exhausted" drops,
 * rotating daily rewards, or boss attack patterns that must feel
 * fair instead of streaky.
 *
 * Options: { refill: true } (default) reshuffles automatically when
 * empty; with refill: false, draw() returns undefined when exhausted.
 */
export function shuffleBag(items, rng, options = {}) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new TypeError("items must be a non-empty array");
  }
  const next = asNext(rng);
  const refill = options.refill ?? true;
  // avoidRepeat: the first draw after a reshuffle never equals the
  // last draw before it (when the bag has >1 distinct item), so
  // players never see the same drop twice in a row across refills.
  const avoidRepeat = options.avoidRepeat ?? false;
  let bag = [];
  let lastDrawn;

  function reshuffle() {
    bag = items.slice();
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    if (avoidRepeat && bag.length > 1 && bag[bag.length - 1] === lastDrawn) {
      const swapWith = bag.findIndex((item) => item !== lastDrawn);
      if (swapWith !== -1) {
        [bag[bag.length - 1], bag[swapWith]] = [bag[swapWith], bag[bag.length - 1]];
      }
    }
  }
  reshuffle();

  return {
    /** Draw the next item. */
    draw() {
      if (bag.length === 0) {
        if (!refill) return undefined;
        reshuffle();
      }
      lastDrawn = bag.pop();
      return lastDrawn;
    },
    /** Items left before the next reshuffle. */
    remaining() {
      return bag.length;
    },
    /** Put everything back and reshuffle. */
    reset() {
      reshuffle();
    },
  };
}

export default {
  createRng,
  weightedPick,
  weightedSample,
  createLootTable,
  RARITY_TIERS,
  rarityWeight,
  createPityTracker,
  rollDice,
  shuffleBag,
};
