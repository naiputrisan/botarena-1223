// BotArena app: arena (live duel), replay, leaderboard, version
// comparison and the developer page. Every screen is driven by the
// real engine in engine.js — no hard-coded results anywhere.

import {
  runDuel, duelSteps, exportDuelLogJson, importDuelLogJson,
  START_CAPACITY, ORDERS_PER_DUEL,
} from './engine.js';
import { ALL_BOTS, REFERENCE_BOTS, botById, botLabel } from './bots.js';
import { roundRobinLeaderboard, compareBotVersions } from './league.js';

const screenEl = document.getElementById('screen');
const params = new URLSearchParams(location.search);

const state = {
  screen: 'arena',
  arena: { a: 'taktik-v1', b: 'sprint-v1', seed: 424242, log: null, step: -1, timer: null },
  replay: { a: 'taktik-v1', b: 'marge-v1', seed: 424242, log: null, step: 17, notice: '' },
  compare: { x: 'marge-v1', y: 'marge-v2' },
  devNotice: '',
  leagueCache: null,
};

function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function botOptions(selectedId) {
  return ALL_BOTS.map((b) => `<option value="${b.id}"${b.id === selectedId ? ' selected' : ''}>${esc(botLabel(b))}</option>`).join('');
}

function hashBanner(log) {
  return `<div class="hash-banner">
    <span><span class="k">Seed</span><span class="v">${log.seed}</span></span>
    <span><span class="k">Log hash</span><span class="v hash">#${log.hash}</span></span>
  </div>`;
}

/** Cumulative score + capacity per bot after `step` revealed orders. */
function boardState(log, step) {
  const steps = duelSteps(log);
  const score = { [log.botA.id]: 0, [log.botB.id]: 0 };
  let capacity = { [log.botA.id]: START_CAPACITY, [log.botB.id]: START_CAPACITY };
  for (let i = 0; i <= step && i < steps.length; i++) {
    const { playing, round } = steps[i];
    if (round.winnerBotId) score[round.winnerBotId] += round.profit;
    capacity = {
      [playing.seats[0]]: round.capacityAfter[0],
      [playing.seats[1]]: round.capacityAfter[1],
    };
  }
  return { score, capacity, steps };
}

function botCard(log, botInfo, cssClass, seatLabel, score, capacity) {
  const pct = Math.round((capacity / START_CAPACITY) * 100);
  return `<div class="bot-card ${cssClass}">
    <div class="who"><span class="name">${esc(botInfo.name)} ${esc(botInfo.version)}</span>
    <span class="seat">${seatLabel}</span></div>
    <div class="score">${score} <small>points</small></div>
    <div class="capbar"><div style="width:${pct}%"></div></div>
    <div class="cap-label">Capacity left: ${capacity} / ${START_CAPACITY} units</div>
  </div>`;
}

function bidCard(log, playing, round, seat) {
  const botId = playing.seats[seat];
  const name = playing.seatNames[seat];
  const bid = round.bids[seat];
  const won = round.winnerSeat === seat;
  let note;
  if (bid === null) note = 'Passed — no bid submitted.';
  else if (!round.valid[seat]) note = `Invalid: ${round.problems[seat]}.`;
  else if (won) note = `Wins the order · profit ${bid} − cost ${round.cost} = +${round.profit} points.`;
  else note = 'Valid bid, but not the lowest.';
  return `<div class="bid-card${won ? ' winner' : ''}">
    <div class="bid-who">Seat ${seat + 1} · ${esc(name)} (${esc(botId)})${seat === 0 ? ' · tie priority' : ''}</div>
    <div class="bid-value">${bid === null ? 'PASS' : bid}</div>
    <div class="bid-note">${esc(note)}</div>
  </div>`;
}

