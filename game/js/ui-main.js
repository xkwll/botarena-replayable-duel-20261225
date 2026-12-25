// ui-main.js — BotArena screens: Arena, Replay, Leaderboard, Version
// comparison, Developer. Every screen is driven by the real engine;
// nothing here invents a number the engine did not produce.

import { playDuel, verifyDeterminism, runningTotalsAt, SEAT_PRIORITY } from './engine-duel.js';
import { BUILTIN_BOTS, VERSION_BOTS, botById } from './bots-builtin.js';
import { runRoundRobin, headToHeadMatrix } from './tournament-elo.js';
import { compareVersions } from './version-compare.js';
import { BOT_INTERFACE_DOC, CUSTOM_BOT_TEMPLATE, compileCustomBot, exportDuelLogJson, importDuelLogJson, downloadTextFile } from './bot-sdk-and-log-io.js';
import { drawArenaCanvas } from './canvas-arena.js';
import { shortHash } from './rng-and-hash.js';

const params = new URLSearchParams(location.search);
const state = {
  customBots: [],
  arena: { a: params.get('a') || 'marge', b: params.get('b') || 'sniper', seed: params.get('seed') || 'arena-1', step: Number(params.get('step') || 40), playing: false, speed: 2, timer: null },
  replay: { a: params.get('a') || 'marge', b: params.get('b') || 'sniper', seed: params.get('seed') || 'arena-1', step: Number(params.get('rstep') || 34), playing: false, speed: 1, timer: null, imported: null },
  leaderboardSeed: params.get('lseed') || 'league-2026',
  compare: { x: 'taktik-v1', y: 'taktik-v2' },
};

