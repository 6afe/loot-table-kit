import { fileURLToPath } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  createRng,
  weightedPick,
  weightedSample,
  createLootTable,
  RARITY_TIERS,
  rarityWeight,
  createPityTracker,
  rollDice,
  shuffleBag,
} from "../src/index.js";

// ------------------------------------------------------------------ RNG

test("same numeric seed produces the same sequence", () => {
  const a = createRng(42);
  const b = createRng(42);
  assert.deepEqual(
    Array.from({ length: 20 }, () => a.next()),
    Array.from({ length: 20 }, () => b.next()),
  );
});

test("same string seed produces the same sequence", () => {
  const a = createRng("player-42:boss-7");
  const b = createRng("player-42:boss-7");
  assert.deepEqual(
    Array.from({ length: 20 }, () => a.int(1, 100)),
    Array.from({ length: 20 }, () => b.int(1, 100)),
  );
});

test("different seeds produce different sequences", () => {
  const a = createRng("alpha");
  const b = createRng("beta");
  assert.notDeepEqual(
    Array.from({ length: 10 }, () => a.next()),
    Array.from({ length: 10 }, () => b.next()),
  );
});

test("next() stays in [0, 1)", () => {
  const rng = createRng("range");
  for (let i = 0; i < 10000; i++) {
    const v = rng.next();
    assert.ok(v >= 0 && v < 1, `out of range: ${v}`);
  }
});

test("int() is inclusive and stays in bounds", () => {
  const rng = createRng(7);
  const seen = new Set();
  for (let i = 0; i < 5000; i++) {
    const v = rng.int(1, 6);
    assert.ok(v >= 1 && v <= 6);
    seen.add(v);
  }
  assert.equal(seen.size, 6);
});

test("int() with min === max always returns min", () => {
  assert.equal(createRng(1).int(5, 5), 5);
});

test("int() rejects bad bounds", () => {
  const rng = createRng(1);
  assert.throws(() => rng.int(6, 1), RangeError);
  assert.throws(() => rng.int(1.5, 6), TypeError);
});

test("float() stays in [min, max)", () => {
  const rng = createRng(3);
  for (let i = 0; i < 1000; i++) {
    const v = rng.float(2, 3);
    assert.ok(v >= 2 && v < 3);
  }
});

test("chance(0) is always false and chance(1) always true", () => {
  const rng = createRng(9);
  for (let i = 0; i < 100; i++) {
    assert.equal(rng.chance(0), false);
    assert.equal(rng.chance(1), true);
  }
  assert.throws(() => rng.chance(1.5), RangeError);
});

test("pick returns elements from the array", () => {
  const rng = createRng("pick");
  const items = ["a", "b", "c"];
  for (let i = 0; i < 100; i++) assert.ok(items.includes(rng.pick(items)));
  assert.throws(() => rng.pick([]), TypeError);
});

