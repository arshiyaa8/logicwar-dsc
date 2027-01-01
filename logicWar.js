// Logic War: rules only. Nothing in here draws anything.

export const RULES = {
  startEnergy: 5,
  energyPerTurn: 2,
  maxEnergy: 8,
  // release isn't in the plan. Without it, two players who both take both of
  // their gate inputs are locked out of X for good. Delete it here to turn it off.
  cost: { capture: 2, contest: 3, fortify: 2, release: 0, pass: 0 },
  hqDamage: 50, // two hits and the HQ is gone
  maxTurns: 24, // total, so 12 each
};

export const BOARD = {
  HQ1: { links: ['B', 'C'], hq: 'p1' },
  B: { links: ['HQ1', 'X'] },
  C: { links: ['HQ1', 'X'] },
  X: {
    links: ['B', 'C', 'D', 'E'],
    gate: 'XOR',
    inputs: { p1: ['B', 'C'], p2: ['D', 'E'] },
  },
  D: { links: ['HQ2', 'X'] },
  E: { links: ['HQ2', 'X'] },
  HQ2: { links: ['D', 'E'], hq: 'p2' },
};

const GATES = {
  XOR: (a, b) => a !== b,
  AND: (a, b) => a && b,
  OR: (a, b) => a || b,
};

const NODES = Object.keys(BOARD);

const otherPlayer = (player) => (player === 'p1' ? 'p2' : 'p1');
const hqOf = (player) => NODES.find((id) => BOARD[id].hq === player);

export function newGame() {
  const owner = {};
  const firewall = {};
  for (const id of NODES) {
    owner[id] = BOARD[id].hq ?? null;
    firewall[id] = false;
  }

  return {
    turn: 1,
    player: 'p1',
    owner,
    firewall,
    energy: { p1: RULES.startEnergy, p2: RULES.startEnergy },
    integrity: { p1: 100, p2: 100 },
    winner: null, // 'p1', 'p2' or 'draw'
    reason: null, // 'hq', 'territory', 'integrity' or 'tie'
    history: [],
  };
}

// normal nodes are always open
export function isOpen(state, id, player) {
  const { gate, inputs } = BOARD[id];
  if (!gate) return true;
  const [a, b] = inputs[player].map((input) => state.owner[input] === player);
  return GATES[gate](a, b);
}

// Walks out from the player's HQ through nodes they own. A closed gate blocks
// the path, so anything behind it is cut off until the gate opens again.
export function connectedNodes(state, player) {
  const seen = new Set([hqOf(player)]);
  const queue = [...seen];

  while (queue.length) {
    for (const next of BOARD[queue.shift()].links) {
      if (seen.has(next)) continue;
      if (state.owner[next] !== player || !isOpen(state, next, player)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return [...seen];
}

// Returns null if the move is fine, otherwise the reason it isn't.
export function checkMove(state, move) {
  const { type, node } = move ?? {};
  const { player } = state;

  if (state.winner) return 'The game is over';
  if (!Object.hasOwn(RULES.cost, type)) return 'Unknown move';
  if (type === 'pass') return null;
  if (!Object.hasOwn(BOARD, node)) return 'No such node';
  if (state.energy[player] < RULES.cost[type]) return 'Not enough energy';

  const owner = state.owner[node];

  if (type === 'fortify') {
    if (owner !== player) return 'You can only fortify your own nodes';
    if (state.firewall[node]) return 'Already has a firewall';
    return null;
  }

  if (type === 'release') {
    if (owner !== player) return 'You can only release your own nodes';
    if (BOARD[node].hq) return "You can't give up your HQ";
    return null;
  }

  if (owner === player) return 'You already own this node';
  if (type === 'capture' && owner) return 'Enemy node, contest it instead';
  if (type === 'contest' && !owner) return 'Empty node, capture it instead';

  const inReach = connectedNodes(state, player).some((id) => BOARD[id].links.includes(node));
  if (!inReach) return 'Not connected to your network';
  if (!isOpen(state, node, player)) return `${BOARD[node].gate} gate is closed for you`;
  return null;
}

export function getMoves(state) {
  if (state.winner) return [];
  const moves = [{ type: 'pass' }];
  for (const node of NODES) {
    for (const type of ['capture', 'contest', 'fortify', 'release']) {
      if (!checkMove(state, { type, node })) moves.push({ type, node });
    }
  }
  return moves;
}

// Doesn't touch the state you pass in, it gives back a new one. That way the
// bot can try moves out without messing up the real game.
export function playMove(state, move) {
  const problem = checkMove(state, move);
  if (problem) throw new Error(problem);

  const { type, node } = move;
  const { player } = state;
  const enemy = otherPlayer(player);

  const next = structuredClone(state);
  next.energy[player] -= RULES.cost[type];
  next.history.push(type === 'pass' ? { type } : { type, node });

  if (type === 'capture') next.owner[node] = player;
  if (type === 'fortify') next.firewall[node] = true;
  if (type === 'release') {
    next.owner[node] = null;
    next.firewall[node] = false;
  }
  if (type === 'contest') {
    if (next.firewall[node]) next.firewall[node] = false;
    else if (BOARD[node].hq) next.integrity[enemy] -= RULES.hqDamage;
    else next.owner[node] = player;
  }

  if (next.integrity[enemy] <= 0) {
    next.integrity[enemy] = 0;
    next.owner[node] = player;
    next.winner = player;
    next.reason = 'hq';
    return next;
  }

  if (state.turn === RULES.maxTurns) {
    const result = compareSides(next);
    next.winner = result.winner;
    next.reason = result.reason;
    return next;
  }

  next.turn += 1;
  next.player = enemy;
  // both players get their first turn on starting energy only
  if (next.turn > 2) {
    next.energy[enemy] = Math.min(RULES.maxEnergy, next.energy[enemy] + RULES.energyPerTurn);
  }
  return next;
}

// Who is ahead if the game stopped right now
export function compareSides(state) {
  const land = connectedNodes(state, 'p1').length - connectedNodes(state, 'p2').length;
  if (land) return { winner: land > 0 ? 'p1' : 'p2', reason: 'territory' };

  const health = state.integrity.p1 - state.integrity.p2;
  if (health) return { winner: health > 0 ? 'p1' : 'p2', reason: 'integrity' };

  return { winner: 'draw', reason: 'tie' };
}

// Server side check: send state.history, replay it here, and trust this result
// instead of whatever score the browser claims. Throws on an illegal move.
export function replay(history) {
  return history.reduce(playMove, newGame());
}