function allBots() { return BUILTIN_BOTS.concat(VERSION_BOTS, state.customBots); }
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function botOptions(selected) {
  return allBots().map((b) => '<option value="' + b.id + '"' + (b.id === selected ? ' selected' : '') + '>' + esc(b.name) + '</option>').join('');
}
function bidCell(row, seatIndex) {
  if (!row.valid[seatIndex]) return '<span class="pass">' + (row.problems[seatIndex] === 'pass' ? 'pass' : esc(row.bids[seatIndex]) + ' ✗ ' + esc(row.problems[seatIndex])) + '</span>';
  const won = row.winnerSeat === seatIndex + 1;
  return '<span class="' + (won ? 'win' : '') + '">' + row.bids[seatIndex] + (won ? ' ★' : '') + '</span>';
}
function seedHashBanner(duel, verified) {
  return '<div class="seedhash"><div><div class="k">Seed</div><div class="v">' + esc(duel.seed) + '</div></div>' +
    '<div><div class="k">Duel-log hash</div><div class="v">#' + shortHash(duel.hash) + '</div></div>' +
    '<div class="note">full ' + duel.hash + '<br>' + SEAT_PRIORITY +
    (verified ? '<br><span class="ok">✓ replay verified — re-run produced the identical hash</span>' : '') + '</div></div>';
}
function duelLogTable(duel, step, limit) {
  const rows = duel.rows.slice(0, limit || 60).map((row, i) => {
    const seatNames = row.leg === 1 ? duel.botNames : [duel.botNames[1], duel.botNames[0]];
    const cls = i + 1 === step ? 'now' : i + 1 > step ? 'dim' : '';
    return '<tr class="' + cls + '"><td>L' + row.leg + ' #' + (row.index + 1) + '</td><td>' + row.size + 'u</td><td>≤' + row.ceiling + '</td>' +
      '<td title="' + esc(seatNames[0]) + '">' + bidCell(row, 0) + '</td><td title="' + esc(seatNames[1]) + '">' + bidCell(row, 1) + '</td>' +
      '<td>' + (row.winnerSeat === 0 ? '<span class="pass">unfilled</span>' : '<span class="win">+' + row.profit + '</span>') + '</td>' +
      '<td>' + row.capacityAfter.join(' / ') + '</td><td>' + row.scoreAfter.join(' – ') + '</td></tr>';
  }).join('');
  return '<div class="scroll"><table><tr><th>Order</th><th>Size</th><th>Ceil</th><th>Seat 1 bid</th><th>Seat 2 bid</th><th>Profit</th><th>Capacity</th><th>Leg score</th></tr>' + rows + '</table></div>';
}
function transportHtml(kind, step, speed, playing) {
  return '<div class="transport">' +
    '<button class="act" data-act="' + kind + '-back">⏮ Step back</button>' +
    '<button class="act primary" data-act="' + kind + '-play">' + (playing ? '⏸ Pause' : '▶ Play') + '</button>' +
    '<button class="act" data-act="' + kind + '-fwd">Step forward ⏭</button>' +
    '<span class="step">order ' + step + ' / 60</span>' +
    '<label>Speed <select data-act="' + kind + '-speed">' +
    [0.5, 1, 2, 4, 8].map((s) => '<option value="' + s + '"' + (s === speed ? ' selected' : '') + '>' + s + '×</option>').join('') +
    '</select></label></div>' +
    '<input type="range" min="0" max="60" value="' + step + '" data-act="' + kind + '-scrub" aria-label="Scrub through the 60 orders">';
}
function stopTimer(slot) { if (slot.timer) { clearInterval(slot.timer); slot.timer = null; } slot.playing = false; }
function scrollLogToCurrentRow(root) {
  const now = root.querySelector('tr.now');
  if (now) now.closest('.scroll').scrollTop = Math.max(0, now.offsetTop - 110);
}
function wireTransport(root, kind, slot, rerender) {
  root.querySelector('[data-act="' + kind + '-fwd"]').onclick = () => { stopTimer(slot); slot.step = Math.min(60, slot.step + 1); rerender(); };
  root.querySelector('[data-act="' + kind + '-back"]').onclick = () => { stopTimer(slot); slot.step = Math.max(0, slot.step - 1); rerender(); };
  root.querySelector('[data-act="' + kind + '-scrub"]').oninput = (e) => { stopTimer(slot); slot.step = Number(e.target.value); rerender(); };
  root.querySelector('[data-act="' + kind + '-speed"]').onchange = (e) => { slot.speed = Number(e.target.value); if (slot.playing) startPlaying(slot, rerender); };
  root.querySelector('[data-act="' + kind + '-play"]').onclick = () => {
    if (slot.playing) { stopTimer(slot); rerender(); return; }
    if (slot.step >= 60) slot.step = 0;
    startPlaying(slot, rerender);
  };
}
function startPlaying(slot, rerender) {
  stopTimer(slot);
  slot.playing = true;
  slot.timer = setInterval(() => {
    slot.step += 1;
    if (slot.step >= 60) stopTimer(slot);
    rerender();
  }, Math.round(650 / slot.speed));
  rerender();
}

