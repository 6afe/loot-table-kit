# Contributing

Thanks for your interest in loot-table-kit!

## Development

```bash
npm test   # node --test, no dependencies to install
```

## Guidelines

- **Determinism is the product.** Any change that alters the output
  sequence for an existing seed is a breaking change and needs a major
  version bump — games store seeds in save files and replays.
- New features need tests, including a fixed-seed determinism or
  distribution check where randomness is involved.
- Keep it zero-dependency and engine-agnostic (no Node-only APIs in
  `src/`; the CLI in `bin/` may use Node).
- This is a game PRNG, not a cryptographic one. Please don't propose
  using it for security-sensitive randomness.

## Reporting bugs

Include the seed and the exact call sequence that reproduces the
problem — with a seeded RNG, every bug report can be perfectly
reproducible. That's the point of this library.