/** The shared duel board used by both the arena and the replay. */
function duelBoard(log, step) {
  const { score, capacity, steps } = boardState(log, step);
  const current = step >= 0 ? steps[step] : null;
  const playingNo = current ? current.playing.playing + 1 : 1;
  const seatOf = (botId) => {
    const playing = current ? current.playing : log.playings[0];
    return playing.seats[0] === botId ? 'Seat 1 this playing' : 'Seat 2 this playing';
  };
  let orderHtml;
  if (!current) {
    orderHtml = `<div class="order-panel"><div class="order-head">
      <h2>Ready — 30 orders, played twice with seats swapped</h2></div>
      <p class="lede" style="margin-top:8px">Press Play or step forward. Both bots bid in secret on
      every order; the lowest valid bid wins and earns its bid minus cost (3 per unit).
      Seat 1 wins equal bids. An order with no valid bid goes to nobody.</p></div>`;
  } else {
    const { playing, round } = current;
    const units = '<span class="units">' + '<i></i>'.repeat(round.size) + '</span>';
    orderHtml = `<div class="order-panel">
      <div class="order-head">
        <h2>Playing ${playingNo} of 2 · Order ${round.index + 1} of ${ORDERS_PER_DUEL}</h2>
        <div class="order-facts">
          <span>Size <b>${round.size} units</b>${units}</span>
          <span>Ceiling <b>${round.ceiling} pts</b></span>
          <span>Cost <b>${round.cost} pts</b></span>
        </div>
      </div>
      <div class="bid-row">${bidCard(log, playing, round, 0)}${bidCard(log, playing, round, 1)}</div>
      <div class="why"><b>Why:</b> ${esc(round.reason)}</div>
    </div>`;
  }
  const chips = steps.map(({ playing, round }, i) => {
    let cls = 'chip';
    if (i > step) cls += ' future';
    else if (round.winnerBotId === log.botA.id) cls += ' win-a';
    else if (round.winnerBotId === log.botB.id) cls += ' win-b';
    else cls += ' win-none';
    if (i === step) cls += ' current';
    return `<button class="${cls}" data-jump="${i}" title="Playing ${playing.playing + 1}, order ${round.index + 1}">${round.index + 1}</button>`;
  }).join('');
  const finished = step >= steps.length - 1;
  return `${hashBanner(log)}
  <div class="scoreboard">
    ${botCard(log, log.botA, 'seat-a', seatOf(log.botA.id), score[log.botA.id], capacity[log.botA.id])}
    <div class="versus"><div><div class="vs">VS</div><div>Playing ${playingNo} / 2<br>seats ${playingNo === 1 ? 'as drawn' : 'swapped'}</div></div></div>
    ${botCard(log, log.botB, 'seat-b', seatOf(log.botB.id), score[log.botB.id], capacity[log.botB.id])}
  </div>
  ${orderHtml}
  ${finished ? `<div class="result-banner">Final: ${esc(log.result)} · totals ${log.totalScore[log.botA.id]}–${log.totalScore[log.botB.id]} · seed ${log.seed} · hash #${log.hash}</div>` : ''}
  <div class="strip"><h3>All 60 orders (playing 1 then playing 2) — amber ${esc(log.botA.name)}, cyan ${esc(log.botB.name)}, grey nobody</h3>
  <div class="chips">${chips}</div></div>`;
}

function transport(step, total, playing) {
  return `<div class="transport">
    <button class="ghost" data-act="restart">⏮ Restart</button>
    <button class="ghost" data-act="back" ${step < 0 ? 'disabled' : ''}>◀ Step back</button>
    <button class="action" data-act="playpause">${playing ? '⏸ Pause' : '▶ Play'}</button>
    <button class="ghost" data-act="forward" ${step >= total - 1 ? 'disabled' : ''}>Step forward ▶</button>
    <input type="range" min="-1" max="${total - 1}" value="${step}" data-act="scrub" aria-label="Duel progress">
    <span class="pos">Order ${Math.max(step + 1, 0)} / ${total}</span>
  </div>`;
}

function bindTransport(view, rerender) {
  const total = 60;
  screenEl.querySelectorAll('[data-act]').forEach((el) => {
    const act = el.dataset.act;
    if (act === 'scrub') {
      el.addEventListener('input', () => { view.step = Number(el.value); stopTimer(view); rerender(); });
      return;
    }
    el.addEventListener('click', () => {
      if (act === 'restart') { view.step = -1; stopTimer(view); }
      if (act === 'back') { view.step = Math.max(-1, view.step - 1); stopTimer(view); }
      if (act === 'forward') { view.step = Math.min(total - 1, view.step + 1); stopTimer(view); }
      if (act === 'playpause') {
        if (view.timer) stopTimer(view);
        else {
          if (view.step >= total - 1) view.step = -1;
          view.timer = setInterval(() => {
            view.step += 1;
            if (view.step >= total - 1) stopTimer(view);
            rerender();
          }, 700);
        }
      }
      rerender();
    });
  });
  screenEl.querySelectorAll('[data-jump]').forEach((el) => {
    el.addEventListener('click', () => { view.step = Number(el.dataset.jump); stopTimer(view); rerender(); });
  });
}

function stopTimer(view) {
  if (view.timer) { clearInterval(view.timer); view.timer = null; }
}

function ensureArenaLog() {
  const a = state.arena;
  if (!a.log) a.log = runDuel(a.seed, botById(a.a), botById(a.b));
  return a.log;
}

function renderArena() {
  const a = state.arena;
  const log = ensureArenaLog();
  screenEl.innerHTML = `
    <div class="controls">
      <label>Bot A<select id="arena-a">${botOptions(a.a)}</select></label>
      <label>Bot B<select id="arena-b">${botOptions(a.b)}</select></label>
      <label>Seed<input type="number" id="arena-seed" value="${a.seed}"></label>
      <button class="action" id="arena-new">New duel</button>
      <button class="ghost" id="arena-replay">Open in Replay</button>
      <button class="ghost" id="arena-export">Export log JSON</button>
    </div>
    ${duelBoard(log, a.step)}
    ${transport(a.step, 60, Boolean(a.timer))}`;
  document.getElementById('arena-new').addEventListener('click', () => {
    a.a = document.getElementById('arena-a').value;
    a.b = document.getElementById('arena-b').value;
    a.seed = Number(document.getElementById('arena-seed').value) || 0;
    a.log = runDuel(a.seed, botById(a.a), botById(a.b));
    a.step = -1; stopTimer(a); renderArena();
  });
  document.getElementById('arena-replay').addEventListener('click', () => {
    state.replay.log = log; state.replay.step = Math.max(a.step, 0);
    state.replay.seed = log.seed; state.replay.a = log.botA.id; state.replay.b = log.botB.id;
    showScreen('replay');
  });
  document.getElementById('arena-export').addEventListener('click', () => downloadLog(log));
  bindTransport(a, renderArena);
}

function renderReplay() {
  const r = state.replay;
  if (!r.log) r.log = runDuel(r.seed, botById(r.a), botById(r.b));
  const log = r.log;
  screenEl.innerHTML = `
    <h2 class="screen-title">Replay — step through a finished duel</h2>
    <p class="lede">Open any duel from its seed and the two bots: the same seed always rebuilds
    the identical log (check the hash). Step order by order and read why each order was won or lost.</p>
    <div class="controls">
      <label>Bot A<select id="replay-a">${botOptions(r.a)}</select></label>
      <label>Bot B<select id="replay-b">${botOptions(r.b)}</select></label>
      <label>Seed<input type="number" id="replay-seed" value="${r.seed}"></label>
      <button class="action" id="replay-open">Open replay from seed</button>
    </div>
    ${r.notice ? `<div class="notice ok">${esc(r.notice)}</div>` : ''}
    ${duelBoard(log, r.step)}
    ${transport(r.step, 60, Boolean(r.timer))}`;
  document.getElementById('replay-open').addEventListener('click', () => {
    r.a = document.getElementById('replay-a').value;
    r.b = document.getElementById('replay-b').value;
    r.seed = Number(document.getElementById('replay-seed').value) || 0;
    r.log = runDuel(r.seed, botById(r.a), botById(r.b));
    r.step = 0; r.notice = ''; stopTimer(r); renderReplay();
  });
  bindTransport(r, renderReplay);
}

function renderLeaderboard() {
  if (!state.leagueCache) state.leagueCache = roundRobinLeaderboard(ALL_BOTS, 1000, 8);
  const { table, duelsPlayed, seedCount } = state.leagueCache;
  const maxPts = Math.max(...table.map((r) => r.points), 1);
  const rows = table.map((r, i) => `<tr>
    <td class="rank">${i + 1}</td>
    <td><b>${esc(botLabel(r.bot))}</b><div style="color:var(--muted);font-size:13.5px">${esc(r.bot.description)}</div></td>
    <td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td>
    <td><span class="pts">${r.points}</span><div class="ptsbar"><div style="width:${Math.round((r.points / maxPts) * 100)}%"></div></div></td>
    <td>${r.averageScore.toFixed(1)}</td></tr>`).join('');
  screenEl.innerHTML = `
    <h2 class="screen-title">Leaderboard — round-robin of all built-in bots</h2>
    <p class="lede">Every pair, both seat orders, ${seedCount} seeds per pairing (${duelsPlayed} duels,
    each 30 orders played twice with seats swapped). League points: 3 per win, 1 per draw.
    Recomputed live by the engine from fixed seeds — the table is identical on every load.</p>
    <table class="league"><thead><tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th>
    <th>League points</th><th>Avg score</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function opponentsFor(xId, yId) {
  const pool = REFERENCE_BOTS.filter((b) => b.id !== xId && b.id !== yId);
  const extras = ALL_BOTS.filter((b) => b.id !== xId && b.id !== yId && !pool.includes(b));
  return [...pool, ...extras].slice(0, 3);
}

function renderCompare() {
  const c = state.compare;
  const botX = botById(c.x);
  const botY = botById(c.y);
  const opponents = opponentsFor(c.x, c.y);
  const result = compareBotVersions(botX, botY, opponents, 4242, 16);
  const diffClass = result.diff > 0 ? 'pos' : result.diff < 0 ? 'neg' : '';
  const oppRows = result.perOpponent.map((r) => `<tr>
    <td><b>${esc(botLabel(r.opponent))}</b></td>
    <td>${r.scoreX} <span style="color:var(--muted)">(${r.winsX}/${r.duels} wins)</span></td>
    <td>${r.scoreY} <span style="color:var(--muted)">(${r.winsY}/${r.duels} wins)</span></td>
    <td class="${r.diff > 0 ? 'pos' : r.diff < 0 ? 'neg' : ''}"><b>${r.diff > 0 ? '+' : ''}${r.diff}</b></td></tr>`).join('');
  const changedRows = result.changedOrders.slice(0, 10).map((o) => `<tr>
    <td>${esc(o.opponent)}</td><td>${o.seed}</td><td>P${o.playing} · #${o.order}</td>
    <td>${o.size}u / ceil ${o.ceiling}</td>
    <td>${o.xBid === null ? 'pass' : o.xBid} → ${o.xOutcome}</td>
    <td>${o.yBid === null ? 'pass' : o.yBid} → ${o.yOutcome}</td>
    <td class="${o.swing > 0 ? 'pos' : 'neg'}"><b>${o.swing > 0 ? '+' : ''}${o.swing}</b></td></tr>`).join('');
  screenEl.innerHTML = `
    <h2 class="screen-title">Version comparison — same opponents, same seeds</h2>
    <p class="lede">Version X and version Y each face the same three opponents on the same
    16 seeds. Only the bot version changes, so every changed order below is caused by the tweak.</p>
    <div class="controls">
      <label>Version X<select id="cmp-x">${botOptions(c.x)}</select></label>
      <label>Version Y<select id="cmp-y">${botOptions(c.y)}</select></label>
      <button class="action" id="cmp-run">Run comparison</button>
    </div>
    <div class="summary-cards">
      <div class="summary-card"><div class="k">${esc(botLabel(botX))} total</div><div class="big">${result.totalX}</div>
        <div>${result.winsX} duel wins</div></div>
      <div class="summary-card"><div class="k">${esc(botLabel(botY))} total</div><div class="big">${result.totalY}</div>
        <div>${result.winsY} duel wins</div></div>
      <div class="summary-card"><div class="k">Difference (Y − X)</div>
        <div class="big ${diffClass}">${result.diff > 0 ? '+' : ''}${result.diff}</div>
        <div>${result.changedOrders.length} orders changed outcome</div></div>
    </div>
    <table class="diff"><thead><tr><th>Opponent</th><th>${esc(botLabel(botX))}</th>
    <th>${esc(botLabel(botY))}</th><th>Diff</th></tr></thead><tbody>${oppRows}</tbody></table>
    <h3 style="margin:18px 0 8px">Orders where the result changed (biggest swings first)</h3>
    <table class="diff"><thead><tr><th>Opponent</th><th>Seed</th><th>Order</th><th>Size / ceiling</th>
    <th>${esc(botLabel(botX))}</th><th>${esc(botLabel(botY))}</th><th>Swing</th></tr></thead>
    <tbody>${changedRows || '<tr><td colspan="7">No order changed outcome.</td></tr>'}</tbody></table>`;
  document.getElementById('cmp-run').addEventListener('click', () => {
    c.x = document.getElementById('cmp-x').value;
    c.y = document.getElementById('cmp-y').value;
    renderCompare();
  });
}

function downloadLog(log) {
  const blob = new Blob([exportDuelLogJson(log)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `botarena-duel-seed${log.seed}-${log.hash}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

const BOT_INTERFACE_SNIPPET = `// A bot is a plain object with a bid(state) function.
// state = { seed, playing, seat, orderIndex, ordersTotal, ordersLeft,
//           size, ceiling, cost, capacityLeft, score, random() }
// Return an integer bid above state.cost and at or below
// state.ceiling — or null to pass. Lowest valid bid wins;
// Seat 1 wins equal bids. state.random() is seeded, so even a
// random bot replays deterministically.

const myBot = {
  id: 'my-bot', name: 'MyBot', version: 'v1',
  description: 'Bids cost + 2 when the ceiling leaves room.',
  bid(state) {
    if (state.capacityLeft < state.size) return null;
    if (state.ceiling - state.cost < 2) return null;
    return state.cost + 2;
  },
};
// Add it to ALL_BOTS in src/bots.js and it appears in the arena,
// the leaderboard and version comparison.`;

function renderDeveloper() {
  const log = ensureArenaLog();
  screenEl.innerHTML = `
    <h2 class="screen-title">Developer page — write a bot, move duel logs</h2>
    <p class="lede">A bot receives only the visible state (order size, ceiling, its own
    remaining capacity, orders left) and returns a bid or pass. Duel logs export and
    import as JSON with a hash check, so a shared loss replays move by move.</p>
    <div class="dev-grid">
      <div>
        <h3 style="margin-top:0">Bot interface</h3>
        <pre class="code">${esc(BOT_INTERFACE_SNIPPET)}</pre>
        <p class="lede">Built-in bots: ${ALL_BOTS.map((b) => `<b>${esc(botLabel(b))}</b>`).join(' · ')}.
        Sprint bids low for volume, Marge bids for margin, Taktik adapts to capacity and
        orders left, Zufall-fix is seeded pseudo-random.</p>
      </div>
      <div>
        <h3 style="margin-top:0">Export / import a duel log (JSON)</h3>
        <p class="lede">Current arena duel: seed <b>${log.seed}</b>, hash <b>#${log.hash}</b>,
        ${esc(log.botA.name)} vs ${esc(log.botB.name)}.</p>
        <div class="controls">
          <button class="action" id="dev-export">Download log JSON</button>
          <button class="ghost" id="dev-fill">Show log in box</button>
        </div>
        <textarea class="logbox" id="dev-logbox" placeholder="Paste a botarena-duel-log/v1 JSON here, then import it into the replay."></textarea>
        <div class="controls" style="margin-top:10px">
          <button class="action" id="dev-import">Import into Replay</button>
          <label style="text-transform:none;letter-spacing:0">or choose a file
            <input type="file" id="dev-file" accept="application/json,.json"></label>
        </div>
        ${state.devNotice ? `<div class="notice ${state.devNotice.startsWith('Imported') ? 'ok' : 'err'}">${esc(state.devNotice)}</div>` : ''}
      </div>
    </div>`;
  document.getElementById('dev-export').addEventListener('click', () => downloadLog(log));
  document.getElementById('dev-fill').addEventListener('click', () => {
    document.getElementById('dev-logbox').value = exportDuelLogJson(log);
  });
  const doImport = (text) => {
    try {
      const imported = importDuelLogJson(text);
      state.replay.log = imported;
      state.replay.step = 0;
      state.replay.seed = imported.seed;
      state.replay.a = imported.botA.id;
      state.replay.b = imported.botB.id;
      state.replay.notice = `Imported log verified: seed ${imported.seed}, hash #${imported.hash}.`;
      state.devNotice = '';
      showScreen('replay');
    } catch (err) {
      state.devNotice = `Import refused: ${err.message}`;
      renderDeveloper();
    }
  };
  document.getElementById('dev-import').addEventListener('click', () => {
    doImport(document.getElementById('dev-logbox').value);
  });
  document.getElementById('dev-file').addEventListener('change', (event) => {
    const file = event.target.files[0];
    if (file) file.text().then(doImport);
  });
}

const RENDERERS = {
  arena: renderArena,
  replay: renderReplay,
  leaderboard: renderLeaderboard,
  compare: renderCompare,
  developer: renderDeveloper,
};

function showScreen(name) {
  stopTimer(state.arena);
  if (state.replay.timer) stopTimer(state.replay);
  state.screen = name;
  document.querySelectorAll('#tabs .tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.screen === name);
  });
  RENDERERS[name]();
}

document.querySelectorAll('#tabs .tab').forEach((tab) => {
  tab.addEventListener('click', () => showScreen(tab.dataset.screen));
});

// Arrow keys step through the duel on the arena and replay screens.
document.addEventListener('keydown', (event) => {
  if (event.target.matches('input, textarea, select')) return;
  const view = state.screen === 'arena' ? state.arena
    : state.screen === 'replay' ? state.replay : null;
  if (!view) return;
  if (event.key === 'ArrowRight') view.step = Math.min(59, view.step + 1);
  else if (event.key === 'ArrowLeft') view.step = Math.max(-1, view.step - 1);
  else return;
  stopTimer(view);
  RENDERERS[state.screen]();
});

// Screenshot / deep-link mode: ?shot=arena|replay|leaderboard|compare&seed=424242
const shot = params.get('shot');
if (params.get('seed')) {
  const seed = Number(params.get('seed')) || 0;
  state.arena.seed = seed;
  state.replay.seed = seed;
}
if (shot === 'arena') state.arena.step = 40;
if (shot === 'replay') state.replay.step = 17;
showScreen(RENDERERS[shot] ? shot : 'arena');
