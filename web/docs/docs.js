// IsoDraw docs: theme switch, the phone menu, copy buttons, the "on this page" highlight and search.
(() => {
  const root = document.documentElement;
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private window */ } },
  };

  // Theme: follows the system until switched, then remembers.
  document.querySelector('.theme')?.addEventListener('click', () => {
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = dark ? 'light' : 'dark';
    store.set('docs-theme', root.dataset.theme);
  });

  // How they found IsoDraw, for counting signups: the same first-visit note
  // as the app's src/attribution.ts, kept in this browser until they sign up.
  try {
    const KEY = 'isodraw-source';
    const before = JSON.parse(localStorage.getItem(KEY) || 'null');
    const fresh = before && Date.now() - Date.parse(before.firstSeen) < 30 * 864e5;
    const q = new URLSearchParams(location.search);
    let referrer;
    try {
      const host = document.referrer ? new URL(document.referrer).hostname : '';
      if (host && host !== location.hostname) referrer = host;
    } catch { /* not a URL */ }
    const visit = {
      ref: q.get('ref') || undefined,
      utmSource: q.get('utm_source') || undefined,
      utmMedium: q.get('utm_medium') || undefined,
      utmCampaign: q.get('utm_campaign') || undefined,
      referrer,
      landing: location.pathname,
      firstSeen: new Date().toISOString(),
    };
    const tagged = (v) => Boolean(v.ref || v.utmSource || v.referrer);
    if (!fresh || (!tagged(before) && tagged(visit))) localStorage.setItem(KEY, JSON.stringify(visit));
  } catch { /* storage blocked */ }

  // Screenshots: drop the skeleton once each one loads (or fails, to show the alt text).
  document.querySelectorAll('.shot-frame').forEach((frame) => {
    const img = frame.querySelector('img');
    const done = () => frame.classList.add('loaded');
    if (img.complete) done();
    else { img.addEventListener('load', done); img.addEventListener('error', done); }
  });

    // Phone menu.
  const menu = document.querySelector('.menu');
  menu?.addEventListener('click', () => {
    const open = document.body.classList.toggle('nav-open');
    menu.setAttribute('aria-expanded', String(open));
  });
  document.querySelector('.sidebar')?.addEventListener('click', (e) => {
    if (e.target.closest('a')) document.body.classList.remove('nav-open');
  });
  document.querySelector('.sidebar a.active')?.scrollIntoView({ block: 'center' });

  // Copy buttons on code blocks.
  for (const b of document.querySelectorAll('.copy')) {
    b.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(b.parentElement.querySelector('code').innerText);
        b.classList.add('done');
        setTimeout(() => b.classList.remove('done'), 1200);
      } catch { /* no clipboard */ }
    });
  }

  // "On this page": highlight the section being read.
  const links = [...document.querySelectorAll('.toc a')];
  const heads = links.map((a) => document.getElementById(a.hash.slice(1))).filter(Boolean);
  if (heads.length) {
    const update = () => {
      let current = heads[0];
      for (const h of heads) if (h.getBoundingClientRect().top < 120) current = h;
      if (innerHeight + scrollY >= document.body.scrollHeight - 4) current = heads[heads.length - 1];
      for (const a of links) a.classList.toggle('active', a.hash === `#${current.id}`);
    };
    addEventListener('scroll', update, { passive: true });
    update();
  }

  // Search over every page's sections.
  const dialog = document.querySelector('.search-dialog');
  if (!dialog) return; // the blog shares this script but has no search
  const input = dialog.querySelector('input');
  const results = dialog.querySelector('.results');
  let index = null;
  let on = 0;
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const open = async () => {
    dialog.hidden = false;
    input.focus();
    input.select();
    index ??= await fetch('/docs/search.json').then((r) => r.json()).catch(() => []);
    find();
  };
  const close = () => { dialog.hidden = true; };
  const mark = (text, words) => {
    let html = esc(text);
    for (const w of words) html = html.replace(new RegExp(`(${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'), '<mark>$1</mark>');
    return html;
  };
  const snippet = (text, words) => {
    const lower = text.toLowerCase();
    const at = Math.max(0, Math.min(...words.map((w) => lower.indexOf(w)).filter((i) => i >= 0)) - 40);
    return (at > 0 ? '…' : '') + text.slice(at, at + 140);
  };
  function find() {
    const q = input.value.trim().toLowerCase();
    const words = q.split(/\s+/).filter(Boolean);
    if (!index || !words.length) { results.innerHTML = ''; return; }
    const scored = index
      .map((e) => {
        const title = `${e.title} ${e.section ?? ''}`.toLowerCase();
        const body = e.text.toLowerCase();
        let score = 0;
        for (const w of words) {
          if (title.includes(w)) score += 10;
          else if (body.includes(w)) score += 2;
          else return null;
        }
        if (!e.section) score += 1;
        return { e, score };
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score)
      .slice(0, 12);
    on = 0;
    results.innerHTML = scored.length
      ? scored
          .map(({ e }, i) => `<li><a href="${e.url}"${i === 0 ? ' class="on"' : ''}><strong>${mark(e.section ? `${e.title} › ${e.section}` : e.title, words)}</strong><small>${mark(snippet(e.text, words), words)}</small></a></li>`)
          .join('')
      : '<li class="empty">Nothing found. Try other words.</li>';
  }
  input.addEventListener('input', find);
  input.addEventListener('keydown', (e) => {
    const items = [...results.querySelectorAll('a')];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!items.length) return;
      items[on]?.classList.remove('on');
      on = (on + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[on].classList.add('on');
      items[on].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && items[on]) {
      location.href = items[on].href;
      close();
    }
  });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
  document.querySelector('.search')?.addEventListener('click', open);
  addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); dialog.hidden ? open() : close(); }
    else if (e.key === '/' && dialog.hidden && !/input|textarea/i.test(document.activeElement?.tagName ?? '')) { e.preventDefault(); open(); }
    else if (e.key === 'Escape' && !dialog.hidden) close();
  });
})();
