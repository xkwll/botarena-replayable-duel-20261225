// engine-duel.js — the sealed-bid delivery duel, exactly as briefed.
// 30 orders per leg, each 1-5 capacity units, ceiling 8-28 points.
// Each bot starts a leg with 24 capacity. Cost is 3 points per unit.
// A bid is valid only if cost < bid <= ceiling and capacity suffices.
// Lowest valid bid wins; equal bids go to the fixed seat priority (Seat 1).
// Winner spends the capacity and earns bid - cost. The same 30 orders are
// then played again with seats swapped; higher total wins, equal is a draw.

import { rngFromSeed, randInt, hashLogText } from './rng-and-hash.js';

export const ORDERS_PER_LEG = 30;
export const LEGS_PER_DUEL = 2;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const SEAT_PRIORITY = 'Seat 1 wins ties (fixed)';

export function generateOrders(seed) {
  const rng = rngFromSeed(seed, 'orders');
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    const size = randInt(rng, 1, 5);
    const ceiling = randInt(rng, 8, 28);
    orders.push({ index: i, size, ceiling, cost: size * COST_PER_UNIT });
  }
  return orders;
}

export function bidProblem(bid, order, capacityLeft) {
  if (bid === null || bid === undefined || bid === 'pass') return 'pass';
  if (!Number.isInteger(bid)) return 'not an integer';
  if (bid <= order.cost) return 'at or below cost ' + order.cost;
  if (bid > order.ceiling) return 'above ceiling ' + order.ceiling;
  if (order.size > capacityLeft) return 'needs ' + order.size + ' capacity, only ' + capacityLeft + ' left';
  return null;
}

function visibleState(bot, rival, order, leg, ordersLeft, history) {
  // What a bot may see: the order, its own capacity/score, the rival's
  // public score/capacity, and every revealed bid so far this leg.
  return Object.freeze({
    orderIndex: order.index,
    size: order.size,
    ceiling: order.ceiling,
    cost: order.cost,
    capacityLeft: bot.capacity,
    score: bot.score,
    rivalCapacityLeft: rival.capacity,
    rivalScore: rival.score,
    leg,
    ordersLeft,
    seat: bot.seat,
    history: history.slice(),
  });
}

export function playLeg(orders, seat1Bot, seat2Bot, seed, leg) {
  const sides = [
    { bot: seat1Bot, seat: 1, capacity: START_CAPACITY, score: 0, won: 0 },
    { bot: seat2Bot, seat: 2, capacity: START_CAPACITY, score: 0, won: 0 },
  ];
  const history = [];
  const rows = [];
  for (const order of orders) {
    const bids = sides.map((side, i) => {
      const state = visibleState(side, sides[1 - i], order, leg, ORDERS_PER_LEG - order.index, history);
      let raw = null;
      let error = null;
      try {
        raw = side.bot.bid(state, rngFromSeed(seed, 'bot:' + side.bot.id + ':leg' + leg + ':order' + order.index));
      } catch (err) {
        error = String(err && err.message ? err.message : err);
      }
      const problem = error ? 'threw: ' + error : bidProblem(raw, order, side.capacity);
      return { raw: raw === undefined ? null : raw, valid: problem === null, problem };
    });
    let winner = -1;
    if (bids[0].valid && bids[1].valid) winner = bids[0].raw <= bids[1].raw ? 0 : 1; // seat 1 priority
    else if (bids[0].valid) winner = 0;
    else if (bids[1].valid) winner = 1;
    let profit = 0;
    if (winner >= 0) {
      profit = bids[winner].raw - order.cost;
      sides[winner].capacity -= order.size;
      sides[winner].score += profit;
      sides[winner].won += 1;
    }
    const row = {
      leg,
      index: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      bids: [bids[0].raw, bids[1].raw],
      valid: [bids[0].valid, bids[1].valid],
      problems: [bids[0].problem, bids[1].problem],
      winnerSeat: winner < 0 ? 0 : winner + 1,
      winnerId: winner < 0 ? null : sides[winner].bot.id,
      profit,
      capacityAfter: [sides[0].capacity, sides[1].capacity],
      scoreAfter: [sides[0].score, sides[1].score],
    };
    row.why = explainRow(row, seat1Bot, seat2Bot);
    row.counterfactual = counterfactual(row);
    rows.push(row);
    history.push({ index: order.index, size: order.size, ceiling: order.ceiling, bids: row.bids.slice(), winnerSeat: row.winnerSeat });
  }
  return { leg, seatIds: [seat1Bot.id, seat2Bot.id], rows, scores: [sides[0].score, sides[1].score], won: [sides[0].won, sides[1].won], capacityLeft: [sides[0].capacity, sides[1].capacity] };
}

