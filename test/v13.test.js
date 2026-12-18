import { test } from "node:test";
import assert from "node:assert/strict";
import { createRng, createBannerTracker, createPityTracker, createLootTable } from "../src/index.js";

test("rng getState/setState resumes the exact sequence", () => {
  const rng = createRng("save-me");
  for (let i = 0; i < 17; i++) rng.next();
  const saved = rng.getState();
  const expected = Array.from({ length: 5 }, () => rng.next());
  const other = createRng("different-seed");
  other.setState(saved);
  assert.deepEqual(Array.from({ length: 5 }, () => other.next()), expected);
  assert.ok(Number.isInteger(saved) && saved >= 0 && saved <= 0xffffffff);
});

test("rng setState rejects invalid values", () => {
  const rng = createRng(1);
  for (const bad of [-1, 1.5, 2 ** 32, NaN, "3"]) {
    assert.throws(() => rng.setState(bad), RangeError);
  }
});

const GENSHIN = { baseRate: 0.006, softPityStart: 74, softPityIncrement: 0.06, hardPity: 90 };

test("banner: featuredRate 1 behaves like plain pity", () => {
  const banner = createBannerTracker({ ...GENSHIN, featuredRate: 1 });
  const pity = createPityTracker(GENSHIN);
  assert.ok(Math.abs(banner.expectedAttempts() - pity.expectedAttempts()) < 1e-9);
  assert.ok(Math.abs(banner.probabilityWithin(60) - pity.probabilityWithin(60)) < 1e-12);
});

test("banner: exact expectation is 1.5x pity with 50/50 + guarantee", () => {
  const banner = createBannerTracker(GENSHIN);
  const pity = createPityTracker(GENSHIN);
  assert.ok(Math.abs(banner.expectedAttempts() - 1.5 * pity.expectedAttempts()) < 1e-6);
});

test("banner: lost flip makes the next success featured", () => {
  const banner = createBannerTracker({ baseRate: 1, hardPity: 1, featuredRate: 0.5 });
  // rng 0.9 on the flip => not featured (0.9 >= 0.5)
  const lose = banner.roll(() => 0.9);
  assert.deepEqual([lose.success, lose.featured, lose.guaranteed], [true, false, false]);
  assert.equal(banner.state.guaranteed, true);
  const win = banner.roll(() => 0.9);
  assert.deepEqual([win.success, win.featured, win.guaranteed], [true, true, true]);
  assert.equal(banner.state.guaranteed, false);
});

test("banner: guaranteeAfterLoss false never guarantees", () => {
  const banner = createBannerTracker({ baseRate: 1, hardPity: 1, guaranteeAfterLoss: false });
  banner.roll(() => 0.9);
  assert.equal(banner.state.guaranteed, false);
  assert.equal(banner.roll(() => 0.9).featured, false);
});

test("banner: state round-trips and guaranteed flag shortens the wait", () => {
  const rng = createRng("banner");
  const banner = createBannerTracker(GENSHIN);
  for (let i = 0; i < 40; i++) banner.roll(rng);
  const restored = createBannerTracker(banner.state);
  assert.deepEqual(restored.state, banner.state);
  assert.equal(restored.expectedAttempts(), banner.expectedAttempts());
  const fresh = createBannerTracker(GENSHIN);
  const g = createBannerTracker({ ...GENSHIN, guaranteed: true });
  assert.ok(g.expectedAttempts() < fresh.expectedAttempts());
  assert.ok(Math.abs(g.expectedAttempts() - createPityTracker(GENSHIN).expectedAttempts()) < 1e-6);
});

test("banner: exact probabilityWithin matches simulation", () => {
  const options = { baseRate: 0.05, softPityStart: 10, softPityIncrement: 0.1, hardPity: 20 };
  const rng = createRng("mc");
  const n = 25;
  const trials = 40000;
  let hits = 0;
  for (let t = 0; t < trials; t++) {
    const b = createBannerTracker(options);
    for (let i = 0; i < n; i++) if (b.roll(rng).featured) { hits++; break; }
  }
  const exact = createBannerTracker(options).probabilityWithin(n);
  assert.ok(Math.abs(hits / trials - exact) < 0.01, `${hits / trials} vs ${exact}`);
  assert.equal(createBannerTracker(options).probabilityWithin(0), 0);
  assert.equal(createBannerTracker(options).probabilityWithin(500), 1);
});

test("banner: validation", () => {
  assert.throws(() => createBannerTracker({ ...GENSHIN, featuredRate: 0 }), RangeError);
  assert.throws(() => createBannerTracker({ ...GENSHIN, featuredRate: 1.2 }), RangeError);
  assert.throws(() => createBannerTracker({ baseRate: 0, hardPity: 5 }), RangeError);
  assert.throws(() => createBannerTracker(GENSHIN).probabilityWithin(-1), TypeError);
});

const entries = [
  { item: "gold", rarity: "common" },
  { item: "potion", rarity: "uncommon" },
  { item: "sword", rarity: "legendary", level: 30 },
];

test("table.filter renormalises and keeps only matching entries", () => {
  const table = createLootTable(entries);
  const low = table.filter((e) => (e.level ?? 0) < 10);
  assert.deepEqual(low.entries.map((e) => e.item), ["gold", "potion"]);
  assert.ok(Math.abs(low.probabilities().reduce((s, p) => s + p.probability, 0) - 1) < 1e-12);
  assert.equal(table.entries.length, 3);
  assert.throws(() => table.filter(() => false), RangeError);
  assert.throws(() => table.filter("x"), TypeError);
});

test("table.reweight applies a luck bonus without mutating the original", () => {
  const table = createLootTable(entries);
  const lucky = table.reweight((e) => (e.rarity === "legendary" ? e.weight * 10 : undefined));
  const before = table.probabilities().find((p) => p.item === "sword").probability;
  const after = lucky.probabilities().find((p) => p.item === "sword").probability;
  assert.ok(after > before * 5);
  assert.equal(table.entries.find((e) => e.item === "sword").weight, 5);
  const noGold = table.reweight((e) => (e.item === "gold" ? 0 : undefined));
  const rng = createRng("r");
  assert.ok(noGold.rollMany(300, rng).every((d) => d.item !== "gold"));
});

test("table.filter keeps the default rng", () => {
  const table = createLootTable(entries, { rng: createRng(5) });
  assert.doesNotThrow(() => table.filter(() => true).roll());
});