// ---------- Screen 1: Arena / live duel ----------
export function renderArenaScreen() {
  const slot = state.arena;
  const botA = botById(slot.a, VERSION_BOTS.concat(state.customBots));
  const botB = botById(slot.b, VERSION_BOTS.concat(state.customBots));
  const duel = playDuel(botA, botB, slot.seed);
  const verified = verifyDeterminism(botA, botB, slot.seed).identical;
  const totals = runningTotalsAt(duel, slot.step);
  const row = slot.step > 0 ? duel.rows[slot.step - 1] : null;
  const root = document.getElementById('screen-arena');
  root.innerHTML =
    '<div class="controls">' +
    '<label>Bot A <select id="arenaA">' + botOptions(slot.a) + '</select></label>' +
    '<label>Bot B <select id="arenaB">' + botOptions(slot.b) + '</select></label>' +
    '<label>Seed <input type="text" id="arenaSeed" value="' + esc(slot.seed) + '"></label>' +
    '<button class="act primary" id="arenaRun">Run duel</button>' +
    '<button class="act" id="arenaRandom">🎲 New seed</button>' +
    '<button class="act" id="arenaExport">⬇ Export log JSON</button></div>' +
    seedHashBanner(duel, verified) +
    '<div class="grid"><div class="card"><canvas id="arenaCanvas" width="980" height="470"></canvas>' +
    transportHtml('arena', slot.step, slot.speed, slot.playing) +
    (row ? '<div class="why"><b>Why:</b> ' + esc(row.why) + '<br><span class="cf">Counterfactual: ' + esc(row.counterfactual) + '</span></div>' : '<div class="why">60 sealed bids: 30 orders, then the same 30 with seats swapped.</div>') +
    '</div><div class="card"><h2>' + esc(botA.name) + ' vs ' + esc(botB.name) + '</h2>' +
    '<div class="bigscore"><span style="color:#ff7847">' + totals.a + '</span><span class="note">' + (slot.step >= 60 ? (duel.winnerId ? esc(duel.winnerId === botA.id ? botA.name : botB.name) + ' wins the duel' : 'Draw') : 'running score') + '</span><span style="color:#4cc9f0">' + totals.b + '</span></div>' +
    '<div class="note">Final totals (both legs): <b>' + duel.totals[0] + ' – ' + duel.totals[1] + '</b> · leg 1 ' + duel.legs[0].scores.join('–') + ' · leg 2 (swapped) ' + duel.legs[1].scores.join('–') + '</div>' +
    '<h3>Match log — both bids, winner, capacity, score</h3>' + duelLogTable(duel, slot.step) +
    '</div></div>';
  drawArenaCanvas(document.getElementById('arenaCanvas'), duel, slot.step);
  scrollLogToCurrentRow(root);
  wireTransport(root, 'arena', slot, renderArenaScreen);
  root.querySelector('#arenaRun').onclick = () => {
    slot.a = root.querySelector('#arenaA').value;
    slot.b = root.querySelector('#arenaB').value;
    slot.seed = root.querySelector('#arenaSeed').value || 'ember-7';
    slot.step = 0; stopTimer(slot); renderArenaScreen();
  };
  root.querySelector('#arenaRandom').onclick = () => {
    slot.seed = 'seed-' + Math.floor(performance.now() % 100000);
    slot.step = 0; stopTimer(slot); renderArenaScreen();
  };
  root.querySelector('#arenaExport').onclick = () => downloadTextFile('botarena-' + duel.seed + '-' + shortHash(duel.hash) + '.json', exportDuelLogJson(duel));
}

// ---------- Screen 2: Replay ----------
export function renderReplayScreen() {
  const slot = state.replay;
  const botA = botById(slot.a, VERSION_BOTS.concat(state.customBots));
  const botB = botById(slot.b, VERSION_BOTS.concat(state.customBots));
  const duel = slot.imported ? slot.imported.duel : playDuel(botA, botB, slot.seed);
  const verified = slot.imported ? slot.imported.hashMatches : verifyDeterminism(botA, botB, slot.seed).identical;
  const row = slot.step > 0 ? duel.rows[slot.step - 1] : null;
  const root = document.getElementById('screen-replay');
  root.innerHTML =
    '<div class="controls">' +
    '<label>Bot A <select id="replayA">' + botOptions(slot.a) + '</select></label>' +
    '<label>Bot B <select id="replayB">' + botOptions(slot.b) + '</select></label>' +
    '<label>Seed <input type="text" id="replaySeed" value="' + esc(slot.seed) + '"></label>' +
    '<button class="act primary" id="replayOpen">Open replay from seed</button>' +
    '<label>or import log JSON <input type="file" id="replayImport" accept=".json,application/json"></label></div>' +
    '<div class="card"><h2>⏪ Replay — every order, why it was won or lost</h2>' +
    seedHashBanner(duel, verified) +
    transportHtml('replay', slot.step, slot.speed, slot.playing) +
    (row
      ? '<div class="why" style="font-size:17px"><b>Leg ' + row.leg + ' · order ' + (row.index + 1) + '/30</b> — ' + row.size + ' units, ceiling ' + row.ceiling + ', cost ' + row.cost + '<br>' +
        '<b>Why:</b> ' + esc(row.why) + '<br><span class="cf">What would have flipped it: ' + esc(row.counterfactual) + '</span><br>' +
        '<span class="note">Capacity after: ' + row.capacityAfter.join(' / ') + ' · leg score ' + row.scoreAfter.join(' – ') + ' · ' + SEAT_PRIORITY + '</span></div>'
      : '<div class="why">Scrub or step to any of the 60 orders.</div>') +
    duelLogTable(duel, slot.step) +
    '<p class="note">Final: <b>' + duel.totals[0] + ' – ' + duel.totals[1] + '</b> (' + esc(duel.botNames[0]) + ' vs ' + esc(duel.botNames[1]) + '). ' +
    'Re-running seed <b>' + esc(duel.seed) + '</b> with the same two bots reproduces hash <b>#' + shortHash(duel.hash) + '</b> exactly.</p></div>';
  wireTransport(root, 'replay', slot, renderReplayScreen);
  scrollLogToCurrentRow(root);
  root.querySelector('#replayOpen').onclick = () => {
    slot.a = root.querySelector('#replayA').value;
    slot.b = root.querySelector('#replayB').value;
    slot.seed = root.querySelector('#replaySeed').value || 'ember-7';
    slot.imported = null; slot.step = 0; stopTimer(slot); renderReplayScreen();
  };
  root.querySelector('#replayImport').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      slot.imported = importDuelLogJson(await file.text());
      slot.step = 60;
      renderReplayScreen();
      alert(slot.imported.hashMatches ? 'Imported. Hash verified: #' + shortHash(slot.imported.duel.hash) : 'Imported, but the hash does NOT match the log contents.');
    } catch (err) { alert('Import failed: ' + err.message); }
  };
}

