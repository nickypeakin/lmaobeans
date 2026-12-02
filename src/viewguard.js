/**
 * Some browser extensions hide canvases on every site they run on. This page's only
 * canvas is the game's 3D view, so keep it showing:
 *
 *  1. Pin it visible with inline !important styles, which beat ordinary page and
 *     extension style sheets, and undo any class, hidden attribute or inline style
 *     something else puts on it.
 *  2. If it's still hidden, or something keeps hiding it again and again, move it into
 *     a closed shadow root, where page-wide style sheets and scripts can't reach it.
 *
 * Returns { host } so other code can tell the shadow host apart from the page.
 */

const FIGHT_LIMIT = 20; // changes within FIGHT_WINDOW before we stop arguing and move it
const FIGHT_WINDOW = 5000;

export function guardView(canvas) {
  const state = { host: null, moved: false };
  let fights = 0;
  let windowStart = performance.now();
  let observer = null;

  const isHidden = () => {
    if (!canvas.isConnected) return true;
    for (let el = canvas; el; el = el.parentElement || (el.getRootNode() && el.getRootNode().host) || null) {
      if (el === document.body || el === document.documentElement) break;
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) < 0.05) return true;
    }
    return false;
  };

  const pin = () => {
    if (canvas.hasAttribute('hidden')) canvas.removeAttribute('hidden');
    // The game never gives its canvas a class, so any class came from outside.
    if (canvas.hasAttribute('class')) canvas.removeAttribute('class');
    for (const [k, v] of [
      ['display', 'block'],
      ['visibility', 'visible'],
      ['opacity', '1'],
    ]) {
      if (canvas.style.getPropertyValue(k) !== v || canvas.style.getPropertyPriority(k) !== 'important') canvas.style.setProperty(k, v, 'important');
    }
  };

  const move = () => {
    if (state.moved) return;
    state.moved = true;
    if (observer) observer.disconnect();
    const host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText =
      'position:fixed!important;inset:0!important;display:block!important;visibility:visible!important;opacity:1!important;margin:0!important;padding:0!important;border:0!important;';
    const root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent =
      'canvas{position:absolute;inset:0;width:100%;height:100%;display:block;visibility:visible;opacity:1;touch-action:none;outline:none}';
    if (canvas.isConnected) canvas.replaceWith(host);
    else document.body.prepend(host);
    canvas.removeAttribute('class');
    canvas.removeAttribute('hidden');
    canvas.removeAttribute('style');
    root.append(style, canvas);
    state.host = host;
    console.info('Wobble Rumble: something kept hiding the 3D view, so it now sits in its own shadow root.');
  };

  const check = () => {
    if (state.moved) return;
    pin();
    if (isHidden()) move();
  };

  pin();
  observer = new MutationObserver(() => {
    if (state.moved) return;
    const now = performance.now();
    if (now - windowStart > FIGHT_WINDOW) {
      windowStart = now;
      fights = 0;
    }
    if (++fights > FIGHT_LIMIT) move();
    else check();
  });
  observer.observe(canvas, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
  // Removed from the page, or hidden by a style sheet that outranks inline styles.
  const removal = new MutationObserver(() => {
    if (!state.moved && !canvas.isConnected) move();
  });
  removal.observe(document.body, { childList: true });
  setInterval(check, 1000);
  check();
  return state;
}
