#!/usr/bin/env node
/**
 * ghanima CLI (formerly loot-table-kit)
 *
 *   ghanima roll-dice 2d6+3 [--seed x]
 *   ghanima loot [--seed x] [--count n]
 *   ghanima pity [--seed x] [--trials n]
 */
import { createRng, createLootTable, simulatePity, pityOdds, simulateLootTable, rollDice } from "../src/index.js";

const DEMO_TABLE = [
  { item: "gold", rarity: "common", min: 5, max: 50 },
  { item: "health-potion", rarity: "uncommon" },
  { item: "mana-potion", rarity: "uncommon" },
  { item: "steel-sword", rarity: "rare" },
  { item: "enchanted-bow", rarity: "epic" },
  { item: "dragon-sword", rarity: "legendary" },
  { item: "phoenix-egg", rarity: "mythic" },
];

function parseFlags(args) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--seed") flags.seed = args[++i];
    else if (args[i].startsWith("--")) flags[args[i].slice(2)] = Number(args[++i]);
    else if (false) {}
    else positional.push(args[i]);
  }
  return { flags, positional };
}

const [command, ...rest] = process.argv.slice(2);
if (command === "--version" || command === "-v") {
  console.log("1.2.0");
  process.exit(0);
}
const { flags, positional } = parseFlags(rest);
const seed = flags.seed ?? "ghanima-demo";
const rng = createRng(seed);

switch (command) {
  case "roll-dice": {
    const notation = positional[0] ?? "1d20";
    const result = rollDice(notation, rng);
    console.log(
      `${notation} (seed: ${seed}) -> total ${result.total} ` +
        `[rolls: ${result.rolls.join(", ")}${result.modifier ? `, modifier: ${result.modifier > 0 ? "+" : ""}${result.modifier}` : ""}]`,
    );
    break;
  }
  case "loot": {
    const count = flags.count ?? 10;
    const table = createLootTable(DEMO_TABLE);
    console.log(`Loot demo (seed: ${seed}, ${count} rolls)`);
    console.log("Drop rates:");
    for (const p of table.probabilities()) {
      console.log(`  ${p.item.padEnd(16)} ${p.rarity.padEnd(10)} ${(p.probability * 100).toFixed(3)}%`);
    }
    console.log("Rolls:");
    for (const drop of table.rollMany(count, rng)) {
      console.log(`  ${drop.item} x${drop.quantity} (${drop.rarity})`);
    }
    break;
  }
  case "pity": {
    const trials = flags.trials ?? 10000;
    const pityOptions = {
      baseRate: flags["base-rate"] ?? 0.006,
      softPityStart: flags["soft-start"] ?? 74,
      softPityIncrement: flags["soft-increment"] ?? 0.06,
      hardPity: flags["hard-pity"] ?? 90,
    };
    const sim = simulatePity({ ...pityOptions, trials, seed });
    console.log(`Pity simulation (seed: ${seed}, ${trials} trials)`);
    console.log(`  base rate ${pityOptions.baseRate}, soft pity from ${pityOptions.softPityStart} (+${pityOptions.softPityIncrement}/attempt), hard pity ${pityOptions.hardPity}`);
    console.log(`  average attempts per success: ${sim.mean.toFixed(2)} (exact expected: ${sim.expectedAttempts.toFixed(2)})`);
    console.log(`  median ${sim.median}, p90 ${sim.p90}, p99 ${sim.p99}, worst case observed: ${sim.max} attempts (hard pity guarantees <= ${pityOptions.hardPity})`);
    break;
  }
  case "odds": {
    const rows = pityOdds({
      baseRate: flags["base-rate"] ?? 0.006,
      softPityStart: flags["soft-start"] ?? 74,
      softPityIncrement: flags["soft-increment"] ?? 0.06,
      hardPity: flags["hard-pity"] ?? 90,
    });
    console.log("attempt  rate%    cumulative%");
    for (const row of rows) {
      if (row.attempt === 1 || row.attempt % 10 === 0 || row.rate > (rows[row.attempt - 2]?.rate ?? 0)) {
        console.log(`${String(row.attempt).padEnd(9)}${(row.rate * 100).toFixed(3).padEnd(9)}${(row.cumulative * 100).toFixed(3)}`);
      }
    }
    break;
  }
  case "sim": {
    const rolls = flags.count ?? 10000;
    const sim = simulateLootTable(DEMO_TABLE, { rolls, seed });
    console.log(`Loot simulation (seed: ${seed}, ${rolls} rolls, chi-square ${sim.chiSquare.toFixed(2)} on ${sim.degreesOfFreedom} df)`);
    for (const r of sim.results) {
      console.log(`  ${r.item.padEnd(16)} expected ${r.expectedPercent.toFixed(3)}%  observed ${r.observedPercent.toFixed(3)}% (${r.count})`);
    }
    break;
  }
  default:
    console.log(`ghanima — deterministic loot/drop systems for games (formerly loot-table-kit)

Usage:
  ghanima roll-dice <notation> [--seed x]   e.g. roll-dice 2d6+3 --seed boss-7
  ghanima loot [--seed x] [--count n]       demo loot table with drop rates
  ghanima pity [--seed x] [--trials n]      simulate a gacha pity system
      [--base-rate r] [--soft-start n] [--soft-increment r] [--hard-pity n]
  ghanima odds                              exact per-attempt pity odds table
  ghanima sim [--seed x] [--count n]        loot simulation vs exact rates

Same seed = same results, every run, on every machine.`);
    process.exit(command && command !== "--help" && command !== "-h" ? 1 : 0);
}
