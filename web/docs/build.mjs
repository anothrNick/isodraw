// Builds the docs site (isodraw.app/docs) from the Markdown in web/docs/pages.
//
//   node web/docs/build.mjs      (the web app's dev and build scripts run it)
//
// Writes web/public/docs/ (generated, not committed): one index.html per page,
// plus the stylesheet, script, images and a search index. Vite copies it into
// dist, and Cloudflare Pages serves /docs/<page>/ as static files.
//
// Page syntax is Markdown, with a few additions:
//   ---                      front matter: title, description
//   > [!NOTE] / [!TIP] / [!WARNING]   a callout
//   :::steps … :::          numbered steps; each ### heading starts one
//   :::cards … :::          a grid of cards from "- [Title](link) Description" lines
//   ![Alt](name.webp "Caption")   a framed screenshot from web/docs/images
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { escape, frontMatter, render, svg } from './markdown.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const out = here('../public/docs/');
const nav = JSON.parse(readFileSync(here('./nav.json'), 'utf8'));
const SITE = 'https://isodraw.app';

const href = (slug) => (slug === 'index' ? '/docs/' : `/docs/${slug}/`);

// ---------- pages ----------

const pages = nav.flatMap((g) => g.pages.map((slug) => ({ slug, group: g.group })));
const known = new Set(readdirSync(here('./pages')).map((f) => f.replace(/\.md$/, '')));
for (const p of pages) if (!known.has(p.slug)) throw new Error(`nav.json lists ${p.slug}, but pages/${p.slug}.md is missing`);
for (const k of known) if (!pages.some((p) => p.slug === k)) throw new Error(`pages/${k}.md isn't in nav.json`);

for (const p of pages) {
  const { meta, body } = frontMatter(readFileSync(here(`./pages/${p.slug}.md`), 'utf8'));
  if (!meta.title) throw new Error(`pages/${p.slug}.md needs a title`);
  Object.assign(p, meta, render(body, { imageDir: here('./images/'), imageUrl: '/docs/images/' }), { text: body });
}

const sidebar = (current) =>
  nav
    .map(
      (g) =>
        `<div class="nav-group"><h5>${g.group}</h5><ul>${g.pages
          .map((slug) => {
            const p = pages.find((x) => x.slug === slug);
            return `<li><a href="${href(slug)}"${slug === current ? ' class="active" aria-current="page"' : ''}>${escape(p.nav ?? p.title)}</a></li>`;
          })
          .join('')}</ul></div>`,
    )
    .join('');

function page(p, i) {
  const prev = pages[i - 1];
  const next = pages[i + 1];
  const toc = p.toc.length
    ? `<nav class="toc" aria-label="On this page"><h5>On this page</h5><ul>${p.toc
        .map((t) => `<li class="d${t.depth}"><a href="#${t.id}">${t.text}</a></li>`)
        .join('')}</ul></nav>`
    : '';
  const title = p.slug === 'index' ? 'IsoDraw Docs' : `${p.title} · IsoDraw Docs`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escape(title)}</title>
<meta name="description" content="${escape(p.description ?? '')}" />
<link rel="canonical" href="${SITE}${href(p.slug)}" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png" />
<meta name="theme-color" content="#2563eb" />
<meta property="og:title" content="${escape(p.title)}" />
<meta property="og:description" content="${escape(p.description ?? '')}" />
<meta property="og:image" content="${SITE}/og.png" />
<script>document.documentElement.classList.add('js');try{var t=localStorage.getItem('docs-theme');if(t)document.documentElement.dataset.theme=t}catch(e){}</script>
<link rel="stylesheet" href="/docs/docs.css" />
</head>
<body>
<header class="top">
  <button class="menu" type="button" aria-label="Menu" aria-expanded="false">${svg('<path d="M3 6h18M3 12h18M3 18h18"/>', 20)}</button>
  <a class="brand" href="/docs/"><img src="/favicon.svg" alt="" width="22" height="22" /><span>IsoDraw</span><span class="brand-docs">Docs</span></a>
  <button class="search" type="button" aria-label="Search the docs">${svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', 15)}<span>Search…</span><kbd>⌘K</kbd></button>
  <nav class="top-links">
    <a class="hide-sm" href="https://github.com/anothrNick/isodraw">GitHub</a>
    <button class="theme" type="button" aria-label="Switch light and dark">${svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', 16)}</button>
    <a class="cta" href="/">Open IsoDraw</a>
  </nav>
</header>
<div class="layout">
  <aside class="sidebar" aria-label="Docs">${sidebar(p.slug)}</aside>
  <main class="content">
    <article>
      <p class="eyebrow">${escape(p.group)}</p>
      <h1>${escape(p.title)}</h1>
      ${p.description ? `<p class="lead">${escape(p.description)}</p>` : ''}
      <div class="prose">${p.html}</div>
    </article>
    <nav class="pager" aria-label="Pages">
      ${prev ? `<a class="prev" href="${href(prev.slug)}"><span>Previous</span><strong>${escape(prev.title)}</strong></a>` : '<span></span>'}
      ${next ? `<a class="next" href="${href(next.slug)}"><span>Next</span><strong>${escape(next.title)}</strong></a>` : '<span></span>'}
    </nav>
    <footer class="foot">
      <span>© ${new Date().getFullYear()} IsoDraw</span>
      <a href="/privacy">Privacy</a>
      <a href="mailto:hello@isodraw.app">hello@isodraw.app</a>
    </footer>
  </main>
  ${toc}
</div>
<div class="search-dialog" hidden>
  <div class="search-box" role="dialog" aria-modal="true" aria-label="Search the docs">
    <input type="search" placeholder="Search the docs" aria-label="Search" />
    <ul class="results"></ul>
  </div>
</div>
<script src="/docs/docs.js" defer></script>
</body>
</html>
`;
}

// ---------- write ----------

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
pages.forEach((p, i) => {
  const dir = p.slug === 'index' ? out : `${out}${p.slug}/`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}index.html`, page(p, i));
});
cpSync(here('./images'), `${out}images`, { recursive: true });
cpSync(here('./docs.css'), `${out}docs.css`);
cpSync(here('./docs.js'), `${out}docs.js`);

// The search index: each page's title, and its sections with their plain text.
const plain = (md) =>
  md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`|:-]+/g, ' ')
    .replace(/\[!(NOTE|TIP|WARNING)\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const index = pages.flatMap((p) => {
  const sections = p.text.split(/^## /m);
  return sections.map((s, i) => {
    const heading = i === 0 ? null : s.split('\n')[0].trim();
    const id = heading ? p.toc.find((t) => t.depth === 2 && t.text === heading.replace(/`/g, ''))?.id : null;
    return { title: p.title, group: p.group, section: heading?.replace(/`/g, ''), url: href(p.slug) + (id ? `#${id}` : ''), text: plain(i === 0 ? `${p.description ?? ''} ${s}` : s.slice(heading.length)).slice(0, 600) };
  });
});
writeFileSync(`${out}search.json`, JSON.stringify(index));
console.log(`docs: ${pages.length} pages → web/public/docs`);
