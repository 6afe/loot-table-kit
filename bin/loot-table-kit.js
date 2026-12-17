#!/usr/bin/env node
/**
 * loot-table-kit CLI
 *
 *   loot-table-kit roll-dice 2d6+3 [--seed x]
 *   loot-table-kit loot [--seed x] [--count n]
 *   loot-table-kit pity [--seed x] [--trials n]
 */
import { createRng, createLootTable, createPityTracker, rollDice } from "../src/index.js";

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
    else if (args[i] === "--count") flags.count = Number(args[++i]);
    else if (args[i] === "--trials") flags.trials = Number(args[++i]);
    else positional.push(args[i]);
  }
  return { flags, positional };
}

const [command, ...rest] = process.argv.slice(2);
if (command === "--version" || command === "-v") {
  console.log("1.1.0");
  process.exit(0);
}
const { flags, positional } = parseFlags(rest);
const seed = flags.seed ?? "loot-table-kit-demo";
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
    const tracker = createPityTracker({
      baseRate: 0.006,
      softPityStart: 74,
      softPityIncrement: 0.06,
      hardPity: 90,
    });
    let successes = 0;
    let totalAttempts = 0;
    let worst = 0;
    while (successes < trials) {
      const result = tracker.roll(rng);
      totalAttempts += 1;
      if (result.success) {
        successes += 1;
        worst = Math.max(worst, result.attempts);
      }
    }
    console.log(`Pity simulation (seed: ${seed}, ${trials} successes)`);
    console.log(`  base rate 0.6%, soft pity from 74 (+6%/attempt), hard pity 90`);
    console.log(`  average attempts per success: ${(totalAttempts / trials).toFixed(2)}`);
    console.log(`  worst case observed: ${worst} attempts (hard pity guarantees <= 90)`);
    break;
  }
  default:
    console.log(`loot-table-kit — deterministic loot/drop systems for games

Usage:
  loot-table-kit roll-dice <notation> [--seed x]   e.g. roll-dice 2d6+3 --seed boss-7
  loot-table-kit loot [--seed x] [--count n]       demo loot table with drop rates
  loot-table-kit pity [--seed x] [--trials n]      simulate a gacha pity system

Same seed = same results, every run, on every machine.`);
    process.exit(command && command !== "--help" && command !== "-h" ? 1 : 0);
}
