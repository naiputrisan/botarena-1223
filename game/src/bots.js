// Built-in BotArena bots. Every bot is deterministic: bid(state) is a
// pure function of the visible state the engine hands it (order size,
// ceiling, own capacity, orders left, and a seeded state.random()).
//
// The bot interface (also on the developer page):
//
//   const myBot = {
//     id: 'my-bot', name: 'MyBot', version: 'v1',
//     description: 'What it does.',
//     bid(state) {
//       // state: { seed, playing, seat, orderIndex, ordersTotal,
//       //          ordersLeft, size, ceiling, cost, capacityLeft,
//       //          score, random() }
//       // Return an integer bid above state.cost and at or below
//       // state.ceiling, or null to pass.
//       return state.cost + 1;
//     },
//   };
//
// To add a bot: define it like the ones below and add it to ALL_BOTS.
// It then appears in the arena, the leaderboard and version comparison.

function clampBid(wanted, state) {
  if (state.capacityLeft < state.size) return null;
  const bid = Math.round(wanted);
  if (bid <= state.cost) return null; // never bid at or below cost
  return Math.min(bid, state.ceiling);
}

/** Sprint: bids just above cost to win volume and burn capacity early. */
export const sprintV1 = {
  id: 'sprint-v1', name: 'Sprint', version: 'v1',
  description: 'Bids cost + 1 on everything it can carry. Wins volume, thin margin.',
  bid(state) {
    return clampBid(state.cost + 1, state);
  },
};

/** Sprint v2: same hunger, but skips orders whose ceiling is too tight. */
export const sprintV2 = {
  id: 'sprint-v2', name: 'Sprint', version: 'v2',
  description: 'Cost + 2, and passes when the ceiling leaves under 3 points of headroom.',
  bid(state) {
    if (state.ceiling - state.cost < 3) return null;
    return clampBid(state.cost + 2, state);
  },
};

/** Marge: bids for margin — halfway between cost and ceiling. */
export const margeV1 = {
  id: 'marge-v1', name: 'Marge', version: 'v1',
  description: 'Bids halfway from cost to ceiling. Fewer wins, fatter profit each.',
  bid(state) {
    return clampBid(state.cost + (state.ceiling - state.cost) / 2, state);
  },
};

/** Marge v2: margin-hungry, but discounts late when capacity would strand. */
export const margeV2 = {
  id: 'marge-v2', name: 'Marge', version: 'v2',
  description: 'Two-thirds toward the ceiling early, easing off when orders run out.',
  bid(state) {
    const urgency = state.ordersLeft <= 6 ? 0.35 : 0.66;
    return clampBid(state.cost + (state.ceiling - state.cost) * urgency, state);
  },
};

/**
 * Taktik: adapts to remaining capacity and orders left. Capacity is the
 * scarce resource (24 units for 30 orders averaging 3 units), so it
 * prices each unit by how much capacity it can afford to spend per
 * remaining order, and only chases orders that pay well per unit.
 */
export const taktikV1 = {
  id: 'taktik-v1', name: 'Taktik', version: 'v1',
  description: 'Prices capacity against orders left; selective on profit per unit.',
  bid(state) {
    if (state.capacityLeft < state.size) return null;
    const affordablePerOrder = state.capacityLeft / state.ordersLeft;
    const headroom = state.ceiling - state.cost;
    if (headroom <= 0) return null;
    // Rich ceiling per unit or plenty of capacity: bid keenly.
    // Tight capacity: demand more margin before spending units.
    const perUnit = headroom / state.size;
    let share;
    if (affordablePerOrder >= 1.6) share = 0.25;
    else if (perUnit >= 3) share = 0.3;
    else if (perUnit >= 1.5) share = 0.55;
    else share = 0.85;
    if (state.ordersLeft <= 4 && state.capacityLeft >= state.size) share = Math.min(share, 0.3);
    return clampBid(state.cost + Math.max(1, Math.floor(headroom * share)), state);
  },
};

/** Taktik v2: keener early, guards the last capacity for rich orders. */
export const taktikV2 = {
  id: 'taktik-v2', name: 'Taktik', version: 'v2',
  description: 'Like Taktik v1 but keener, reserving final units for high ceilings.',
  bid(state) {
    if (state.capacityLeft < state.size) return null;
    const headroom = state.ceiling - state.cost;
    if (headroom <= 0) return null;
    const perUnit = headroom / state.size;
    if (state.capacityLeft <= 5 && perUnit < 2.5 && state.ordersLeft > 3) return null;
    const share = perUnit >= 2.5 ? 0.22 : perUnit >= 1.2 ? 0.45 : 0.75;
    return clampBid(state.cost + Math.max(1, Math.floor(headroom * share)), state);
  },
};

/**
 * Zufall-fix: seeded pseudo-random. Uses only state.random(), which the
 * engine seeds from the duel seed, so its "random" bids replay exactly.
 */
export const zufallFix = {
  id: 'zufall-fix', name: 'Zufall-fix', version: 'v1',
  description: 'Seeded pseudo-random bid between cost + 1 and the ceiling. Replays exactly.',
  bid(state) {
    if (state.capacityLeft < state.size) return null;
    const headroom = state.ceiling - state.cost;
    if (headroom <= 0) return null;
    if (state.random() < 0.12) return null; // sometimes sits an order out
    return state.cost + 1 + Math.floor(state.random() * headroom);
  },
};

/** The four reference bots named in the brief. */
export const REFERENCE_BOTS = [sprintV1, margeV1, taktikV1, zufallFix];

/** Every bot the app ships, versions included (arena + leaderboard). */
export const ALL_BOTS = [sprintV1, sprintV2, margeV1, margeV2, taktikV1, taktikV2, zufallFix];

export function botById(id) {
  return ALL_BOTS.find((b) => b.id === id) || REFERENCE_BOTS[0];
}

export function botLabel(bot) {
  return `${bot.name} ${bot.version}`;
}

/** Ids of every shipped bot, for deep links and tests. */
export const BOT_IDS = ALL_BOTS.map((b) => b.id);
