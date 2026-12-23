# botarena-1223

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/naiputrisan/botarena-1223/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/naiputrisan/botarena-1223/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena** — a replayable duel arena for autonomous bots. Two bot strategies bid in secret on 30 delivery orders (size 1–5 capacity units, ceiling 8–28 points, cost 3 points per unit, 24 capacity each); the lowest valid bid wins and earns its bid minus cost, Seat 1 wins equal bids, an order with no valid bid goes to nobody, and the same order sequence is played twice with seats swapped. Watch a live duel order by order, replay any finished duel from its seed (seed + log hash shown large), run a round-robin leaderboard of all built-in bots, compare two versions of your bot against the same three opponents on the same seeds with the changed orders listed, and export/import full duel logs as JSON. Built-in bots: Sprint (low bids, volume), Marge (margin), Taktik (adapts to capacity and orders left), Zufall-fix (seeded pseudo-random), plus v2 variants for version comparison. Everything is deterministic: same seed + same bots = identical log hash. Static files, no build step, no network requests, no sign-in, points only.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Any static HTTP server over `game/` works too (ES modules do not load from `file://` in Chrome). `main.ts` is the make.fun entry program: it copies `game/` and `screenshots/` to `/output` and writes `dossier.json` with the vendored make.fun library in `vendor/`.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause, step forward/back (arrow keys too); both bids, the winner, capacity left and running score are visible for every order.
2. **Replay** — open any finished duel from its seed, step through all 60 orders, and read why each order was won or lost. Seed and log hash are shown large.
3. **Leaderboard** — round-robin of all built-in bots (each pair, both seat orders, 8 seeds per pairing): wins, draws, losses, league points (3 per win, 1 per draw) and average score.
4. **Version comparison** — bot version X vs version Y against the same three opponents on the same 16 seeds: total difference, per-opponent split, and the orders whose outcome changed.
5. **Developer page** — the bot interface below, plus JSON export/import of a full duel log (hash-checked on import).

## Bot interface

A bot is a plain JavaScript object with a `bid(state)` function. It receives only the visible state — order size, price ceiling, its own remaining capacity, orders left — and returns an integer bid or `null` to pass:

```js
const myBot = {
  id: 'my-bot', name: 'MyBot', version: 'v1',
  description: 'Bids cost + 2 when the ceiling leaves room.',
  bid(state) {
    // state: { seed, playing, seat, orderIndex, ordersTotal, ordersLeft,
    //          size, ceiling, cost, capacityLeft, score, random() }
    if (state.capacityLeft < state.size) return null;
    if (state.ceiling - state.cost < 2) return null;
    return state.cost + 2; // must be above cost, at or below ceiling
  },
};
```

`state.random()` is seeded from the duel seed, so even a random bot replays deterministically.

## How to add a bot

Define the bot in `game/src/bots.js` next to the built-ins and add it to the `ALL_BOTS` list. It then appears in the arena pickers, the leaderboard and version comparison automatically — no other wiring. Keep `bid(state)` a pure function of the state (no `Math.random`, no clock) or replays will diverge.

## Determinism

Orders come from a seeded PRNG (`ordersFromSeed`), bots are pure functions of the visible state, and every duel log carries a short hash of its canonical JSON (`hashDuelLog` in `game/src/engine.js`). The same seed and the same two bots always produce a byte-identical log; importing a log re-checks its hash and refuses tampered files.

## Tests

```sh
node --test
```

Engine tests cover order ranges, determinism, capacity/profit/total accounting for every bot pairing (mirror matches included), bid validity, export/import round-trip with tamper refusal, and the leaderboard/comparison math. A full duel (60 orders) runs in well under a millisecond, so the 336-duel leaderboard recomputes instantly on page load.

---

<sub>Entered on [make.fun](https://make.fun/?ref=yrjfqw9z&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
