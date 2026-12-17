# loot-table-kit 🎲

Deterministic loot/drop systems for games: seeded RNG, weighted loot
tables with rarity tiers, gacha pity guarantees, dice notation, and
shuffle bags. **Zero dependencies**, ESM, TypeScript types included.

```bash
npm install loot-table-kit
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
import { createRng, createLootTable } from "loot-table-kit";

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
import { createPityTracker, createRng } from "loot-table-kit";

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

## Dice

```js
import { rollDice, createRng } from "loot-table-kit";

const rng = createRng("table-7");

rollDice("2d6+3", rng);    // { total, rolls: [4, 2], kept: [4, 2], modifier: 3 }
rollDice("d20", rng);
rollDice("2d20kh1", rng);  // advantage: keep highest
rollDice("2d20kl1", rng);  // disadvantage: keep lowest
rollDice("4d6kh3", rng);   // classic ability-score roll
```

## Shuffle bag (no-repeat drops)

```js
import { shuffleBag, createRng } from "loot-table-kit";

const rng = createRng("daily-rewards");

const rewards = shuffleBag(["coins", "gem", "potion", "scroll"], rng);
rewards.draw(); // every item appears once before any repeat
```

## Weighted picks

```js
import { weightedPick, weightedSample, createRng } from "loot-table-kit";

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
| `rollDice(notation, rng)` | `2d6+3`, `d20`, `2d20kh1`/`kl1` |
| `shuffleBag(items, rng, options?)` | Draw-all-before-repeat pool |

Rarity default weights: common 1000, uncommon 400, rare 120, epic 30,
legendary 5, mythic 1. Weights are relative — tune them per game and
check `probabilities()` for the real rates before shipping.

## CLI

```bash
npx loot-table-kit roll-dice 2d6+3 --seed boss-7
npx loot-table-kit loot --seed demo --count 20
npx loot-table-kit pity --seed sim --trials 10000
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

## What's new in 1.1.0

Exact pity math: `pity.probabilityWithin(10)` and
`pity.expectedAttempts()` (price a banner honestly), loot-table
`expectedQuantities()`, and `shuffleBag(items, rng, { avoidRepeat: true })`
so refills never repeat the previous draw back-to-back.
