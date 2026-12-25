// bots-builtin.js — 8 deterministic reference bots, 8 distinct strategies.
// A bot is { id, name, tagline, color, bid(state, rng) } and returns an
// integer bid or null to pass. `rng` is seeded per seed+bot+leg+order,
// so even the "random" bot replays identically.

function clampBid(wanted, state) {
  const lo = state.cost + 1;
  if (lo > state.ceiling || state.size > state.capacityLeft) return null;
  return Math.max(lo, Math.min(state.ceiling, Math.round(wanted)));
}

function profitPerUnit(state, bid) {
  return (bid - state.cost) / state.size;
}

export const BUILTIN_BOTS = [
  {
    id: 'sprint', name: 'Sprint', color: '#ff7847',
    tagline: 'Bids cost+1 to win volume; profit is thin, capacity burns fast.',
    bid(state) { return clampBid(state.cost + 1, state); },
  },
  {
    id: 'marge', name: 'Marge', color: '#ffd166',
    tagline: 'Bids for margin: 78% of the ceiling, passes thin orders.',
    bid(state) {
      const wanted = Math.round(state.ceiling * 0.78);
      if (profitPerUnit(state, wanted) < 1.6) return null;
      return clampBid(wanted, state);
    },
  },
  {
    id: 'taktik', name: 'Taktik', color: '#4cc9f0',
    tagline: 'Adapts to capacity vs orders left: cheap when flush, dear when scarce.',
    bid(state) {
      const scarcity = state.capacityLeft / Math.max(1, state.ordersLeft * 2.2);
      const share = scarcity > 1.1 ? 0.45 : scarcity > 0.65 ? 0.62 : 0.85;
      if (state.capacityLeft <= 4 && profitPerUnit(state, state.ceiling) < 2) return null;
      return clampBid(state.cost + (state.ceiling - state.cost) * share, state);
    },
  },
  {
    id: 'zufall-fix', name: 'Zufall-fix', color: '#b388ff',
    tagline: 'Seeded pseudo-random bids between cost+1 and the ceiling.',
    bid(state, rng) {
      if (rng() < 0.12) return null;
      return clampBid(state.cost + 1 + rng() * (state.ceiling - state.cost), state);
    },
  },
  {
    id: 'sniper', name: 'Sniper', color: '#06d6a0',
    tagline: 'Only shoots fat orders: ceiling at least 3.2× cost, bids mid.',
    bid(state) {
      if (state.ceiling < state.cost * 3.2) return null;
      return clampBid(state.cost + (state.ceiling - state.cost) * 0.55, state);
    },
  },
  {
    id: 'miser', name: 'Miser', color: '#f4a261',
    tagline: 'Hoards capacity for the last 10 orders, then spends it all low.',
    bid(state) {
      if (state.ordersLeft > 10 && profitPerUnit(state, state.ceiling) < 3) return null;
      const share = state.ordersLeft <= 10 ? 0.35 : 0.7;
      return clampBid(state.cost + (state.ceiling - state.cost) * share, state);
    },
  },
  {
    id: 'mirror', name: 'Mirror', color: '#ef476f',
    tagline: 'Learns from revealed bids: undercuts the rival\'s last winning bid.',
    bid(state) {
      const rivalSeat = state.seat === 1 ? 2 : 1;
      const rivalWins = state.history.filter((h) => h.winnerSeat === rivalSeat && Number.isInteger(h.bids[rivalSeat - 1]));
      if (!rivalWins.length) return clampBid(state.cost + (state.ceiling - state.cost) * 0.6, state);
      const last = rivalWins[rivalWins.length - 1];
      const rivalMarginPerUnit = (last.bids[rivalSeat - 1] - last.size * 3) / last.size;
      return clampBid(state.cost + Math.max(1, rivalMarginPerUnit * state.size - 1), state);
    },
  },
  {
    id: 'actuary', name: 'Actuary', color: '#8ecae6',
    tagline: 'Expected-value pricing: bids where win-chance × profit peaks.',
    bid(state) {
      let best = null;
      let bestEv = 0;
      for (let bid = state.cost + 1; bid <= state.ceiling; bid++) {
        // Model the rival as bidding uniformly in [cost+1, ceiling].
        const winChance = (state.ceiling - bid + 1) / Math.max(1, state.ceiling - state.cost);
        const ev = winChance * (bid - state.cost) - 0.35 * state.size; // capacity opportunity cost
        if (ev > bestEv) { bestEv = ev; best = bid; }
      }
      if (state.size > state.capacityLeft) return null;
      return best;
    },
  },
];

export function botById(id, extraBots) {
  const all = extraBots ? BUILTIN_BOTS.concat(extraBots) : BUILTIN_BOTS;
  return all.find((b) => b.id === id) || BUILTIN_BOTS[0];
}

// Two named versions of one idea, for the version-comparison screen.
export const VERSION_BOTS = [
  {
    id: 'taktik-v1', name: 'Taktik v1', color: '#4cc9f0',
    tagline: 'First cut: fixed 62% of the headroom, no scarcity sense.',
    bid(state) { return clampBid(state.cost + (state.ceiling - state.cost) * 0.62, state); },
  },
  {
    id: 'taktik-v2', name: 'Taktik v2', color: '#118ab2',
    tagline: 'Scarcity-aware share plus a late-leg capacity guard.',
    bid(state) {
      const scarcity = state.capacityLeft / Math.max(1, state.ordersLeft * 2.2);
      const share = scarcity > 1.1 ? 0.42 : scarcity > 0.65 ? 0.58 : 0.88;
      if (state.capacityLeft <= 3 && profitPerUnit(state, state.ceiling) < 2.4) return null;
      return clampBid(state.cost + (state.ceiling - state.cost) * share, state);
    },
  },
];
