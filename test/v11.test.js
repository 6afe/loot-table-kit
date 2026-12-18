import { fileURLToPath } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  createRng, createPityTracker, createLootTable, shuffleBag, weightedPick,
} from "../src/index.js";

test("pity analytics are exact", () => {
  const flat = createPityTracker({ baseRate: 0.5, hardPity: 100 });
  assert.equal(flat.probabilityWithin(0), 0);
  assert.ok(Math.abs(flat.probabilityWithin(1) - 0.5) < 1e-12);
  assert.ok(Math.abs(flat.probabilityWithin(2) - 0.75) < 1e-12);
  const guaranteed = createPityTracker({ baseRate: 0.006, hardPity: 90 });
  assert.equal(guaranteed.probabilityWithin(90), 1);
  // expected attempts for flat 50% with far hard pity ~= 2
  assert.ok(Math.abs(flat.expectedAttempts() - 2) < 0.01);
  // hard pity caps expectation well below 1/baseRate
  const gacha = createPityTracker({
    baseRate: 0.006, softPityStart: 74, softPityIncrement: 0.06, hardPity: 90,
  });
  const expected = gacha.expectedAttempts();
  assert.ok(expected > 50 && expected < 75, `expected ${expected}`);
  // from attempt 89 the next pull is guaranteed
  const late = createPityTracker({ baseRate: 0.006, hardPity: 90, attempts: 89 });
  assert.equal(late.expectedAttempts(), 1);
  assert.equal(late.probabilityWithin(1), 1);
});

test("expectedQuantities", () => {
  const table = createLootTable([
    { item: "gold", weight: 3, min: 10, max: 20 },
    { item: "gem", weight: 1 },
  ]);
  const [gold, gem] = table.expectedQuantities();
  assert.equal(gold.item, "gold");
  assert.ok(Math.abs(gold.expectedQuantity - 0.75 * 15) < 1e-12);
  assert.ok(Math.abs(gem.expectedQuantity - 0.25) < 1e-12);
});

test("shuffleBag avoidRepeat prevents back-to-back repeats across refills", () => {
  const bag = shuffleBag(["a", "b", "c"], createRng("repeat-test"),
    { avoidRepeat: true });
  let previous = null;
  for (let i = 0; i < 300; i++) {
    const drawn = bag.draw();
    assert.notEqual(drawn, previous);
    previous = drawn;
  }
});

test("non-finite weights and ranges are rejected", () => {
  const rng = createRng(1);
  assert.throws(() => weightedPick(rng, [{ item: "x", weight: Infinity }]), TypeError);
  assert.throws(() => createLootTable([{ item: "x", weight: NaN }]), TypeError);
  assert.throws(() => rng.float(0, Infinity), RangeError);
  assert.throws(() => rng.int(0, 2 ** 32), RangeError);
});

test("CLI --version", () => {
  const bin = fileURLToPath(new URL("../bin/loot-table-kit.js", import.meta.url));
  const out = execFileSync(process.execPath, [bin, "--version"], { encoding: "utf8" });
  assert.equal(out.trim(), "1.2.0");
});