// ---------- Screen 3: Leaderboard ----------
export function renderLeaderboardScreen() {
  const { rows, duels, pairCount, duelCount } = runRoundRobin(BUILTIN_BOTS, state.leaderboardSeed);
  const matrix = headToHeadMatrix(BUILTIN_BOTS, duels);
  const root = document.getElementById('screen-leaderboard');
  const medals = ['🥇', '🥈', '🥉'];
  const body = rows.map((r) =>
    '<tr><td><span class="medal">' + (medals[r.rank - 1] || r.rank + '.') + '</span> <b style="color:' + r.bot.color + '">' + esc(r.bot.name) + '</b></td>' +
    '<td>' + r.played + '</td><td>' + r.wins + '</td><td>' + r.draws + '</td><td>' + r.losses + '</td>' +
    '<td><b>' + r.leaguePoints + '</b></td><td>' + r.averageScore.toFixed(1) + '</td>' +
    '<td class="elo">' + Math.round(r.elo) + '</td><td class="note">' + r.eloHistory[0] + ' → ' + Math.round(r.elo) + '</td></tr>').join('');
  const matrixHtml = '<table><tr><th>League pts vs</th>' + BUILTIN_BOTS.map((b) => '<th>' + esc(b.name.slice(0, 4)) + '</th>').join('') + '</tr>' +
    BUILTIN_BOTS.map((a) => '<tr><td><b style="color:' + a.color + '">' + esc(a.name) + '</b></td>' +
      BUILTIN_BOTS.map((b) => '<td>' + (a.id === b.id ? '—' : matrix[a.id][b.id]) + '</td>').join('') + '</tr>').join('') + '</table>';
  root.innerHTML =
    '<div class="controls"><label>League seed <input type="text" id="leagueSeed" value="' + esc(state.leaderboardSeed) + '"></label>' +
    '<button class="act primary" id="leagueRun">Run round-robin</button>' +
    '<span class="note">' + pairCount + ' pairs × both seat orders = ' + duelCount + ' duels · ' + (duelCount * 60) + ' orders · 3 pts win / 1 draw · Elo K=24 from 1500</span></div>' +
    '<div class="grid"><div class="card"><h2>🏆 Leaderboard — round-robin of all 8 bots</h2>' +
    '<table><tr><th>Bot</th><th>P</th><th>W</th><th>D</th><th>L</th><th>League pts</th><th>Avg score</th><th>Elo</th><th>Elo path</th></tr>' + body + '</table>' +
    '<p class="note">Champion <b>' + esc(rows[0].bot.name) + '</b>: ' + rows[0].leaguePoints + ' league points, Elo ' + Math.round(rows[0].elo) + ', average duel score ' + rows[0].averageScore.toFixed(1) + '.</p></div>' +
    '<div class="card"><h2>Head-to-head matrix</h2>' + matrixHtml +
    '<h3>Meet the bots</h3><div class="botgrid">' +
    BUILTIN_BOTS.map((b) => '<div class="botcard" style="border-top-color:' + b.color + '"><b style="color:' + b.color + '">' + esc(b.name) + '</b><p>' + esc(b.tagline) + '</p></div>').join('') +
    '</div></div></div>';
  root.querySelector('#leagueRun').onclick = () => {
    state.leaderboardSeed = root.querySelector('#leagueSeed').value || 'league-2026';
    renderLeaderboardScreen();
  };
}

