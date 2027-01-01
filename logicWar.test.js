import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RULES, newGame, getMoves, checkMove, playMove, isOpen, connectedNodes, replay,
} from './logicWar.js';

// 'capture B, pass' -> plays those moves one after another
const play = (text, from = newGame()) =>
  text.split(',').reduce((state, part) => {
    const [type, node] = part.trim().split(' ');
    return playMove(state, { type, node });
  }, from);

test('start of the game', () => {
  const game = newGame();
  assert.equal(game.energy.p1, 5);
  assert.deepEqual(getMoves(game), [
    { type: 'pass' },
    { type: 'fortify', node: 'HQ1' },
    { type: 'capture', node: 'B' },
    { type: 'capture', node: 'C' },
  ]);
});

test('energy goes down by the cost, up by 2, and stops at 8', () => {
  let game = play('capture B');
  assert.equal(game.energy.p1, 3);
  game = play('pass', game);
  assert.equal(game.energy.p1, 5);
  game = play('pass, pass, pass, pass, pass, pass', game);
  assert.equal(game.energy.p1, 8);
});

test('XOR opens with one input and closes with two', () => {
  let game = newGame();
  assert.equal(isOpen(game, 'X', 'p1'), false);
  game = play('capture B, pass', game);
  assert.equal(isOpen(game, 'X', 'p1'), true);
  assert.equal(isOpen(game, 'X', 'p2'), false);
  game = play('capture C, pass', game);
  assert.equal(isOpen(game, 'X', 'p1'), false);
  assert.equal(checkMove(game, { type: 'capture', node: 'X' }), 'XOR gate is closed for you');
});

test('closing your own gate cuts off what is behind it', () => {
  let game = play('capture B, pass, capture X, pass, capture D, pass');
  assert.deepEqual(connectedNodes(game, 'p1'), ['HQ1', 'B', 'X', 'D']);
  game = play('capture C, pass', game);
  assert.deepEqual(connectedNodes(game, 'p1'), ['HQ1', 'B', 'C']);
  assert.equal(game.owner.D, 'p1');
  assert.equal(checkMove(game, { type: 'contest', node: 'HQ2' }), 'Not connected to your network');
});

test('a firewall takes one hit, the next one takes the node', () => {
  let game = play('capture B, capture D, capture X, fortify D, pass, pass');
  game = play('contest D', game);
  assert.equal(game.owner.D, 'p2');
  assert.equal(game.firewall.D, false);
  game = play('pass, contest D', game);
  assert.equal(game.owner.D, 'p1');
});

test('HQ falls after two hits', () => {
  let game = play('capture B, pass, capture X, pass, capture D, pass, contest HQ2');
  assert.equal(game.integrity.p2, 50);
  assert.equal(game.winner, null);
  game = play('pass, pass, pass, contest HQ2', game);
  assert.equal(game.winner, 'p1');
  assert.equal(game.reason, 'hq');
  assert.deepEqual(getMoves(game), []);
  assert.throws(() => play('pass', game), /over/);
});

test('turn 24 compares territory, and a level game is a draw', () => {
  const passes = (n) => Array(n).fill('pass').join(', ');
  const level = play(passes(24));
  assert.equal(level.winner, 'draw');
  const ahead = play(`capture B, ${passes(23)}`);
  assert.equal(ahead.winner, 'p1');
  assert.equal(ahead.reason, 'territory');
});

test('same territory but a damaged HQ loses', () => {
  let game = play('capture B, pass, capture X, pass, capture D, pass, contest HQ2, pass');
  // p1 closes its own gate (3 connected), p2 takes E and D back (3 connected)
  game = play('capture C, capture E, pass, contest D', game);
  while (!game.winner) game = play('pass', game);
  assert.equal(game.winner, 'p1');
  assert.equal(game.reason, 'integrity');
});

test('bad moves are refused and change nothing', () => {
  const game = newGame();
  const before = structuredClone(game);
  const bad = [
    undefined, {}, { type: 'hack' }, { type: 'toString' }, { type: 'capture' },
    { type: 'capture', node: 'Z' }, { type: 'capture', node: 'constructor' },
    { type: 'capture', node: 'D' }, { type: 'contest', node: 'B' }, { type: 'fortify', node: 'B' },
  ];
  for (const move of bad) assert.throws(() => playMove(game, move));
  playMove(game, { type: 'capture', node: 'B' });
  assert.deepEqual(game, before);
});

test('random games always finish and replay to the same result', () => {
  for (let i = 0; i < 2000; i++) {
    let game = newGame();
    while (!game.winner) {
      const moves = getMoves(game);
      game = playMove(game, moves[Math.floor(Math.random() * moves.length)]);
      for (const p of ['p1', 'p2']) {
        assert.ok(game.energy[p] >= 0 && game.energy[p] <= RULES.maxEnergy);
      }
    }
    assert.ok(game.turn <= RULES.maxTurns);
    assert.deepEqual(replay(game.history), game);
  }
});

test('releasing a node reopens a gate both players had locked', () => {
  let game = play('capture B, capture D, capture C, capture E');
  assert.equal(isOpen(game, 'X', 'p1'), false);
  assert.equal(isOpen(game, 'X', 'p2'), false);
  game = play('release C, pass', game);
  assert.equal(game.owner.C, null);
  assert.equal(checkMove(game, { type: 'capture', node: 'X' }), null);
  assert.throws(() => play('release HQ1', game));
});
