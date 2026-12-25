// tournament-elo.js — round-robin leaderboard with league points and Elo.
// Every pair plays both seat orders (two duels, neighbouring seeds);
// a duel itself already swaps seats between its two legs.

import { playDuel } from './engine-duel.js';

export function expectedEloScore(ratingA, ratingB) {
  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
}

export function runRoundRobin(bots, baseSeed) {
  const table = new Map(bots.map((b) => [b.id, {
    bot: b, played: 0, wins: 0, draws: 0, losses: 0,
    leaguePoints: 0, totalScore: 0, elo: 1500, eloHistory: [1500],
  }]));
  const duels = [];
  let pairIndex = 0;
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const [first, second] of [[bots[i], bots[j]], [bots[j], bots[i]]]) {
        const seed = String(baseSeed) + '-rr' + pairIndex + '-' + first.id + '-first';
        const duel = playDuel(first, second, seed);
        duels.push(duel);
        recordDuel(table.get(first.id), table.get(second.id), duel.totals[0], duel.totals[1]);
      }
      pairIndex += 1;
    }
  }
  const rows = [...table.values()].map((r) => ({ ...r, averageScore: r.totalScore / Math.max(1, r.played) }));
  rows.sort((x, y) => y.leaguePoints - x.leaguePoints || y.elo - x.elo || y.averageScore - x.averageScore);
  rows.forEach((r, i) => { r.rank = i + 1; });
  return { rows, duels, pairCount: pairIndex, duelCount: duels.length };
}

function recordDuel(rowA, rowB, scoreA, scoreB) {
  rowA.played += 1;
  rowB.played += 1;
  rowA.totalScore += scoreA;
  rowB.totalScore += scoreB;
  const outcomeA = scoreA > scoreB ? 1 : scoreA === scoreB ? 0.5 : 0;
  if (outcomeA === 1) { rowA.wins += 1; rowB.losses += 1; rowA.leaguePoints += 3; }
  else if (outcomeA === 0) { rowB.wins += 1; rowA.losses += 1; rowB.leaguePoints += 3; }
  else { rowA.draws += 1; rowB.draws += 1; rowA.leaguePoints += 1; rowB.leaguePoints += 1; }
  const k = 24;
  const expectedA = expectedEloScore(rowA.elo, rowB.elo);
  rowA.elo += k * (outcomeA - expectedA);
  rowB.elo += k * ((1 - outcomeA) - (1 - expectedA));
  rowA.eloHistory.push(Math.round(rowA.elo));
  rowB.eloHistory.push(Math.round(rowB.elo));
}

export function headToHeadMatrix(bots, duels) {
  // matrix[a][b] = league points a took from b across both seat orders.
  const matrix = {};
  for (const a of bots) { matrix[a.id] = {}; for (const b of bots) matrix[a.id][b.id] = null; }
  for (const duel of duels) {
    const [a, b] = duel.botIds;
    const pts = duel.totals[0] > duel.totals[1] ? [3, 0] : duel.totals[0] < duel.totals[1] ? [0, 3] : [1, 1];
    matrix[a][b] = (matrix[a][b] || 0) + pts[0];
    matrix[b][a] = (matrix[b][a] || 0) + pts[1];
  }
  return matrix;
}
