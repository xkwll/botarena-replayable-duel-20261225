// bot-sdk-and-log-io.js — the developer surface: the bot interface, a
// paste-your-own-JS custom bot editor backend, and duel-log JSON
// export / import with hash verification on the way back in.

import { canonicalLogText } from './engine-duel.js';
import { hashLogText } from './rng-and-hash.js';

export const BOT_INTERFACE_DOC = [
  'A bot is a JavaScript function:  bid(state, rng) -> integer | null',
  '',
  'state.orderIndex      0..29 within the leg',
  'state.size            capacity units this order needs (1..5)',
  'state.ceiling         price ceiling in points (8..28)',
  'state.cost            your cost = 3 * size',
  'state.capacityLeft    your remaining capacity (starts at 24 per leg)',
  'state.score           your running score this leg',
  'state.rivalCapacityLeft / state.rivalScore   public rival numbers',
  'state.leg             1 or 2 (leg 2 replays the orders, seats swapped)',
  'state.ordersLeft      orders remaining including this one',
  'state.seat            1 or 2 — Seat 1 wins equal bids (fixed priority)',
  'state.history         revealed bids of earlier orders this leg',
  'rng()                 seeded [0,1) — use this, never Math.random,',
  '                      or your duel will not replay identically',
  '',
  'Return an integer bid with cost < bid <= ceiling, or null to pass.',
  'Lowest valid bid wins, spends `size` capacity, earns bid - cost.',
].join('\n');

export const CUSTOM_BOT_TEMPLATE = [
  '// MyBot — return an integer bid, or null to pass.',
  'function bid(state, rng) {',
  '  const headroom = state.ceiling - state.cost;',
  '  if (headroom < 3) return null;              // too thin, pass',
  '  const scarcity = state.capacityLeft / (state.ordersLeft * 2.2);',
  '  const share = scarcity > 1 ? 0.45 : 0.75;   // cheap when flush',
  '  return Math.round(state.cost + headroom * share);',
  '}',
].join('\n');

export function compileCustomBot(name, source) {
  // The editor accepts `function bid(state, rng) {...}` or a bare
  // `(state, rng) => ...` expression. Errors are reported, never hidden.
  const trimmed = String(source).trim();
  if (!trimmed) throw new Error('Paste a bid function first.');
  let fn = null;
  if (/function\s+bid\s*\(/.test(trimmed)) {
    fn = new Function(trimmed + '\nreturn bid;')();
  } else {
    fn = new Function('return (' + trimmed + ');')();
  }
  if (typeof fn !== 'function') throw new Error('That code did not produce a function.');
  const probe = fn(
    { orderIndex: 0, size: 2, ceiling: 20, cost: 6, capacityLeft: 24, score: 0, rivalCapacityLeft: 24, rivalScore: 0, leg: 1, ordersLeft: 30, seat: 1, history: [] },
    () => 0.5,
  );
  if (probe !== null && !Number.isInteger(probe)) {
    throw new Error('Probe bid returned ' + JSON.stringify(probe) + ' — return an integer or null.');
  }
  return {
    id: 'custom-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name,
    color: '#ffffff',
    tagline: 'Your pasted JavaScript bot, compiled in the editor.',
    source: trimmed,
    bid: (state, rng) => fn(state, rng),
  };
}

export function exportDuelLogJson(duel) {
  const payload = {
    format: duel.format,
    seed: duel.seed,
    botIds: duel.botIds,
    botNames: duel.botNames,
    seatPriority: duel.seatPriority,
    orders: duel.orders,
    legs: duel.legs.map((leg) => ({ leg: leg.leg, seatIds: leg.seatIds, scores: leg.scores, rows: leg.rows })),
    totals: duel.totals,
    winnerId: duel.winnerId,
    hash: duel.hash,
  };
  return JSON.stringify(payload, null, 2);
}

export function importDuelLogJson(text) {
  const data = JSON.parse(text);
  if (data.format !== 'botarena-duel/v1') throw new Error('Not a botarena-duel/v1 log.');
  if (!Array.isArray(data.legs) || data.legs.length !== 2) throw new Error('Log must hold exactly 2 legs.');
  for (const leg of data.legs) {
    if (!Array.isArray(leg.rows) || leg.rows.length !== 30) throw new Error('Each leg must hold exactly 30 orders.');
  }
  const recomputed = hashLogText(canonicalLogText(data));
  return { duel: { ...data, rows: data.legs.flatMap((l) => l.rows) }, recomputedHash: recomputed, hashMatches: recomputed === data.hash };
}

export function downloadTextFile(filename, text) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}
