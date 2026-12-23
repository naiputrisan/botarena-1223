// BotArena duel engine: sealed-bid delivery orders, exactly as the brief states.
//
// Rules implemented here (and shown in the app):
//   - A duel is exactly 30 delivery orders. Each order needs 1-5 capacity
//     units and pays at most 8-28 points (its price ceiling).
//   - Each bot starts each playing with 24 capacity units.
//   - On every order both bots see the order size, the price ceiling and
//     their own remaining capacity, then submit one hidden integer bid
//     or pass. Neither bot sees the other's bid before both are in.
//   - A bid is valid only if it is above the bot's cost (3 points per
//     capacity unit), not above the ceiling, and the bot still has
//     enough capacity for the order.
//   - The lowest valid bid wins. Equal valid bids go to the fixed seat
//     priority: Seat 1 (the first seat) wins ties, in both playings.
//   - The winner spends the capacity and earns its own bid minus cost.
//   - An order with no valid bid goes to nobody.
//   - The same order sequence is played twice with the seats swapped.
//     The higher total score wins the duel; equal totals are a draw.
//
// Determinism: orders come from a seeded PRNG, bots are deterministic
// functions of the visible state (the engine hands each bot a seeded
// random() so even a "random" bot replays identically), and the log
// carries a short hash of its canonical JSON. Same seed + same two
// bots => byte-identical log, every time.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const SEAT_PRIORITY = 0; // Seat 1 (index 0) wins equal bids, always.
export const LOG_FORMAT = 'botarena-duel-log/v1';

