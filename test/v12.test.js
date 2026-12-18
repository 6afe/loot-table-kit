import { fileURLToPath } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  createRng,
  createLootTable,
  weightedPickMany,
  pityOdds,
  simulatePity,
  simulateLootTable,
} from "../src/index.js";

const PITY = { baseRate: 0.006, softPityStart: 74, softPityIncrement: 0.06, hardPity: 90 };

test("weightedPickMany with and without replacement", () => {
  const entries = [{ item: "a", weight: 1 }, { item: "never", weight: 0 }];
  assert.deepEqual(weightedPickMany(createRng("x"), entries, 5), ["a", "a", "a", "a", "a"]);

  const distinct = weightedPickMany(
    createRng("y"),
    [{ item: "a", weight: 90 }, { item: "b", weight: 10 }, { item: "c", weight: 1 }],
    3,
    { replace: false },
  );
  assert.deepEqual([...distinct].sort(), ["a", "b", "c"]);

  // uniqueBy merges entries that share an item id.
  const merged = weightedPickMany(
    createRng("z"),
    [{ item: { id: 1 }, weight: 1 }, { item: { id: 1 }, weight: 1 }, { item: { id: 2 }, weight: 1 }],
    2,
    { replace: false, uniqueBy: (item) => item.id },
  );
  assert.deepEqual(merged.map((i) => i.id).sort(), [1, 2]);
});

test("rollDistinct drops distinct entries, weighted", () => {
  const table = createLootTable([
    { item: "gold", rarity: "common", min: 5, max: 50 },
    { item: "sword", rarity: "rare" },
    { item: "egg", rarity: "mythic" },
    { item: "disabled", weight: 0 },
  ]);
  const drops = table.rollDistinct(3, createRng("chest-1"));
  assert.deepEqual(drops.map((d) => d.item).sort(), ["egg", "gold", "sword"]);
  const gold = drops.find((d) => d.item === "gold");
  assert.ok(gold.quantity >= 5 && gold.quantity <= 50);
  assert.throws(() => table.rollDistinct(4, createRng("chest-1")), /distinct entries/);
  // Deterministic for a seed.
  assert.deepEqual(table.rollDistinct(2, createRng("chest-2")), table.rollDistinct(2, createRng("chest-2")));
});

test("pityOdds is an exact, complete odds table", () => {
  const rows = pityOdds(PITY);
  assert.equal(rows.length, 90);
  assert.equal(rows[0].rate, 0.006);
  assert.ok(rows[73].rate > rows[72].rate); // soft pity starts at 74
  assert.equal(rows[89].rate, 1);
  assert.equal(rows[89].cumulative, 1);
  const total = rows.reduce((sum, r) => sum + r.exact, 0);
  assert.ok(Math.abs(total - 1) < 1e-9);
  for (let i = 1; i < rows.length; i++) {
    assert.ok(rows[i].cumulative >= rows[i - 1].cumulative);
  }
});

test("simulatePity distribution matches the exact expectation", () => {
  const sim = simulatePity({ ...PITY, trials: 20000, seed: "sim" });
  assert.equal(sim.trials, 20000);
  assert.ok(Math.abs(sim.mean - sim.expectedAttempts) < 1);
  assert.ok(sim.max <= 90);
  assert.ok(sim.median <= sim.p90 && sim.p90 <= sim.p99 && sim.p99 <= sim.max);
  const histogramTotal = Object.values(sim.histogram).reduce((a, b) => a + b, 0);
  assert.equal(histogramTotal, 20000);
  // Same seed, same simulation.
  assert.equal(simulatePity({ ...PITY, trials: 100, seed: "sim" }).mean,
    simulatePity({ ...PITY, trials: 100, seed: "sim" }).mean);
  assert.throws(() => simulatePity({ ...PITY, trials: 0 }), /trials/);
});

test("simulateLootTable compares observed vs exact rates", () => {
  const sim = simulateLootTable(
    [{ item: "common", weight: 90 }, { item: "rare", weight: 10 }],
    { rolls: 20000, seed: "balance" },
  );
  assert.equal(sim.results.reduce((sum, r) => sum + r.count, 0), 20000);
  const common = sim.results.find((r) => r.item === "common");
  assert.equal(common.expectedPercent, 90);
  assert.ok(Math.abs(common.observedPercent - 90) < 2);
  assert.equal(sim.degreesOfFreedom, 1);
  assert.ok(Number.isFinite(sim.chiSquare) && sim.chiSquare >= 0);
});

test("ghanima CLI: pity simulator, odds, sim, legacy alias", () => {
  const bin = fileURLToPath(new URL("../bin/ghanima.js", import.meta.url));
  const legacy = fileURLToPath(new URL("../bin/loot-table-kit.js", import.meta.url));
  const pity = execFileSync("node", [bin, "pity", "--seed", "sim", "--trials", "500"], { encoding: "utf8" });
  assert.match(pity, /average attempts per success:/);
  assert.match(pity, /median \d+, p90 \d+, p99 \d+/);
  const custom = execFileSync(
    "node",
    [bin, "pity", "--seed", "sim", "--trials", "100", "--base-rate", "0.5", "--hard-pity", "5", "--soft-start", "3", "--soft-increment", "0.2"],
    { encoding: "utf8" },
  );
  assert.match(custom, /hard pity guarantees <= 5/);
  const odds = execFileSync("node", [bin, "odds"], { encoding: "utf8" });
  assert.match(odds, /cumulative%/);
  const sim = execFileSync("node", [bin, "sim", "--seed", "s", "--count", "200"], { encoding: "utf8" });
  assert.match(sim, /chi-square/);
  assert.equal(execFileSync("node", [legacy, "--version"], { encoding: "utf8" }).trim(), "1.2.0");
});
