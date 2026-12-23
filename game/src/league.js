// Leaderboard and version comparison, both driven by the real engine.
// Nothing here is hard-coded: every number comes from runDuel() on
// seeded order sequences, so the tables replay identically.

import { runDuel } from './engine.js';

/**
 * Round-robin leaderboard: every pair of bots, both seat orders, over a
 * fixed set of seeds. (Each duel already plays its 30 orders twice with
 * seats swapped; running both seat orders as well removes any first-
 * seat advantage from the table.) League points: 3 per win, 1 per draw.
 */
export function roundRobinLeaderboard(bots, baseSeed = 1000, seedCount = 8) {
  const rows = new Map(bots.map((b) => [b.id, {
    bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreTotal: 0,
  }]));
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (let s = 0; s < seedCount; s++) {
        const seed = baseSeed + s * 37 + i * 101 + j * 1009;
        for (const [a, b] of [[bots[i], bots[j]], [bots[j], bots[i]]]) {
          const log = runDuel(seed, a, b);
          duels.push(log);
          const ra = rows.get(a.id);
          const rb = rows.get(b.id);
          ra.played++; rb.played++;
          ra.scoreTotal += log.totalScore[a.id];
          rb.scoreTotal += log.totalScore[b.id];
          if (log.winnerBotId === null) {
            ra.draws++; rb.draws++; ra.points += 1; rb.points += 1;
          } else if (log.winnerBotId === a.id) {
            ra.wins++; rb.losses++; ra.points += 3;
          } else {
            rb.wins++; ra.losses++; rb.points += 3;
          }
        }
      }
    }
  }
  const table = [...rows.values()].map((r) => ({
    ...r,
    averageScore: r.played ? r.scoreTotal / r.played : 0,
  })).sort((x, y) => y.points - x.points || y.averageScore - x.averageScore
    || x.bot.name.localeCompare(y.bot.name) || x.bot.version.localeCompare(y.bot.version));
  return { table, duelsPlayed: duels.length, baseSeed, seedCount };
}

/**
 * Version comparison: bot version X and version Y each face the same
 * three opponents on the same seeds. Reports the score difference per
 * opponent and lists the individual orders whose outcome changed
 * (winner or profit) between the X run and the Y run — the orders a
 * developer actually wants to replay after tweaking a bot.
 */
export function compareBotVersions(botX, botY, opponents, baseSeed = 4242, seedCount = 16) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  let winsX = 0;
  let winsY = 0;
  for (const opponent of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    let oppWinsX = 0;
    let oppWinsY = 0;
    for (let s = 0; s < seedCount; s++) {
      const seed = baseSeed + s * 131;
      const logX = runDuel(seed, botX, opponent);
      const logY = runDuel(seed, botY, opponent);
      scoreX += logX.totalScore[botX.id];
      scoreY += logY.totalScore[botY.id];
      if (logX.winnerBotId === botX.id) oppWinsX++;
      if (logY.winnerBotId === botY.id) oppWinsY++;
      // Diff order by order: same seed, same opponent, same seat layout,
      // so any changed outcome is caused by the version change alone.
      for (let p = 0; p < 2; p++) {
        for (let o = 0; o < 30; o++) {
          const rx = logX.playings[p].rounds[o];
          const ry = logY.playings[p].rounds[o];
          const xWon = rx.winnerBotId === botX.id;
          const yWon = ry.winnerBotId === botY.id;
          const xProfit = xWon ? rx.profit : 0;
          const yProfit = yWon ? ry.profit : 0;
          if (xWon !== yWon || xProfit !== yProfit) {
            changedOrders.push({
              opponent: opponent.name + ' ' + opponent.version,
              seed,
              playing: p + 1,
              order: o + 1,
              size: rx.size,
              ceiling: rx.ceiling,
              xBid: rx.bids[p === 0 ? 0 : 1],
              yBid: ry.bids[p === 0 ? 0 : 1],
              xOutcome: xWon ? `won +${xProfit}` : 'lost',
              yOutcome: yWon ? `won +${yProfit}` : 'lost',
              swing: yProfit - xProfit,
            });
          }
        }
      }
    }
    perOpponent.push({
      opponent,
      scoreX, scoreY,
      diff: scoreY - scoreX,
      winsX: oppWinsX, winsY: oppWinsY, duels: seedCount,
    });
    totalX += scoreX;
    totalY += scoreY;
    winsX += oppWinsX;
    winsY += oppWinsY;
  }
  changedOrders.sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing));
  return {
    botX, botY, opponents, baseSeed, seedCount,
    perOpponent, changedOrders,
    totalX, totalY, diff: totalY - totalX, winsX, winsY,
  };
}