/** Small deterministic PRNG (mulberry32) seeded from any integer. */
export function seededRandom(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 30 orders for a seed: size 1-5 units, ceiling 8-28 points. */
export function ordersFromSeed(seed) {
  const rand = seededRandom(seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    orders.push({
      index: i,
      size: 1 + Math.floor(rand() * 5),
      ceiling: 8 + Math.floor(rand() * 21),
    });
  }
  return orders;
}

export function orderCost(order) {
  return order.size * COST_PER_UNIT;
}

/** Why a bid is invalid, or null when it is valid. Pass is not a bid. */
export function bidProblem(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return 'passed';
  if (!Number.isInteger(bid)) return 'not an integer bid';
  if (capacityLeft < order.size) return 'not enough capacity left';
  if (bid <= orderCost(order)) return `bid ${bid} is not above cost ${orderCost(order)}`;
  if (bid > order.ceiling) return `bid ${bid} is above ceiling ${order.ceiling}`;
  return null;
}

/**
 * The visible state a bot receives for one order. This is the whole bot
 * interface: bid(state) returns an integer bid, or null to pass.
 * state.random() is seeded per seed+bot+playing+order, so a bot that
 * uses it still replays deterministically.
 */
export function visibleStateFor({ seed, playing, seat, order, capacityLeft, score }) {
  const salt = (seed ^ Math.imul(playing + 1, 0x85ebca6b) ^ Math.imul(seat + 1, 0xc2b2ae35)
    ^ Math.imul(order.index + 1, 0x27d4eb2f)) >>> 0;
  return {
    seed,
    playing,
    seat,
    orderIndex: order.index,
    ordersTotal: ORDERS_PER_DUEL,
    ordersLeft: ORDERS_PER_DUEL - order.index,
    size: order.size,
    ceiling: order.ceiling,
    cost: orderCost(order),
    capacityLeft,
    score,
    random: seededRandom(salt),
  };
}

/** Play one pass over the order sequence with bots seated [seat0, seat1]. */
export function playSequence(seed, playing, seatedBots, orders) {
  const capacity = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const rounds = [];
  for (const order of orders) {
    const bids = seatedBots.map((bot, seat) => {
      const state = visibleStateFor({
        seed, playing, seat, order,
        capacityLeft: capacity[seat], score: score[seat],
      });
      const bid = bot.bid(state);
      return bid === undefined ? null : bid;
    });
    const problems = bids.map((bid, seat) => bidProblem(bid, order, capacity[seat]));
    const valid = problems.map((p) => p === null);
    let winnerSeat = null;
    let reason;
    if (valid[0] && valid[1]) {
      if (bids[0] === bids[1]) {
        winnerSeat = SEAT_PRIORITY;
        reason = `Equal bids at ${bids[0]} — fixed seat priority gives the order to Seat ${SEAT_PRIORITY + 1}.`;
      } else {
        winnerSeat = bids[0] < bids[1] ? 0 : 1;
        reason = `Seat ${winnerSeat + 1} bid lower (${bids[winnerSeat]} vs ${bids[1 - winnerSeat]}), so it wins the order.`;
      }
    } else if (valid[0] || valid[1]) {
      winnerSeat = valid[0] ? 0 : 1;
      const loser = 1 - winnerSeat;
      reason = `Only Seat ${winnerSeat + 1} made a valid bid; Seat ${loser + 1} ${problems[loser]}.`;
    } else {
      reason = `No valid bid (Seat 1 ${problems[0]}; Seat 2 ${problems[1]}), so the order goes to nobody.`;
    }
    let profit = 0;
    if (winnerSeat !== null) {
      profit = bids[winnerSeat] - orderCost(order);
      capacity[winnerSeat] -= order.size;
      score[winnerSeat] += profit;
    }
    rounds.push({
      index: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: orderCost(order),
      bids,
      valid,
      problems,
      winnerSeat,
      winnerBotId: winnerSeat === null ? null : seatedBots[winnerSeat].id,
      profit,
      reason,
      capacityAfter: [...capacity],
      scoreAfter: [...score],
    });
  }
  return {
    playing,
    seats: seatedBots.map((b) => b.id),
    seatNames: seatedBots.map((b) => b.name),
    startCapacity: START_CAPACITY,
    rounds,
    totals: [...score],
    capacityLeft: [...capacity],
  };
}

/**
 * Run a full duel: the seed's 30 orders played twice, seats swapped.
 * botA sits in Seat 1 for playing 1 and Seat 2 for playing 2.
 * Returns the complete, hash-stamped duel log.
 */
export function runDuel(seed, botA, originalBotB) {
  // A bot may duel itself (mirror match): give the second copy its own
  // id so scores and winners stay unambiguous in the log.
  const botB = originalBotB.id === botA.id
    ? { ...originalBotB, id: `${originalBotB.id}#mirror`, name: `${originalBotB.name} (mirror)` }
    : originalBotB;
  const orders = ordersFromSeed(seed);
  const first = playSequence(seed, 0, [botA, botB], orders);
  const second = playSequence(seed, 1, [botB, botA], orders);
  const totalA = first.totals[0] + second.totals[1];
  const totalB = first.totals[1] + second.totals[0];
  const log = {
    format: LOG_FORMAT,
    seed,
    botA: { id: botA.id, name: botA.name, version: botA.version },
    botB: { id: botB.id, name: botB.name, version: botB.version },
    rules: {
      orders: ORDERS_PER_DUEL,
      startCapacity: START_CAPACITY,
      costPerUnit: COST_PER_UNIT,
      seatPriority: 'Seat 1 wins equal bids',
      playings: 'same 30 orders twice, seats swapped',
    },
    orders,
    playings: [first, second],
    totalScore: { [botA.id]: totalA, [botB.id]: totalB },
    winnerBotId: totalA === totalB ? null : (totalA > totalB ? botA.id : botB.id),
    result: totalA === totalB ? 'draw' : `${totalA > totalB ? botA.name : botB.name} wins ${Math.max(totalA, totalB)}–${Math.min(totalA, totalB)}`,
  };
  log.hash = hashDuelLog(log);
  return log;
}

/** Canonical JSON: stable key order, hash field excluded. */
export function canonicalLogJson(log) {
  const { hash, ...rest } = log;
  return JSON.stringify(rest);
}

/** Short readable hash of the duel log (cyrb53, hex). */
export function hashDuelLog(log) {
  const text = canonicalLogJson(log);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const combined = (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  return combined.slice(0, 12);
}

/** Export a duel log as pretty JSON text (developer page download/copy). */
export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

/**
 * Import a duel log from JSON text. Validates the format and re-checks
 * the hash, so a tampered or truncated log is refused, not replayed.
 */
export function importDuelLogJson(text) {
  let log;
  try {
    log = JSON.parse(text);
  } catch {
    throw new Error('That is not valid JSON.');
  }
  if (!log || log.format !== LOG_FORMAT) {
    throw new Error(`Expected a ${LOG_FORMAT} log.`);
  }
  if (!Array.isArray(log.playings) || log.playings.length !== 2
      || log.playings.some((p) => !Array.isArray(p.rounds) || p.rounds.length !== ORDERS_PER_DUEL)) {
    throw new Error('Log must hold two playings of 30 orders.');
  }
  const recomputed = hashDuelLog(log);
  if (log.hash !== recomputed) {
    throw new Error(`Hash mismatch: log says ${log.hash}, contents hash to ${recomputed}.`);
  }
  return log;
}

/** Flatten a log into 60 steps (playing 1 orders 1-30, then playing 2). */
export function duelSteps(log) {
  const steps = [];
  for (const playing of log.playings) {
    for (const round of playing.rounds) steps.push({ playing, round });
  }
  return steps;
}
