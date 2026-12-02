import { Game } from './game.js';
import { guardView } from './viewguard.js';
import { showVersion } from './version.js';

function showFatal(msg) {
  const el = document.createElement('div');
  el.className = 'fatal';
  el.textContent = msg;
  document.body.appendChild(el);
}

const canvas = document.getElementById('game');
// Keep the 3D view showing even if a browser extension tries to hide canvases.
guardView(canvas);
// Which version this is, and whether a newer one is out.
showVersion(document.getElementById('version-chip'));
// The browser says why it couldn't turn on 3D graphics, if it knows.
let glReason = '';
canvas.addEventListener('webglcontextcreationerror', (e) => {
  if (e.statusMessage) glReason = e.statusMessage.trim();
});

try {
  const game = new Game(canvas);
  // Exposed for debugging from the browser console.
  window.__game = game;
} catch (err) {
  console.error(err);
  if (/webgl/i.test(err.message)) {
    showFatal(
      "LMAObeans needs 3D graphics (WebGL 2), and this browser couldn't turn them on" +
        (glReason ? ` (${glReason})` : '') +
        '. In Chrome or Edge, open Settings → System, switch on "Use graphics acceleration when available", and restart the browser. ' +
        'On a school or work device, whoever manages it may have switched 3D graphics off.'
    );
  } else showFatal('LMAObeans could not start. (' + err.message + ')');
}