// ---------- Screen 4: Version comparison ----------
export function renderCompareScreen() {
  const opponents = ['sprint', 'marge', 'actuary'].map((id) => botById(id));
  const seeds = ['cmp-1', 'cmp-2', 'cmp-3', 'cmp-4', 'cmp-5'];
  const botX = botById(state.compare.x, VERSION_BOTS.concat(state.customBots));
  const botY = botById(state.compare.y, VERSION_BOTS.concat(state.customBots));
  const result = compareVersions(botX, botY, opponents, seeds);
  const flipped = result.changedOrders.filter((c) => c.flipped);
  const root = document.getElementById('screen-compare');
  root.innerHTML =
    '<div class="controls"><label>Version X <select id="cmpX">' + botOptions(state.compare.x) + '</select></label>' +
    '<label>Version Y <select id="cmpY">' + botOptions(state.compare.y) + '</select></label>' +
    '<button class="act primary" id="cmpRun">Compare on identical tasks</button>' +
    '<span class="note">same 3 opponents × same 5 seeds × 2 versions = ' + result.duelCount + ' duels</span></div>' +
    '<div class="grid"><div class="card"><h2>🔀 ' + esc(botX.name) + ' → ' + esc(botY.name) + '</h2>' +
    '<div class="bigscore"><span>' + result.xTotal + '</span><span class="' + (result.diff >= 0 ? 'diffpos' : 'diffneg') + '">' + (result.diff >= 0 ? '+' : '') + result.diff + ' pts</span><span>' + result.yTotal + '</span></div>' +
    '<table><tr><th>Opponent (same seeds)</th><th>' + esc(botX.name) + '</th><th>' + esc(botY.name) + '</th><th>Diff</th><th>Wins X→Y</th></tr>' +
    result.perOpponent.map((p) => '<tr><td><b style="color:' + p.opponent.color + '">' + esc(p.opponent.name) + '</b> × ' + p.seeds + ' seeds</td><td>' + p.xScore + '</td><td>' + p.yScore + '</td>' +
      '<td class="' + (p.diff >= 0 ? 'diffpos' : 'diffneg') + '">' + (p.diff >= 0 ? '+' : '') + p.diff + '</td><td>' + p.xWins + ' → ' + p.yWins + '</td></tr>').join('') +
    '<tr><td><b>Total</b></td><td><b>' + result.xTotal + '</b></td><td><b>' + result.yTotal + '</b></td><td class="' + (result.diff >= 0 ? 'diffpos' : 'diffneg') + '">' + (result.diff >= 0 ? '+' : '') + result.diff + '</td><td>' + result.xWins + ' → ' + result.yWins + '</td></tr></table>' +
    '<p class="note">' + result.changedOrders.length + ' orders changed bid or outcome; ' + flipped.length + ' flipped win/loss outright. ' +
    (result.diff > 0 ? esc(botY.name) + ' is the better version on identical tasks.' : result.diff < 0 ? esc(botX.name) + ' still leads — the change did not pay.' : 'Dead level on identical tasks.') + '</p></div>' +
    '<div class="card"><h2>Orders where the result changed (' + flipped.length + ' flips)</h2><div class="scroll tall">' +
    '<table><tr><th>vs · seed · order</th><th>Order</th><th>X bid → outcome</th><th>Y bid → outcome</th></tr>' +
    flipped.slice(0, 40).map((c) => '<tr><td>' + esc(c.opponentName) + ' · ' + esc(c.seed) + ' · L' + c.leg + ' #' + (c.index + 1) + '</td>' +
      '<td>' + c.size + 'u ≤' + c.ceiling + '</td><td>' + (c.xBid === null ? 'pass' : c.xBid) + ' → ' + esc(c.xOutcome) + '</td>' +
      '<td>' + (c.yBid === null ? 'pass' : c.yBid) + ' → <b>' + esc(c.yOutcome) + '</b></td></tr>').join('') +
    '</table></div></div></div>';
  root.querySelector('#cmpRun').onclick = () => {
    state.compare.x = root.querySelector('#cmpX').value;
    state.compare.y = root.querySelector('#cmpY').value;
    renderCompareScreen();
  };
}

