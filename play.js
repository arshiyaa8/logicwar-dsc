// Two people, one keyboard. Just for trying the rules: node play.js
import readline from 'node:readline';
import { newGame, getMoves, playMove, isOpen } from './logicWar.js';

let game = newGame();

function show(id) {
  const mark = { p1: '1', p2: '2' }[game.owner[id]] ?? '.';
  return `${id}:${mark}${game.firewall[id] ? '#' : ' '}`;
}

function draw() {
  const { turn, player, energy, integrity } = game;
  const gate = isOpen(game, 'X', player) ? 'open' : 'closed';
  console.log(`
        ${show('B')}         ${show('D')}
${show('HQ1')}       ${show('X')}       ${show('HQ2')}
        ${show('C')}         ${show('E')}

turn ${turn}   ${player} to move   energy ${energy[player]}   XOR ${gate}
server  p1 ${integrity.p1}%   p2 ${integrity.p2}%`);
  console.log('moves: ' + getMoves(game).map((m) => [m.type, m.node].join(' ').trim()).join(', '));
}

console.log('1 and 2 = owner, . = empty, # = firewall. Type a move like: capture B');
draw();

const input = readline.createInterface({ input: process.stdin, output: process.stdout });
input.prompt();

for await (const line of input) {
  const [type = '', node = ''] = line.trim().split(/\s+/);
  if (type.toLowerCase() === 'quit') break;

  try {
    game = playMove(game, { type: type.toLowerCase(), node: node.toUpperCase() });
    draw();
  } catch (err) {
    console.log(err.message);
  }

  if (game.winner) {
    console.log(game.winner === 'draw' ? '\nDraw' : `\n${game.winner} wins (${game.reason})`);
    break;
  }
  input.prompt();
}
input.close();