export function explainRow(row, seat1Bot, seat2Bot) {
  const names = [seat1Bot.name, seat2Bot.name];
  if (row.winnerSeat === 0) {
    return 'Nobody wins: ' + names[0] + ' ' + describeBid(row, 0) + ', ' + names[1] + ' ' + describeBid(row, 1) + '. The order goes unfilled.';
  }
  const w = row.winnerSeat - 1;
  const l = 1 - w;
  if (!row.valid[l]) {
    return names[w] + ' wins unopposed at ' + row.bids[w] + ' (' + names[l] + ' ' + describeBid(row, l) + '), profit ' + row.profit + ' after cost ' + row.cost + '.';
  }
  if (row.bids[0] === row.bids[1]) {
    return 'Equal bids ' + row.bids[0] + ' — fixed seat priority gives it to Seat 1 (' + names[0] + '), profit ' + row.profit + '.';
  }
  return names[w] + ' underbids ' + names[l] + ' ' + row.bids[w] + ' vs ' + row.bids[l] + ', spends ' + row.size + ' capacity, profit ' + row.profit + ' (bid − cost ' + row.cost + ').';
}

function describeBid(row, side) {
  if (row.valid[side]) return 'bid ' + row.bids[side];
  if (row.problems[side] === 'pass') return 'passed';
  return 'bid ' + row.bids[side] + ' (invalid: ' + row.problems[side] + ')';
}

export function counterfactual(row) {
  // The bid that would have flipped this order, for replay learning.
  if (row.winnerSeat === 0) {
    return row.cost + 1 <= row.ceiling
      ? 'Any valid bid of ' + (row.cost + 1) + '–' + row.ceiling + ' would have taken it unopposed.'
      : 'Unwinnable: cost ' + row.cost + ' is not below ceiling ' + row.ceiling + ', so no valid bid exists.';
  }
  const w = row.winnerSeat - 1;
  const l = 1 - w;
  const winningBid = row.bids[w];
  if (!row.valid[l]) return 'The loser needed any valid bid ≤ ' + winningBid + ' (and > cost ' + row.cost + ') to contest it.';
  if (l === 0) return 'Seat 1 needed ≤ ' + winningBid + ' to take it on seat priority; it bid ' + row.bids[l] + '.';
  return 'Seat 2 needed ≤ ' + (winningBid - 1) + ' to beat Seat 1 outright; it bid ' + row.bids[l] + '.';
}

export function canonicalLogText(duel) {
  const lines = ['botarena-duel/v1', 'seed=' + duel.seed, 'bots=' + duel.botIds.join(','), 'orders=' + duel.orders.map((o) => o.size + '/' + o.ceiling).join(',')];
  for (const leg of duel.legs) {
    lines.push('leg' + leg.leg + ' seats=' + leg.seatIds.join(','));
    for (const r of leg.rows) {
      lines.push([r.index, r.size, r.ceiling, r.bids[0], r.bids[1], r.winnerSeat, r.profit, r.capacityAfter.join('/'), r.scoreAfter.join('/')].join(':'));
    }
  }
  lines.push('total=' + duel.totals.join('/'));
  return lines.join('\n');
}

export function playDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const leg1 = playLeg(orders, botA, botB, seed, 1);
  const leg2 = playLeg(orders, botB, botA, seed, 2); // same orders, seats swapped
  const totals = [leg1.scores[0] + leg2.scores[1], leg1.scores[1] + leg2.scores[0]];
  const duel = {
    format: 'botarena-duel/v1',
    seed: String(seed),
    botIds: [botA.id, botB.id],
    botNames: [botA.name, botB.name],
    orders,
    legs: [leg1, leg2],
    totals,
    winnerId: totals[0] === totals[1] ? null : totals[0] > totals[1] ? botA.id : botB.id,
    seatPriority: SEAT_PRIORITY,
  };
  duel.hash = hashLogText(canonicalLogText(duel));
  duel.rows = duel.legs.flatMap((leg) => leg.rows); // 60 rows, leg 1 then leg 2
  return duel;
}

export function verifyDeterminism(botA, botB, seed) {
  const first = playDuel(botA, botB, seed);
  const second = playDuel(botA, botB, seed);
  return { hash: first.hash, rerunHash: second.hash, identical: first.hash === second.hash && canonicalLogText(first) === canonicalLogText(second) };
}

export function duelRowAt(duel, step) {
  // step 0 = before any order; step k = after k of the 60 orders.
  if (step <= 0) return null;
  return duel.rows[Math.min(step, duel.rows.length) - 1];
}

export function runningTotalsAt(duel, step) {
  // Totals in botA/botB order after `step` orders across both legs.
  let a = 0;
  let b = 0;
  let capA = START_CAPACITY;
  let capB = START_CAPACITY;
  for (let i = 0; i < Math.min(step, duel.rows.length); i++) {
    const row = duel.rows[i];
    const aIsSeat1 = row.leg === 1;
    a = aIsSeat1 ? row.scoreAfter[0] : duel.legs[0].scores[0] + row.scoreAfter[1];
    b = aIsSeat1 ? row.scoreAfter[1] : duel.legs[0].scores[1] + row.scoreAfter[0];
    capA = aIsSeat1 ? row.capacityAfter[0] : row.capacityAfter[1];
    capB = aIsSeat1 ? row.capacityAfter[1] : row.capacityAfter[0];
  }
  return { a, b, capA, capB };
}
