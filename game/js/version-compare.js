// version-compare.js — bot version X vs version Y on identical tasks.
// Both versions face the same three opponents on the same seeds, so any
// difference is the version change, never the draw. Changed orders are
// listed order by order: where the focal bot's outcome flipped.

import { playDuel } from './engine-duel.js';

export function compareVersions(botX, botY, opponents, seeds) {
  const perOpponent = [];
  const changedOrders = [];
  let xTotal = 0;
  let yTotal = 0;
  let xWins = 0;
  let yWins = 0;
  for (const opponent of opponents) {
    let oppX = 0;
    let oppY = 0;
    let oppXWins = 0;
    let oppYWins = 0;
    for (const seed of seeds) {
      const duelX = playDuel(botX, opponent, seed);
      const duelY = playDuel(botY, opponent, seed);
      oppX += duelX.totals[0];
      oppY += duelY.totals[0];
      if (duelX.totals[0] > duelX.totals[1]) oppXWins += 1;
      if (duelY.totals[0] > duelY.totals[1]) oppYWins += 1;
      collectChangedOrders(changedOrders, botX, botY, opponent, seed, duelX, duelY);
    }
    perOpponent.push({ opponent, seeds: seeds.length, xScore: oppX, yScore: oppY, diff: oppY - oppX, xWins: oppXWins, yWins: oppYWins });
    xTotal += oppX;
    yTotal += oppY;
    xWins += oppXWins;
    yWins += oppYWins;
  }
  return {
    botX, botY, opponents, seeds, perOpponent, changedOrders,
    xTotal, yTotal, diff: yTotal - xTotal, xWins, yWins,
    duelCount: opponents.length * seeds.length * 2,
  };
}

function focalOutcome(duel, row) {
  // From the focal bot's (botIds[0]) point of view: category + profit.
  if (row.winnerId === null) return { category: 'unfilled', label: 'unfilled' };
  return row.winnerId === duel.botIds[0]
    ? { category: 'won', label: 'won +' + row.profit }
    : { category: 'lost', label: 'lost' };
}

function collectChangedOrders(out, botX, botY, opponent, seed, duelX, duelY) {
  for (let i = 0; i < duelX.rows.length; i++) {
    const rx = duelX.rows[i];
    const ry = duelY.rows[i];
    const ox = focalOutcome(duelX, rx);
    const oy = focalOutcome(duelY, ry);
    const focalBidX = rx.leg === 1 ? rx.bids[0] : rx.bids[1];
    const focalBidY = ry.leg === 1 ? ry.bids[0] : ry.bids[1];
    if (ox.label !== oy.label || focalBidX !== focalBidY) {
      out.push({
        opponentName: opponent.name, seed: String(seed), leg: rx.leg, index: rx.index,
        size: rx.size, ceiling: rx.ceiling, cost: rx.cost,
        xBid: focalBidX, yBid: focalBidY, xOutcome: ox.label, yOutcome: oy.label,
        flipped: ox.category !== oy.category,
      });
    }
  }
}
