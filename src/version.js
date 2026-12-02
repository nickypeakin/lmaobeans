/**
 * The version badge on the menu. It shows which version of the game is running and
 * checks version.json (never cached) to see whether a newer one has been published.
 *
 * The running version comes from this file's own URL: index.html's import map loads
 * every script as `...js?v=N`, so it's always the version of the code actually running.
 */

const RUNNING = Number(new URL(import.meta.url).searchParams.get('v')) || 0;
const RECHECK_MS = 5 * 60 * 1000;

function formatDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return '';
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Loads the newest version (GitHub Pages and `npm start` take a fresh copy from the new URL). */
function update(v) {
  const host = location.hostname;
  if (/\.github\.io$/.test(host) || host === 'localhost' || host === '127.0.0.1') {
    const url = new URL(location.href);
    url.searchParams.set('v', String(v));
    location.replace(url.toString());
  } else location.reload();
}

export function showVersion(chip) {
  if (!chip) return;
  const label = chip.querySelector('.vc-label');
  const pop = chip.querySelector('.vc-pop');
  const btn = chip.querySelector('.vc-btn');
  let latest = null; // { version, date, notes } from version.json
  let checking = false;

  const render = (state) => {
    chip.dataset.state = state;
    if (state === 'old') {
      label.textContent = `New version v${latest.version} is out`;
      btn.textContent = 'Update';
      btn.setAttribute('aria-label', `Update to version ${latest.version}`);
    } else {
      label.textContent = state === 'latest' ? `Latest version · v${RUNNING}` : state === 'checking' ? `v${RUNNING} · checking…` : `Version ${RUNNING}`;
      btn.textContent = state === 'latest' ? "What's new" : 'Details';
      btn.setAttribute('aria-label', "About this version");
    }
    // The details box: what this version is, and what's new.
    pop.replaceChildren();
    const head = document.createElement('b');
    head.textContent = `You're running version ${RUNNING}`;
    pop.append(head);
    const info = document.createElement('span');
    if (state === 'latest') info.textContent = 'This is the newest version.';
    else if (state === 'old') info.textContent = `Version ${latest.version} came out${latest.date ? ' on ' + formatDate(latest.date) : ''}. Press Update to load it.`;
    else info.textContent = "Couldn't check for a newer version right now.";
    pop.append(info);
    const notes = latest && latest.version === RUNNING ? latest.notes : null;
    if (Array.isArray(notes) && notes.length) {
      const t = document.createElement('span');
      t.className = 'vc-new';
      t.textContent = `New in v${RUNNING}${latest.date ? ' (' + formatDate(latest.date) + ')' : ''}:`;
      const ul = document.createElement('ul');
      for (const n of notes.slice(0, 6)) {
        const li = document.createElement('li');
        li.textContent = String(n).slice(0, 140);
        ul.append(li);
      }
      pop.append(t, ul);
    }
  };

  const check = async () => {
    if (checking) return;
    checking = true;
    try {
      const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      const j = await res.json();
      const v = Number(j && j.version);
      if (!Number.isFinite(v)) throw new Error('bad version.json');
      latest = { version: v, date: j.date, notes: j.notes };
      render(v > RUNNING ? 'old' : 'latest');
    } catch {
      if (!latest) render('unknown');
    } finally {
      checking = false;
    }
  };

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (chip.dataset.state === 'old') {
      update(latest.version);
      return;
    }
    const open = !chip.classList.contains('open');
    chip.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', (e) => {
    if (!chip.contains(e.target) && chip.classList.contains('open')) {
      chip.classList.remove('open');
      btn.setAttribute('aria-expanded', 'false');
    }
  });
  // Check again now and then, and when you come back to the tab.
  setInterval(check, RECHECK_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) check();
  });

  render('checking');
  check();
}
