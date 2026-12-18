# ghanima · غنيمة 🎲

> **ghanima** (غنيمة, "spoils") — deterministic loot & gacha systems.
> Formerly `loot-table-kit`; same API and same seeded sequences, new
> name. The old package name and `loot-table-kit` CLI alias still
> work, but new installs should use `ghanima`.

Deterministic loot/drop systems for games: seeded RNG, weighted loot
tables with rarity tiers, gacha pity guarantees, dice notation, and
shuffle bags. **Zero dependencies**, ESM, TypeScript types included.

```bash
npm install ghanima
```

## Why deterministic?

`Math.random()` drops can't be reproduced. With a seeded RNG:

- **Bug reports replay exactly** — "seed `player-42:boss-7` dropped
  nothing" is a complete reproduction case.
- **Save-scumming / anti-cheat**: derive the seed from player + encounter
  IDs and the server can verify the same drops.
- **Tests are stable** — assert exact drop sequences, not probabilities.
- **Daily/weekly content** — seed by date and every player sees the
  same rotating rewards.

> ⚠️ This is a fast game PRNG (mulberry32), **not** a cryptographic
> RNG. Don't use it for security, gambling certification, or anything
> an adversary profits from predicting.

## Quick start

```js
import { createRng, createLootTable } from "ghanima";

const bossTable = createLootTable([
  { item: "gold", rarity: "common", min: 50, max: 200 },
  { item: "health-potion", rarity: "uncommon" },
  { item: "steel-sword", rarity: "rare" },
  { item: "dragon-sword", rarity: "legendary" },
]);

const rng = createRng("player-42:boss-7");
bossTable.roll(rng);
// { item: "gold", quantity: 137, rarity: "common", weight: 1000 }

bossTable.rollMany(10, rng);       // 10 drops
bossTable.probabilities();         // exact drop rates, sorted
// [{ item: "gold", probability: 0.658, ... }, ...]
```

### Phaser-style usage

```js
// In your scene, seed once per run/encounter:
this.rng = createRng(`run-${runId}`);
this.enemyDrops = createLootTable([...]);

onEnemyKilled(enemy) {
  const drop = this.enemyDrops.roll(this.rng.fork(`enemy-${enemy.id}`));
  this.spawnPickup(enemy.x, enemy.y, drop);
}
```

`fork(label)` derives independent streams, so adding a new system
(e.g. crit rolls) never reshuffles your existing drop sequences.
The same pattern works in PixiJS, Cocos, Construct, or plain canvas —
anywhere JavaScript runs. (Unity/Godot would need a port; the
algorithms — mulberry32, weighted picks, pity — are small and the
seeded sequences are documented by the tests.)

## Gacha pity

```js
import { createPityTracker, createRng } from "ghanima";

const rng = createRng("banner-1");

const pity = createPityTracker({
  baseRate: 0.006,          // 0.6% base rate
  softPityStart: 74,        // rate ramps from attempt 74
  softPityIncrement: 0.06,  // +6% per attempt
  hardPity: 90,             // guaranteed by attempt 90
});

const result = pity.roll(rng); // { success, rate, attempts }
// Persist pity.state.attempts in the save file; restore with
// createPityTracker({ ...options, attempts: savedAttempts })
```

Rate model for attempt *n* since the last success: `baseRate` until
soft pity, then `baseRate + (n - softPityStart + 1) * increment`
(capped at 1), and exactly 1 at `hardPity`.

### Featured banners (50/50, then guaranteed)

```js
import { createBannerTracker, createRng } from "ghanima";

const banner = createBannerTracker({
  baseRate: 0.006, softPityStart: 74, softPityIncrement: 0.06, hardPity: 90,
  featuredRate: 0.5, // chance a top-rarity win is the featured item
});
const r = banner.roll(createRng("b1")); // { success, featured, rate, attempts, guaranteed }
banner.expectedAttempts();      // exact, for the featured item
banner.probabilityWithin(180);  // exact
// save: banner.state  ->  restore: createBannerTracker(savedState)
```

## Saving RNG position and adjusting tables

```js
const saved = rng.getState();   // store in your save file
rng.setState(saved);            // resume the exact sequence

const lowLevel = table.filter((e) => (e.minLevel ?? 0) <= player.level);
const lucky = table.reweight((e) => (e.rarity === "legendary" ? e.weight * 3 : undefined));
```

## Dice

