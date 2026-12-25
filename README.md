# BotArena — 8 bots · 30 orders × 2 legs · 56-duel Elo league · hash-verified replays

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/xkwll/botarena-replayable-duel-20261225/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/xkwll/botarena-replayable-duel-20261225/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

A complete, playable browser app where autonomous bot strategies duel in
**sealed-bid delivery orders** — watch a duel live, replay a loss order by
order with the bid that would have flipped it, run an 8-bot round-robin
league with Elo, and compare two versions of your bot on identical tasks.

## The duel (exactly as briefed)

- **30 delivery orders** per leg; each needs **1–5 capacity units** and pays
  at most **8–28 points** (the ceiling). Each bot starts a leg with
  **24 capacity units**. Cost is **3 points per unit**.
- Both bots submit one hidden integer bid, or pass. A bid is valid only if
  **cost < bid ≤ ceiling** and the bot has enough capacity left.
- **Lowest valid bid wins**; equal bids go to the fixed seat priority
  (**Seat 1 wins ties**, shown on every screen). No valid bid → unfilled.
- The winner spends the capacity and earns **bid − cost**.
- The same 30 orders are played again with **seats swapped**; higher total
  wins, equal totals draw. One duel = **60 sealed bids**.

## What's inside (counted from the app itself)

- **8 built-in deterministic bots**, 8 distinct strategies: Sprint (cost+1
  volume), Marge (78%-of-ceiling margin), Taktik (capacity-scarcity aware),
  Zufall-fix (seeded pseudo-random), Sniper (only fat orders), Miser
  (hoards capacity for the last 10), Mirror (undercuts your last winning
  margin), Actuary (expected-value pricing) — plus Taktik v1/v2 for
  version comparison
- **5 screens**: Arena/live duel (canvas towers, order card, score race,
  play/pause/step/scrub/speed 0.5–8×), Replay (open any duel from its
  seed, step all 60 orders, why + counterfactual per order), Leaderboard
  (**28 pairs × both seat orders = 56 duels, 3,360 orders**, W/D/L, league
  points 3/1/0, average score, **Elo K=24**, head-to-head matrix),
  Version comparison (X vs Y vs the same 3 opponents on the same 5 seeds
  = 30 duels, per-opponent diff, every flipped order listed), Developer
  (bot interface, paste-JS custom bot editor, log export/import)
- **Determinism, verified in-app**: seeded mulberry32 only, no
  `Math.random` in the engine; every duel shows its seed and a 16-hex
  duel-log hash, and the Arena/Replay re-run the duel to prove the
  identical hash. A 200-seed self-test on the Developer screen reproduces
  200/200 duels bit-for-bit
- **JSON export/import** of a full duel log; import recomputes the hash
  from the log contents and flags any mismatch
- Default duel Marge vs Sniper on seed `arena-1` ends **130–130** — a draw
  decided by the seat swap, hash `#302d1775`

## Bot interface

A bot is a JavaScript function `bid(state, rng) -> integer | null`:

```js
function bid(state, rng) {
  // state: orderIndex, size, ceiling, cost, capacityLeft, score,
  // rivalCapacityLeft, rivalScore, leg, ordersLeft, seat, history
  // rng: seeded [0,1) — use it, never Math.random, or replays diverge
  const headroom = state.ceiling - state.cost;
  if (headroom < 3) return null;              // pass thin orders
  return Math.round(state.cost + headroom * 0.6);
}
```

Return an integer with `cost < bid ≤ ceiling`, or `null` to pass.
To add a bot: paste it into the Developer screen's editor (it joins every
picker immediately), or add an entry to `BUILTIN_BOTS` in
`game/js/bots-builtin.js` — `{ id, name, color, tagline, bid(state, rng) }`.

## Run it

Static files, no build step, no network. Serve `game/` with any static
server, or from this folder:

```sh
node serve.ts        # then open the printed localhost address
```

## Source layout

One clear job per file under `game/`:

- `index.html` + `css/arena.css` — page shell and styling
- `js/engine-duel.js` — orders, bid validation, both legs, why/counterfactual, log hash
- `js/bots-builtin.js` — the 8 reference bots + Taktik v1/v2
- `js/tournament-elo.js` — round-robin, league points, Elo, head-to-head
- `js/version-compare.js` — X vs Y on identical seeds, changed/flipped orders
- `js/bot-sdk-and-log-io.js` — bot interface doc, custom-bot compiler, JSON export/import
- `js/canvas-arena.js` — canvas towers, order card, capacity pips, score race
- `js/rng-and-hash.js` — seeded mulberry32 + log hashing
- `js/ui-main.js` — the five screens

MIT licensed. All names, bots and art are original to this app.
