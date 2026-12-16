# Changelog

## 1.0.0

- Initial release.
- `createRng(seed)` — seeded mulberry32 PRNG with `next`, `int`, `float`,
  `chance`, `pick`, `shuffle`, and `fork(label)` derived streams.
  String and number seeds.
- `weightedPick` / `weightedSample` (without replacement).
- `createLootTable` with rarity tiers (`RARITY_TIERS`, `rarityWeight`),
  quantity ranges, `rollMany`, and exact `probabilities()`.
- `createPityTracker` — gacha soft/hard pity with serializable state.
- `rollDice` — `2d6+3`, `d20`, advantage/disadvantage `2d20kh1`/`kl1`.
- `shuffleBag` — no-repeat-until-exhausted draws.
- CLI: `roll-dice`, `loot`, `pity` commands with `--seed`.
- TypeScript types, browser demo, CI.
