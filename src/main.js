import { Game } from './game.js';

function showFatal(msg) {
  const el = document.createElement('div');
  el.className = 'fatal';
  el.textContent = msg;
  document.body.appendChild(el);
}

try {
  const game = new Game(document.getElementById('game'));
  // Exposed for debugging from the browser console.
  window.__game = game;
} catch (err) {
  console.error(err);
  showFatal('Wobble Rumble could not start. Your browser needs WebGL enabled. (' + err.message + ')');
}
