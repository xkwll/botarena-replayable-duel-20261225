// canvas-arena.js — draws the live duel: two bot towers, the order card
// in the middle, sealed bids revealed, capacity pips and the score race.

import { START_CAPACITY, runningTotalsAt } from './engine-duel.js';

export function drawArenaCanvas(canvas, duel, step) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#16204a');
  grad.addColorStop(1, '#0b1020');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  drawGrid(ctx, W, H);
  const totals = runningTotalsAt(duel, step);
  const row = step > 0 ? duel.rows[Math.min(step, 60) - 1] : null;
  drawBotTower(ctx, 70, 60, duel.botNames[0], '#ff7847', totals.a, totals.capA, row, duel, 0);
  drawBotTower(ctx, W - 300, 60, duel.botNames[1], '#4cc9f0', totals.b, totals.capB, row, duel, 1);
  drawOrderCard(ctx, W / 2, 52, duel, step, row);
  drawScoreRace(ctx, 70, H - 92, W - 140, duel, step);
}

function drawGrid(ctx, W, H) {
  ctx.strokeStyle = 'rgba(120,140,220,0.12)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 44) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y < H; y += 44) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawBotTower(ctx, x, y, name, color, score, capacity, row, duel, botIndex) {
  const w = 230;
  const h = 238;
  ctx.fillStyle = 'rgba(13,20,48,0.92)';
  roundRect(ctx, x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.stroke();
  // robot face
  ctx.fillStyle = color;
  roundRect(ctx, x + 65, y + 18, 100, 74, 18);
  ctx.fill();
  ctx.fillStyle = '#0b1020';
  ctx.beginPath(); ctx.arc(x + 95, y + 50, 10, 0, 7); ctx.arc(x + 135, y + 50, 10, 0, 7); ctx.fill();
  ctx.fillRect(x + 92, y + 72, 46, 7);
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(x + 115, y + 18); ctx.lineTo(x + 115, y + 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(x + 115, y, 6, 0, 7); ctx.fillStyle = '#ffd166'; ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#eef2ff';
  ctx.font = '800 27px system-ui, sans-serif';
  ctx.fillText(name, x + w / 2, y + 128);
  ctx.font = '800 34px ui-monospace, monospace';
  ctx.fillStyle = color;
  ctx.fillText(String(score) + ' pts', x + w / 2, y + 166);
  // capacity pips: 24 cells
  for (let i = 0; i < START_CAPACITY; i++) {
    const px = x + 22 + (i % 12) * 16;
    const py = y + 182 + Math.floor(i / 12) * 18;
    ctx.fillStyle = i < capacity ? '#2ee6a8' : 'rgba(154,167,199,0.25)';
    roundRect(ctx, px, py, 12, 12, 3);
    ctx.fill();
  }
  ctx.fillStyle = '#9aa7c7';
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText('capacity ' + capacity + ' / ' + START_CAPACITY, x + w / 2, y + 232);
  if (row && row.winnerId === duel.botIds[botIndex]) {
    ctx.fillStyle = '#ffd166';
    ctx.font = '800 19px system-ui, sans-serif';
    ctx.fillText('★ WINS ORDER +' + row.profit, x + w / 2, y - 12);
  }
}

function drawOrderCard(ctx, cx, y, duel, step, row) {
  const w = 300;
  const h = 238;
  const x = cx - w / 2;
  ctx.fillStyle = '#fff7e0';
  roundRect(ctx, x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#5a4300';
  ctx.font = '700 15px system-ui, sans-serif';
  if (!row) {
    ctx.font = '800 26px system-ui, sans-serif';
    ctx.fillText('READY', cx, y + 80);
    ctx.font = '600 17px system-ui, sans-serif';
    ctx.fillText('Press ▶ Play or Step →', cx, y + 118);
    ctx.fillText('60 sealed bids await', cx, y + 146);
    return;
  }
  ctx.fillText('LEG ' + row.leg + ' · ORDER ' + (row.index + 1) + ' / 30' + (row.leg === 2 ? ' · seats swapped' : ''), cx, y + 30);
  ctx.font = '800 40px system-ui, sans-serif';
  ctx.fillStyle = '#201600';
  ctx.fillText('📦 ' + row.size + (row.size === 1 ? ' unit' : ' units'), cx, y + 78);
  ctx.font = '700 21px system-ui, sans-serif';
  ctx.fillText('ceiling ' + row.ceiling + ' · cost ' + row.cost, cx, y + 110);
  const seatNames = row.leg === 1 ? duel.botNames : [duel.botNames[1], duel.botNames[0]];
  ctx.font = '800 24px ui-monospace, monospace';
  ctx.fillStyle = '#ff7847';
  ctx.fillText(seatNames[0] + ' bid ' + bidText(row, 0), cx, y + 152);
  ctx.fillStyle = '#118ab2';
  ctx.fillText(seatNames[1] + ' bid ' + bidText(row, 1), cx, y + 188);
  ctx.fillStyle = '#5a4300';
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.fillText(row.winnerSeat === 0 ? 'unfilled — no valid bid' : 'lowest valid bid wins · profit +' + row.profit, cx, y + 220);
}

function bidText(row, seatIndex) {
  if (!row.valid[seatIndex]) return row.problems[seatIndex] === 'pass' ? 'PASS' : String(row.bids[seatIndex]) + ' ✗';
  return String(row.bids[seatIndex]);
}

function drawScoreRace(ctx, x, y, w, duel, step) {
  ctx.fillStyle = 'rgba(13,20,48,0.9)';
  roundRect(ctx, x - 14, y - 26, w + 28, 84, 12);
  ctx.fill();
  ctx.strokeStyle = '#2a3560';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9aa7c7';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText('SCORE RACE — 60 orders (leg 1, then same orders seats-swapped)', x, y - 8);
  const maxScore = Math.max(40, duel.totals[0], duel.totals[1]);
  const series = [[], []];
  for (let s = 0; s <= 60; s++) {
    const t = runningTotalsAt(duel, s);
    series[0].push(t.a);
    series[1].push(t.b);
  }
  const colors = ['#ff7847', '#4cc9f0'];
  for (let b = 0; b < 2; b++) {
    ctx.strokeStyle = colors[b];
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let s = 0; s <= Math.min(step, 60); s++) {
      const px = x + (s / 60) * w;
      const py = y + 44 - (series[b][s] / maxScore) * 44;
      if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,209,102,0.6)';
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y);
  ctx.lineTo(x + w / 2, y + 46);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#ffd166';
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillText('leg 2 →', x + w / 2 + 6, y + 12);
}