// ---------- Screen 5: Developer ----------
export function renderDeveloperScreen() {
  const root = document.getElementById('screen-developer');
  root.innerHTML =
    '<div class="grid"><div class="card"><h2>🛠 Bot interface</h2><pre class="doc">' + esc(BOT_INTERFACE_DOC) + '</pre>' +
    '<h3>Duel-log JSON export / import</h3><p class="note">Export any duel from the Arena; import it in Replay — the hash is recomputed from the log contents and must match, or the import is flagged.</p>' +
    '<button class="act" id="devSelfTest">▶ Run determinism self-test (200 seeds)</button> <span id="devSelfTestOut" class="note"></span></div>' +
    '<div class="card"><h2>✍ Custom bot editor — paste JavaScript</h2>' +
    '<label>Bot name <input type="text" id="customName" value="MyBot"></label>' +
    '<textarea id="customSource" rows="11">' + esc(CUSTOM_BOT_TEMPLATE) + '</textarea>' +
    '<div class="transport"><button class="act primary" id="customAdd">Compile + add bot</button><span id="customMsg" class="note"></span></div>' +
    '<p class="note">Compiled bots join every bot picker (Arena, Replay, Compare) immediately. A bot that throws or bids illegally simply loses that order — the log says why.</p>' +
    '<h3>Built-in roster (8)</h3><div class="botgrid">' +
    BUILTIN_BOTS.map((b) => '<div class="botcard" style="border-top-color:' + b.color + '"><b style="color:' + b.color + '">' + esc(b.name) + '</b><p>' + esc(b.tagline) + '</p></div>').join('') +
    '</div></div></div>';
  root.querySelector('#customAdd').onclick = () => {
    const msg = root.querySelector('#customMsg');
    try {
      const bot = compileCustomBot(root.querySelector('#customName').value || 'MyBot', root.querySelector('#customSource').value);
      state.customBots = state.customBots.filter((b) => b.id !== bot.id).concat(bot);
      msg.innerHTML = '<span class="ok" style="color:var(--teal)">✓ ' + esc(bot.name) + ' compiled and added to all pickers.</span>';
      state.arena.a = bot.id;
    } catch (err) { msg.textContent = '✗ ' + err.message; }
  };
  root.querySelector('#devSelfTest').onclick = () => {
    const out = root.querySelector('#devSelfTestOut');
    let ok = 0;
    for (let i = 0; i < 200; i++) {
      const a = BUILTIN_BOTS[i % 8];
      const b = BUILTIN_BOTS[(i * 3 + 1) % 8];
      if (verifyDeterminism(a, b, 'selftest-' + i).identical) ok += 1;
    }
    out.innerHTML = '<b style="color:var(--teal)">' + ok + '/200 duels reproduced bit-for-bit</b> (same seed + bots → same hash).';
  };
}

const RENDERERS = { arena: renderArenaScreen, replay: renderReplayScreen, leaderboard: renderLeaderboardScreen, compare: renderCompareScreen, developer: renderDeveloperScreen };
export function showScreen(name) {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.screen === name));
  document.querySelectorAll('section.screen').forEach((s) => s.classList.toggle('on', s.id === 'screen-' + name));
  RENDERERS[name]();
}
document.querySelectorAll('#tabs button').forEach((b) => { b.onclick = () => showScreen(b.dataset.screen); });
showScreen(params.get('screen') || 'arena');
