# Changelog

## 1.3.0

- `createBannerTracker` — "50/50 then guaranteed" featured-banner
  pity on top of `createPityTracker`: `roll` reports `featured`,
  serializable `state` (incl. the guarantee flag), and exact
  `probabilityWithin(n)` / `expectedAttempts()` for the featured item
  (verified against Monte Carlo in tests).
- `rng.getState()` / `rng.setState(n)` — save and resume the exact RNG
  position mid-run (save files, replays).
- `table.filter(predicate)` (level-gated drops) and
  `table.reweight(fn)` (luck bonuses) return new tables; the original
  is untouched.
- Tests: CLI tests now use `fileURLToPath`, so they pass on Windows paths
  with spaces (previously 3 suites failed there).
- Note: the RNG is a fast game PRNG, not cryptographic.

## 1.2.0

- **Rebrand: `loot-table-kit` is now `ghanima`** (غنيمة, "spoils").
  Same API and seeded sequences; the `loot-table-kit` CLI name
  remains as an alias.
- `simulatePity` — attempts-to-success distribution
  (mean/median/p90/p99/histogram) vs the exact expectation.
- `pityOdds` — exact per-attempt odds table for disclosure.
- `simulateLootTable` — observed vs exact rates, chi-square fit.
- `weightedPickMany` (with/without replacement, `uniqueBy`) and
  `table.rollDistinct(n)` for distinct weighted drops.
- CLI: tunable `pity` simulator (`--base-rate`, `--soft-start`,
  `--soft-increment`, `--hard-pity`), plus `odds` and `sim`.

## 1.1.0

- Pity analytics: `probabilityWithin(n)` and `expectedAttempts()`
  (exact, soft/hard-pity aware, from the current counter).
- Loot tables: `expectedQuantities()` per roll.
- `shuffleBag` option `avoidRepeat` prevents the same item twice in
  a row across reshuffles.
- Non-finite weights, float bounds and >= 2^32 int ranges are now
  rejected instead of producing NaN/biased results.
- CLI: `--version` flag.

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
