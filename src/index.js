/**
 * ghanima · غنيمة (formerly loot-table-kit) — deterministic
 * loot/drop systems for games.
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
     * Snapshot of the generator position (a 32-bit integer). Save it
     * in your save file and pass it to setState() on load to resume
     * the exact sequence mid-run.
     */
    getState() {
      return state >>> 0;
    },
    /** Resume from a value returned by getState(). */
    setState(value) {
      if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) {
        throw new RangeError("state must be an integer in [0, 2^32 - 1]");
      }
      state = value | 0;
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
     * Roll `count` DISTINCT entries without replacement, weighted
     * (exponential-race keys, like weightedSample) — e.g. a chest
     * that always drops 3 different items. Quantities still roll
     * per entry. Zero-weight entries are never picked; asking for
     * more distinct entries than exist throws.
     */
    rollDistinct(count, rng) {
      if (!Number.isInteger(count) || count < 0) {
        throw new TypeError("count must be a non-negative integer");
      }
      const chosen = resolveRng(rng);
      const next = asNext(chosen);
      const pool = normalized.filter((entry) => entry.weight > 0);
      if (count > pool.length) {
        throw new RangeError(
          `cannot roll ${count} distinct entries from ${pool.length} positive-weight entries`,
        );
      }
      return pool
        .map((entry) => ({ entry, key: Math.pow(next(), 1 / entry.weight) }))
        .sort((a, b) => b.key - a.key)
        .slice(0, count)
        .map(({ entry }) => ({
          item: entry.item,
          quantity: entry.max > entry.min
            ? entry.min + Math.floor(next() * (entry.max - entry.min + 1))
            : entry.min,
          rarity: entry.rarity ?? null,
          weight: entry.weight,
        }));
    },

    /**
     * New table keeping only entries where predicate(entry) is true
     * (e.g. level-gated drops). Weights are unchanged, so the
     * remaining entries renormalise. Throws if nothing is left.
     */
    filter(predicate) {
      if (typeof predicate !== "function") throw new TypeError("predicate must be a function");
      const kept = normalized.filter((e) => predicate(e));
      if (kept.length === 0) throw new RangeError("filter removed every entry");
      return createLootTable(kept, { rng: defaultRng });
    },

    /**
     * New table with weights replaced by fn(entry) -> number, e.g. a
     * luck bonus that boosts rare tiers. Returning 0 removes an entry
     * from the pool. Returning undefined keeps the entry's weight.
     */
    reweight(fn) {
      if (typeof fn !== "function") throw new TypeError("fn must be a function");
      return createLootTable(
        normalized.map((e) => ({ ...e, weight: fn(e) ?? e.weight })),
        { rng: defaultRng },
      );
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

function pityRateAt({ baseRate, hardPity, softPityStart, softPityIncrement }, n) {
  if (n >= hardPity) return 1;
  if (softPityStart !== null && n >= softPityStart) {
    return Math.min(1, baseRate + (n - softPityStart + 1) * softPityIncrement);
  }
  return baseRate;
}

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
  const rateForAttempt = (n) =>
    pityRateAt({ baseRate, hardPity, softPityStart, softPityIncrement }, n);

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

/**
 * Featured-banner tracker ("50/50 then guaranteed"): a pity tracker
 * whose successes are the top rarity, where each success is the
 * featured item with probability `featuredRate`; after losing the
 * coin flip the NEXT success is guaranteed featured (disable with
 * `guaranteeAfterLoss: false`).
 *
 * Takes every createPityTracker option plus:
 * - featuredRate (0..1, default 0.5)
 * - guaranteed (restore saved flag), guaranteeAfterLoss (default true)
 *
 * roll(rng) -> { success, featured, rate, attempts, guaranteed }.
 * probabilityWithin(n) / expectedAttempts() are exact for the
 * FEATURED item, from the current counter and guarantee flag.
 */
export function createBannerTracker(options = {}) {
  const {
    featuredRate = 0.5,
    guaranteed: initialGuaranteed = false,
    guaranteeAfterLoss = true,
    ...pityOptions
  } = options;
  if (!(featuredRate > 0 && featuredRate <= 1)) {
    throw new RangeError("featuredRate must be in (0, 1]");
  }
  const pity = createPityTracker(pityOptions); // validates the pity options
  const config = { ...pity.state };
  let guaranteed = Boolean(initialGuaranteed) && guaranteeAfterLoss;

  // Exact survival curve: S[n] = P(featured NOT yet obtained after n attempts).
  function* survival() {
    const { hardPity } = config;
    let dist = new Map([[pity.state.attempts * 2 + (guaranteed ? 1 : 0), 1]]);
    let miss = 1;
    yield miss;
    for (;;) {
      const nextDist = new Map();
      let mass = 0;
      for (const [key, p] of dist) {
        const a = key >> 1;
        const g = key & 1;
        const rate = pityRateAt(config, a + 1);
        if (rate < 1) {
          const k = (a + 1) * 2 + g;
          nextDist.set(k, (nextDist.get(k) ?? 0) + p * (1 - rate));
        }
        if (g) continue; // success while guaranteed = featured, absorbed
        const lose = p * rate * (1 - featuredRate);
        if (lose > 0) {
          const k = guaranteeAfterLoss ? 1 : 0; // counter reset to 0
          nextDist.set(k, (nextDist.get(k) ?? 0) + lose);
        }
      }
      for (const p of nextDist.values()) mass += p;
      miss = mass;
      yield miss;
      if (miss < 1e-15) return;
      dist = nextDist;
    }
  }

  return {
    get nextRate() {
      return pity.nextRate;
    },
    /** Serializable state; pass back as options to restore. */
    get state() {
      return { ...pity.state, featuredRate, guaranteed, guaranteeAfterLoss };
    },
    roll(rng) {
      const next = asNext(rng);
      const wasGuaranteed = guaranteed;
      const result = pity.roll(next);
      let featured = false;
      if (result.success) {
        if (wasGuaranteed) featured = true;
        else {
          featured = next() < featuredRate;
        }
        guaranteed = guaranteeAfterLoss && !featured;
      }
      return {
        success: result.success,
        featured,
        rate: result.rate,
        attempts: result.attempts,
        guaranteed: wasGuaranteed,
      };
    },
    /** Exact probability of the FEATURED item within the next n attempts. */
    probabilityWithin(n) {
      if (!Number.isInteger(n) || n < 0) {
        throw new TypeError("n must be a non-negative integer");
      }
      let i = 0;
      for (const s of survival()) {
        if (i === n) return 1 - s;
        i++;
      }
      return 1; // curve ended before n: certain by then
    },
    /** Exact expected attempts until the FEATURED item. */
    expectedAttempts() {
      let expected = 0;
      for (const s of survival()) expected += s;
      return expected;
    },
    reset() {
      pity.reset();
      guaranteed = false;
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

/* ------------------------------------------------------------------ */
/* Simulation & analytics (v1.2.0)                                    */
/* ------------------------------------------------------------------ */

/**
 * Pick `count` items weighted, with or without replacement.
 * Without replacement this is weightedSample; with replacement
 * (default) duplicates are allowed and zero-weight entries are
 * still never picked. `uniqueBy(item)` can dedupe by a key
 * (e.g. item.id) instead of entry identity when sampling without
 * replacement from entries that share an item.
 */
export function weightedPickMany(rng, entries, count, options = {}) {
  if (!Number.isInteger(count) || count < 0) {
    throw new TypeError("count must be a non-negative integer");
  }
  validateEntries(entries);
  if (options.replace !== false) {
    return Array.from({ length: count }, () => weightedPick(rng, entries));
  }
  const uniqueBy = options.uniqueBy;
  if (uniqueBy === undefined) return weightedSample(rng, entries, count);
  if (typeof uniqueBy !== "function") {
    throw new TypeError("uniqueBy must be a function");
  }
  // Merge entries sharing a key (weights add up), then sample.
  const merged = new Map();
  for (const entry of entries) {
    const key = uniqueBy(entry.item);
    const existing = merged.get(key);
    if (existing) existing.weight += entry.weight;
    else merged.set(key, { item: entry.item, weight: entry.weight });
  }
  return weightedSample(rng, [...merged.values()], count);
}

/**
 * Exact pity odds per attempt: for attempt n = 1..hardPity, the rate
 * that attempt uses, the probability success lands exactly on n, and
 * the cumulative probability of having succeeded by n. This is the
 * table to publish for honest drop-rate disclosure — no simulation.
 */
export function pityOdds(options = {}) {
  const tracker = createPityTracker({ ...options, attempts: 0 });
  const { hardPity } = tracker.state;
  const rows = [];
  let survival = 1; // P(no success before this attempt)
  for (let attempt = 1; attempt <= hardPity; attempt++) {
    const probe = createPityTracker({ ...options, attempts: attempt - 1 });
    const rate = probe.nextRate;
    const exact = survival * rate;
    survival *= 1 - rate;
    rows.push({ attempt, rate, exact, cumulative: 1 - survival });
  }
  return rows;
}

/**
 * Simulate a pity system over many independent chases and report
 * the distribution of attempts-to-success: mean, median, p90, p99,
 * min/max, plus the exact expectedAttempts() for comparison.
 * Deterministic for a given seed (or pass your own rng).
 *
 * options: pity options plus { trials = 10000, seed, rng }.
 */
export function simulatePity(options = {}) {
  const { trials = 10000, seed, rng: suppliedRng, ...pityOptions } = options;
  if (!Number.isInteger(trials) || trials < 1 || trials > 1_000_000) {
    throw new RangeError("trials must be an integer between 1 and 1000000");
  }
  const rng = suppliedRng ?? createRng(seed ?? "ghanima-pity");
  const tracker = createPityTracker(pityOptions);
  const expectedAttempts = tracker.expectedAttempts();
  const attemptsList = new Array(trials);
  for (let trial = 0; trial < trials; trial++) {
    for (;;) {
      const result = tracker.roll(rng);
      if (result.success) {
        attemptsList[trial] = result.attempts;
        break;
      }
    }
  }
  const sorted = attemptsList.slice().sort((a, b) => a - b);
  const percentile = (p) => sorted[Math.min(trials - 1, Math.floor(p * trials))];
  const mean = attemptsList.reduce((sum, n) => sum + n, 0) / trials;
  const histogram = {};
  for (const n of attemptsList) histogram[n] = (histogram[n] ?? 0) + 1;
  return {
    trials,
    seed: seed ?? null,
    mean,
    median: percentile(0.5),
    p90: percentile(0.9),
    p99: percentile(0.99),
    min: sorted[0],
    max: sorted[trials - 1],
    expectedAttempts,
    histogram,
  };
}

/**
 * Simulate a loot table and compare observed counts against the
 * exact expected probabilities, with a chi-square goodness-of-fit
 * statistic (lower = closer to the designed rates; compare against
 * degreesOfFreedom). Accepts a table from createLootTable or raw
 * entries. Deterministic for a given seed.
 *
 * options: { rolls = 10000, seed, rng }.
 */
export function simulateLootTable(tableOrEntries, options = {}) {
  const { rolls = 10000, seed, rng: suppliedRng } = options;
  if (!Number.isInteger(rolls) || rolls < 1 || rolls > 1_000_000) {
    throw new RangeError("rolls must be an integer between 1 and 1000000");
  }
  const table = Array.isArray(tableOrEntries)
    ? createLootTable(tableOrEntries)
    : tableOrEntries;
  if (!table || typeof table.rollMany !== "function" || typeof table.probabilities !== "function") {
    throw new TypeError("pass a loot table from createLootTable() or an entries array");
  }
  const rng = suppliedRng ?? createRng(seed ?? "ghanima-sim");
  const counts = new Map();
  for (const drop of table.rollMany(rolls, rng)) {
    counts.set(drop.item, (counts.get(drop.item) ?? 0) + 1);
  }
  let chiSquare = 0;
  const results = table.probabilities().map(({ item, rarity, probability }) => {
    const count = counts.get(item) ?? 0;
    const expected = probability * rolls;
    if (expected > 0) chiSquare += ((count - expected) ** 2) / expected;
    return {
      item, rarity, probability,
      expectedPercent: probability * 100,
      count,
      observedPercent: (count / rolls) * 100,
    };
  });
  return {
    rolls,
    seed: seed ?? null,
    results,
    chiSquare,
    degreesOfFreedom: Math.max(0, results.filter((r) => r.probability > 0).length - 1),
  };
}

export default {
  createRng,
  weightedPick,
  weightedSample,
  weightedPickMany,
  createLootTable,
  RARITY_TIERS,
  rarityWeight,
  createPityTracker,
  createBannerTracker,
  pityOdds,
  simulatePity,
  simulateLootTable,
  rollDice,
  shuffleBag,
};