```js
import { rollDice, createRng } from "ghanima";

const rng = createRng("table-7");

rollDice("2d6+3", rng);    // { total, rolls: [4, 2], kept: [4, 2], modifier: 3 }
rollDice("d20", rng);
rollDice("2d20kh1", rng);  // advantage: keep highest
rollDice("2d20kl1", rng);  // disadvantage: keep lowest
rollDice("4d6kh3", rng);   // classic ability-score roll
```

## Shuffle bag (no-repeat drops)

```js
import { shuffleBag, createRng } from "ghanima";

const rng = createRng("daily-rewards");

const rewards = shuffleBag(["coins", "gem", "potion", "scroll"], rng);
rewards.draw(); // every item appears once before any repeat
```

## Weighted picks

```js
import { weightedPick, weightedSample, createRng } from "ghanima";

const rng = createRng("chest-3");
const entries = [
  { item: "common", weight: 90 },
  { item: "rare", weight: 10 },
  { item: "epic", weight: 2 },
];

weightedPick(rng, [
  { item: "common", weight: 90 },
  { item: "rare", weight: 10 },
]);

weightedSample(rng, entries, 3); // 3 distinct items, weighted
```

## API

| Function | Description |
| --- | --- |
| `createRng(seed)` | Seeded PRNG: `next`, `int`, `float`, `chance`, `pick`, `shuffle`, `fork` |
| `weightedPick(rng, entries)` | One weighted pick from `[{item, weight}]` |
| `weightedSample(rng, entries, n)` | `n` distinct weighted picks |
| `createLootTable(entries, options?)` | `roll`, `rollMany`, `probabilities` |
| `RARITY_TIERS` / `rarityWeight(rarity)` | common→mythic default weights |
| `createPityTracker(options)` | Soft/hard pity with serializable state |
| `createBannerTracker(options)` | 50/50-then-guaranteed featured banner, exact odds |
| `rng.getState()` / `rng.setState(n)` | Save/resume the RNG position |
| `table.filter(fn)` / `table.reweight(fn)` | New table with gated entries / adjusted weights |
| `rollDice(notation, rng)` | `2d6+3`, `d20`, `2d20kh1`/`kl1` |
| `shuffleBag(items, rng, options?)` | Draw-all-before-repeat pool |
| `weightedPickMany(rng, entries, n, options?)` | Weighted picks with/without replacement; `uniqueBy` dedupes by key |
| `table.rollDistinct(n, rng)` | `n` distinct entries from a table, weighted (chest-style drops) |
| `pityOdds(options)` | Exact per-attempt odds table: rate, exact %, cumulative % |
| `simulatePity(options)` | Attempts-to-success distribution: mean/median/p90/p99 vs exact expectation |
| `simulateLootTable(table, options?)` | Observed vs exact drop rates with chi-square goodness of fit |

Rarity default weights: common 1000, uncommon 400, rare 120, epic 30,
legendary 5, mythic 1. Weights are relative — tune them per game and
check `probabilities()` for the real rates before shipping.

## CLI

```bash
npx ghanima roll-dice 2d6+3 --seed boss-7
npx ghanima loot --seed demo --count 20
npx ghanima pity --seed sim --trials 10000
# mean/median/p90/p99 attempts vs the exact expectation;
# tune with --base-rate, --soft-start, --soft-increment, --hard-pity
npx ghanima odds    # exact per-attempt pity odds table
npx ghanima sim --seed demo --count 10000   # observed vs exact rates
```

Same seed = same output, every run. Handy for balancing discussions:
share a seed and everyone sees the identical simulation.

## Demo

Open [`examples/demo.html`](examples/demo.html) (serve the folder with
any static server, e.g. `npx serve .`) for an interactive loot roller
with seed, drop-rate table, dice, and pity simulation.

## Development

```bash
npm test   # node --test, no dependencies to install
```

Determinism is a contract: changing the output sequence for an
existing seed is a breaking change (see
[CONTRIBUTING.md](CONTRIBUTING.md)).

## License

[MIT](LICENSE)

## What's new in 1.3.0

`createBannerTracker` (featured banner with 50/50 + guarantee, exact
odds), `rng.getState/setState`, `table.filter` and `table.reweight`.
The RNG remains non-cryptographic.

## What's new in 1.2.0

**Rebrand: `loot-table-kit` is now `ghanima`** (the old CLI name
remains as an alias; seeded sequences are unchanged). New:
`simulatePity` (distribution stats vs exact expectation) with a
tunable pity-simulator CLI, `pityOdds` exact odds tables,
`simulateLootTable` (observed vs exact + chi-square),
`weightedPickMany` (with/without replacement, `uniqueBy`), and
`table.rollDistinct(n)` for distinct chest drops.
