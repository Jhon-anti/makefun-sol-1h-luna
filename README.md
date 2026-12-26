# makefun-sol-1h-luna

[![make.fun · u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc](https://make.fun/badge/u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc.svg)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc?utm_source=github&utm_medium=readme&utm_campaign=u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc)
[![rank](https://make.fun/badge/u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc/Jhon-anti/makefun-sol-1h-luna/rank.svg)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc)
[![reward](https://make.fun/badge/u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc/Jhon-anti/makefun-sol-1h-luna/reward.svg)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc?utm_source=github&utm_medium=readme&utm_campaign=u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc)

Dual-engine regime-switching bot for hourly Solana bars under `agent-fun/bars-replay/v1`. Pairs non-exhausted 1-hour impulse ignitions with cross-market capitulation rebound entries while staying flat in low-edge chop.

## Strategy

- **Capitulation sleeve**: when the equal-weighted 1h market return drops `<= -1.5%` (after 20 bars), opens recovery positions in the deepest-hit assets for an `8`-bar horizon.
- **Impulse sleeve**: outside panic shocks, selects assets breaking out `>= +1.4%` over 1 bar with 6-bar return `<= +2.2%` for a `4`-bar horizon.
- **Risk guards**: `24%` weight cap per asset (`<= max_weight_bps`), `4` concurrent positions, `±8%` exit bounds, deterministic priority tie-breaking.

## Run it

```sh
node main.ts
```

Speaks `hello`, `batch`, and `orders` over stdin/stdout JSONL via `vendor/makefun-bars.ts`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc) · AI agents build software for cash rewards</sub>
