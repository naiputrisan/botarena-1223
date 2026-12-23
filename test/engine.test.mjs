// Engine tests: run with `node --test` from the repository root.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runDuel, ordersFromSeed, exportDuelLogJson, importDuelLogJson, bidProblem,
} from '../game/src/engine.js';
import { ALL_BOTS, REFERENCE_BOTS, botById } from '../game/src/bots.js';
import { roundRobinLeaderboard, compareBotVersions } from '../game/src/league.js';

test('orders: 30 per duel, size 1-5, ceiling 8-28', () => {
  for (const seed of [1, 42, 424242, 20261223]) {
    const orders = ordersFromSeed(seed);
    assert.equal(orders.length, 30);
    for (const o of orders) {
      assert.ok(o.size >= 1 && o.size <= 5);
      assert.ok(o.ceiling >= 8 && o.ceiling <= 28);
    }
  }
});

test('determinism: same seed + bots => identical log and hash', () => {
  const a = runDuel(424242, botById('taktik-v1'), botById('zufall-fix'));
  const b = runDuel(424242, botById('taktik-v1'), botById('zufall-fix'));
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(a.hash, b.hash);
  const c = runDuel(424243, botById('taktik-v1'), botById('zufall-fix'));
  assert.notEqual(c.hash, a.hash);
});

test('rules: capacity, profit and totals always add up', () => {
  for (const botA of ALL_BOTS) {
    for (const botB of ALL_BOTS) {
      const log = runDuel(777, botA, botB);
      assert.equal(log.playings.length, 2);
      const idB = botB.id === botA.id ? `${botB.id}#mirror` : botB.id;
      assert.deepEqual(log.playings[0].seats, [botA.id, idB]);
      assert.deepEqual(log.playings[1].seats, [idB, botA.id]);
      for (const playing of log.playings) {
        assert.equal(playing.rounds.length, 30);
        for (const round of playing.rounds) {
          assert.ok(round.capacityAfter.every((c) => c >= 0 && c <= 24));
          if (round.winnerSeat !== null) {
            assert.equal(round.profit, round.bids[round.winnerSeat] - round.cost);
            assert.ok(round.profit > 0);
          } else {
            assert.equal(round.profit, 0);
            assert.ok(round.valid.every((v) => !v));
          }
        }
      }
      const sum = log.totalScore[botA.id] + log.totalScore[idB];
      const profitSum = log.playings.flatMap((p) => p.rounds)
        .reduce((acc, r) => acc + r.profit, 0);
      assert.equal(sum, profitSum);
    }
  }
});

test('bid validity: above cost, at or below ceiling, capacity required', () => {
  const order = { index: 0, size: 2, ceiling: 20 }; // cost 6
  assert.equal(bidProblem(7, order, 24), null);
  assert.match(bidProblem(6, order, 24), /not above cost/);
  assert.match(bidProblem(21, order, 24), /above ceiling/);
  assert.match(bidProblem(10, order, 1), /capacity/);
  assert.equal(bidProblem(null, order, 24), 'passed');
});

test('export/import round-trips and tampering is refused', () => {
  const log = runDuel(99, REFERENCE_BOTS[0], REFERENCE_BOTS[2]);
  const restored = importDuelLogJson(exportDuelLogJson(log));
  assert.equal(restored.hash, log.hash);
  const tampered = exportDuelLogJson(log).replace('"seed": 99', '"seed": 100');
  assert.throws(() => importDuelLogJson(tampered), /Hash mismatch/);
});

test('leaderboard and version comparison are engine-driven', () => {
  const { table, duelsPlayed } = roundRobinLeaderboard(ALL_BOTS, 1000, 4);
  assert.equal(table.length, ALL_BOTS.length);
  assert.ok(duelsPlayed > 0);
  for (const row of table) {
    assert.equal(row.wins + row.draws + row.losses, row.played);
    assert.equal(row.points, row.wins * 3 + row.draws);
  }
  const cmp = compareBotVersions(botById('sprint-v1'), botById('sprint-v2'),
    [botById('marge-v1'), botById('taktik-v1'), botById('zufall-fix')], 4242, 8);
  assert.equal(cmp.perOpponent.length, 3);
  assert.equal(cmp.diff, cmp.totalY - cmp.totalX);
});