test("shuffle is a permutation and does not mutate input", () => {
  const input = [1, 2, 3, 4, 5, 6, 7, 8];
  const out = createRng("shuffle").shuffle(input);
  assert.deepEqual(input, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(out.slice().sort((x, y) => x - y), input);
});

test("shuffle is deterministic for a seed", () => {
  const input = Array.from({ length: 20 }, (_, i) => i);
  assert.deepEqual(createRng("s").shuffle(input), createRng("s").shuffle(input));
});

test("fork produces independent deterministic streams", () => {
  const a1 = createRng("world").fork("chest");
  const a2 = createRng("world").fork("chest");
  const b = createRng("world").fork("boss");
  const seqA1 = Array.from({ length: 10 }, () => a1.next());
  assert.deepEqual(seqA1, Array.from({ length: 10 }, () => a2.next()));
  assert.notDeepEqual(seqA1, Array.from({ length: 10 }, () => b.next()));
});

test("createRng rejects invalid seeds", () => {
  assert.throws(() => createRng({}), TypeError);
  assert.throws(() => createRng(NaN), TypeError);
});

test("distribution sanity: mean of 100k draws is near 0.5", () => {
  const rng = createRng("distribution");
  let sum = 0;
  const n = 100000;
  for (let i = 0; i < n; i++) sum += rng.next();
  const mean = sum / n;
  assert.ok(mean > 0.49 && mean < 0.51, `mean ${mean}`);
});

// --------------------------------------------------------- weighted picks

test("weightedPick respects extreme weights", () => {
  const rng = createRng("weighted");
  const entries = [
    { item: "common", weight: 100000 },
    { item: "rare", weight: 1 },
  ];
  let rare = 0;
  for (let i = 0; i < 10000; i++) if (weightedPick(rng, entries) === "rare") rare++;
  assert.ok(rare < 5, `rare picked ${rare} times`);
});

test("weightedPick never picks zero-weight entries", () => {
  const rng = createRng("zero");
  const entries = [
    { item: "never", weight: 0 },
    { item: "always", weight: 1 },
  ];
  for (let i = 0; i < 100; i++) assert.equal(weightedPick(rng, entries), "always");
});

test("weightedPick distribution roughly matches weights (fixed seed)", () => {
  const rng = createRng("dist-check");
  const entries = [
    { item: "a", weight: 75 },
    { item: "b", weight: 25 },
  ];
  let a = 0;
  const n = 20000;
  for (let i = 0; i < n; i++) if (weightedPick(rng, entries) === "a") a++;
  const ratio = a / n;
  assert.ok(ratio > 0.72 && ratio < 0.78, `ratio ${ratio}`);
});

test("weightedPick validates entries", () => {
  const rng = createRng(1);
  assert.throws(() => weightedPick(rng, []), TypeError);
  assert.throws(() => weightedPick(rng, [{ item: "x", weight: -1 }]), TypeError);
  assert.throws(() => weightedPick(rng, [{ item: "x", weight: 0 }]), RangeError);
});

test("weightedSample returns distinct items", () => {
  const rng = createRng("sample");
  const entries = Array.from({ length: 10 }, (_, i) => ({ item: i, weight: i + 1 }));
  const sample = weightedSample(rng, entries, 4);
  assert.equal(sample.length, 4);
  assert.equal(new Set(sample).size, 4);
});

test("weightedSample of full pool returns every item once", () => {
  const entries = [
    { item: "a", weight: 1 },
    { item: "b", weight: 2 },
    { item: "c", weight: 3 },
  ];
  const sample = weightedSample(createRng("full"), entries, 3);
  assert.deepEqual(sample.slice().sort(), ["a", "b", "c"]);
});

test("weightedSample rejects impossible counts", () => {
  const entries = [{ item: "a", weight: 1 }, { item: "b", weight: 0 }];
  assert.throws(() => weightedSample(createRng(1), entries, 2), RangeError);
  assert.deepEqual(weightedSample(createRng(1), entries, 0), []);
});

test("weighted functions accept a raw function rng", () => {
  assert.equal(weightedPick(() => 0, [{ item: "x", weight: 1 }]), "x");
});

// ------------------------------------------------------------ loot table

const demoEntries = [
  { item: "gold", rarity: "common", min: 5, max: 50 },
  { item: "potion", rarity: "uncommon" },
  { item: "dragon-sword", rarity: "legendary" },
];

test("loot table roll returns item, quantity, rarity, weight", () => {
  const table = createLootTable(demoEntries);
  const drop = table.roll(createRng("loot"));
  assert.ok(["gold", "potion", "dragon-sword"].includes(drop.item));
  assert.ok(drop.quantity >= 1);
  assert.ok(drop.rarity);
  assert.ok(drop.weight > 0);
});

test("loot table is deterministic for a seed (replay)", () => {
  const table = createLootTable(demoEntries);
  const run = () => table.rollMany(25, createRng("replay-me"));
  assert.deepEqual(run(), run());
});

test("loot quantity stays within min/max", () => {
  const table = createLootTable([{ item: "gold", min: 5, max: 50 }]);
  const rng = createRng("qty");
  for (let i = 0; i < 1000; i++) {
    const { quantity } = table.roll(rng);
    assert.ok(quantity >= 5 && quantity <= 50);
  }
});

test("probabilities sum to 1 and are sorted descending", () => {
  const table = createLootTable(demoEntries);
  const probs = table.probabilities();
  const sum = probs.reduce((s, p) => s + p.probability, 0);
  assert.ok(Math.abs(sum - 1) < 1e-12);
  assert.ok(probs[0].probability >= probs[1].probability);
  assert.equal(probs[0].item, "gold");
});

test("rarity weights are applied by default", () => {
  const table = createLootTable(demoEntries);
  const byItem = Object.fromEntries(table.probabilities().map((p) => [p.item, p]));
  assert.equal(byItem.gold.weight, rarityWeight("common"));
  assert.equal(byItem["dragon-sword"].weight, rarityWeight("legendary"));
});

test("explicit weight overrides rarity weight", () => {
  const table = createLootTable([{ item: "x", rarity: "mythic", weight: 999 }]);
  assert.equal(table.probabilities()[0].weight, 999);
});

test("rollMany returns the requested count", () => {
  const table = createLootTable(demoEntries);
  assert.equal(table.rollMany(7, createRng("many")).length, 7);
  assert.deepEqual(table.rollMany(0, createRng("many")), []);
});

test("loot table requires a seeded rng", () => {
  const table = createLootTable(demoEntries);
  assert.throws(() => table.roll(), TypeError);
  const withDefault = createLootTable(demoEntries, { rng: createRng("default") });
  assert.ok(withDefault.roll().item);
});

test("loot table validates entries", () => {
  assert.throws(() => createLootTable([]), TypeError);
  assert.throws(() => createLootTable([{ item: "x", min: 5, max: 2 }]), RangeError);
  assert.throws(() => createLootTable([{ item: "x", rarity: "ultra" }]), RangeError);
});

test("RARITY_TIERS are ordered common to mythic with decreasing weights", () => {
  assert.equal(RARITY_TIERS[0].rarity, "common");
  assert.equal(RARITY_TIERS.at(-1).rarity, "mythic");
  for (let i = 1; i < RARITY_TIERS.length; i++) {
    assert.ok(RARITY_TIERS[i].weight < RARITY_TIERS[i - 1].weight);
  }
});

// ------------------------------------------------------------------ pity

test("hard pity guarantees success by the cap", () => {
  const pity = createPityTracker({ baseRate: 0.0001, hardPity: 90 });
  const rng = createRng("pity-hard");
  let result;
  let attempts = 0;
  do {
    result = pity.roll(rng);
    attempts++;
  } while (!result.success && attempts < 200);
  assert.ok(result.success);
  assert.ok(result.attempts <= 90, `took ${result.attempts}`);
});

test("hard pity attempt always has rate 1", () => {
  const pity = createPityTracker({ baseRate: 0.01, hardPity: 5, attempts: 4 });
  const result = pity.roll(createRng("guaranteed"));
  assert.equal(result.rate, 1);
  assert.equal(result.success, true);
  assert.equal(result.attempts, 5);
});

test("pity counter resets after success", () => {
  const pity = createPityTracker({ baseRate: 1, hardPity: 90 });
  const result = pity.roll(createRng("reset"));
  assert.equal(result.success, true);
  assert.equal(pity.state.attempts, 0);
});

test("soft pity ramps the rate", () => {
  const pity = createPityTracker({
    baseRate: 0.01,
    softPityStart: 3,
    softPityIncrement: 0.1,
    hardPity: 10,
    attempts: 2,
  });
  assert.ok(Math.abs(pity.nextRate - 0.11) < 1e-12);
});

test("nextRate is baseRate before soft pity", () => {
  const pity = createPityTracker({
    baseRate: 0.006,
    softPityStart: 74,
    softPityIncrement: 0.06,
    hardPity: 90,
  });
  assert.equal(pity.nextRate, 0.006);
});

test("pity state can be saved and restored", () => {
  const pity = createPityTracker({ baseRate: 0.001, hardPity: 90, attempts: 57 });
  const saved = pity.state;
  const restored = createPityTracker({ ...saved });
  assert.equal(restored.state.attempts, 57);
});

test("pity simulation average is sane (fixed seed)", () => {
  const pity = createPityTracker({
    baseRate: 0.006,
    softPityStart: 74,
    softPityIncrement: 0.06,
    hardPity: 90,
  });
  const rng = createRng("pity-sim");
  let successes = 0;
  let total = 0;
  let worst = 0;
  while (successes < 2000) {
    const r = pity.roll(rng);
    total++;
    if (r.success) {
      successes++;
      worst = Math.max(worst, r.attempts);
    }
  }
  const average = total / successes;
  assert.ok(average > 40 && average < 80, `average ${average}`);
  assert.ok(worst <= 90);
});

test("pity validates options", () => {
  assert.throws(() => createPityTracker({ baseRate: 0, hardPity: 90 }), RangeError);
  assert.throws(() => createPityTracker({ baseRate: 0.1, hardPity: 0 }), RangeError);
  assert.throws(
    () => createPityTracker({ baseRate: 0.1, hardPity: 10, softPityStart: 11 }),
    RangeError,
  );
});

test("pity reset() clears the counter", () => {
  const pity = createPityTracker({ baseRate: 0.001, hardPity: 90, attempts: 40 });
  pity.reset();
  assert.equal(pity.state.attempts, 0);
});

// ------------------------------------------------------------------ dice

test("rollDice 2d6+3 total equals rolls plus modifier", () => {
  const result = rollDice("2d6+3", createRng("dice"));
  assert.equal(result.rolls.length, 2);
  assert.equal(result.modifier, 3);
  assert.equal(result.total, result.rolls[0] + result.rolls[1] + 3);
  for (const roll of result.rolls) assert.ok(roll >= 1 && roll <= 6);
});

test("rollDice d20 defaults to one die", () => {
  const result = rollDice("d20", createRng("d20"));
  assert.equal(result.rolls.length, 1);
  assert.ok(result.total >= 1 && result.total <= 20);
});

test("rollDice supports negative modifiers", () => {
  const result = rollDice("1d8-1", createRng("neg"));
  assert.equal(result.modifier, -1);
  assert.equal(result.total, result.rolls[0] - 1);
});

test("rollDice kh1 keeps the highest (advantage)", () => {
  const result = rollDice("2d20kh1", createRng("adv"));
  assert.equal(result.kept.length, 1);
  assert.equal(result.kept[0], Math.max(...result.rolls));
  assert.equal(result.total, result.kept[0]);
});

test("rollDice kl1 keeps the lowest (disadvantage)", () => {
  const result = rollDice("2d20kl1", createRng("dis"));
  assert.equal(result.kept[0], Math.min(...result.rolls));
});

test("rollDice is deterministic for a seed", () => {
  assert.deepEqual(
    rollDice("4d6kh3+2", createRng("stats")),
    rollDice("4d6kh3+2", createRng("stats")),
  );
});

test("rollDice rejects invalid notation", () => {
  const rng = createRng(1);
  assert.throws(() => rollDice("banana", rng), SyntaxError);
  assert.throws(() => rollDice("2d", rng), SyntaxError);
  assert.throws(() => rollDice("0d6", rng), RangeError);
  assert.throws(() => rollDice("2d6kh3", rng), RangeError);
});

test("dice distribution sanity: 2d6 average near 7 (fixed seed)", () => {
  const rng = createRng("dice-dist");
  let sum = 0;
  const n = 20000;
  for (let i = 0; i < n; i++) sum += rollDice("2d6", rng).total;
  const mean = sum / n;
  assert.ok(mean > 6.8 && mean < 7.2, `mean ${mean}`);
});

// ------------------------------------------------------------ shuffle bag

test("shuffle bag draws every item once before repeating", () => {
  const items = ["a", "b", "c", "d", "e"];
  const bag = shuffleBag(items, createRng("bag"));
  const drawn = Array.from({ length: 5 }, () => bag.draw());
  assert.deepEqual(drawn.slice().sort(), items);
  assert.equal(bag.remaining(), 0);
});

test("shuffle bag refills automatically by default", () => {
  const bag = shuffleBag([1, 2], createRng("refill"));
  bag.draw();
  bag.draw();
  assert.ok([1, 2].includes(bag.draw()));
});

test("shuffle bag with refill:false returns undefined when empty", () => {
  const bag = shuffleBag(["only"], createRng("norefill"), { refill: false });
  assert.equal(bag.draw(), "only");
  assert.equal(bag.draw(), undefined);
});

test("shuffle bag reset restores all items", () => {
  const bag = shuffleBag([1, 2, 3], createRng("bagreset"));
  bag.draw();
  bag.reset();
  assert.equal(bag.remaining(), 3);
});

test("shuffle bag is deterministic for a seed", () => {
  const items = Array.from({ length: 10 }, (_, i) => i);
  const drawAll = () => {
    const bag = shuffleBag(items, createRng("bagseed"));
    return Array.from({ length: 10 }, () => bag.draw());
  };
  assert.deepEqual(drawAll(), drawAll());
});

// ------------------------------------------------------------------- CLI

const cli = fileURLToPath(new URL("../bin/loot-table-kit.js", import.meta.url));

test("CLI roll-dice is deterministic with a seed", () => {
  const run = () =>
    execFileSync("node", [cli, "roll-dice", "2d6+3", "--seed", "boss-7"], {
      encoding: "utf8",
    });
  assert.equal(run(), run());
  assert.match(run(), /total \d+/);
});

test("CLI loot prints drop rates and rolls", () => {
  const out = execFileSync("node", [cli, "loot", "--seed", "demo", "--count", "5"], {
    encoding: "utf8",
  });
  assert.match(out, /Drop rates:/);
  assert.match(out, /dragon-sword/);
});

test("CLI pity simulation respects hard pity", () => {
  const out = execFileSync("node", [cli, "pity", "--seed", "sim", "--trials", "200"], {
    encoding: "utf8",
  });
  assert.match(out, /average attempts per success/);
  assert.match(out, /worst case observed: \d+ attempts/);
});
