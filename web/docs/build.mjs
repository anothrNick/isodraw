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
import { Marked } from 'marked';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const out = here('../public/docs/');
const nav = JSON.parse(readFileSync(here('./nav.json'), 'utf8'));
const SITE = 'https://isodraw.app';

// A WebP's pixel size, read from its header, so each screenshot reserves its
// space (and shows a skeleton) before it loads.
const webpSize = (file) => {
  const b = readFileSync(file);
  const kind = b.toString('ascii', 12, 16);
  if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (kind === 'VP8L') {
    const bits = b.readUInt32LE(21);
    return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)];
  }
  return null;
};

const escape = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const slugify = (s) =>
  s
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z]+;/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const href = (slug) => (slug === 'index' ? '/docs/' : `/docs/${slug}/`);

const ICONS = {
  NOTE: '<path d="M12 16v-4M12 8h.01"/><circle cx="12" cy="12" r="10"/>',
  TIP: '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/>',
  WARNING: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>',
};
const svg = (paths, size = 16) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

/** Markdown to HTML, collecting the page's h2/h3 headings for its table of contents. */
function render(md) {
  const toc = [];
  const used = new Set();
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const text = this.parser.parseInline(tokens);
        let id = slugify(text) || 'section';
        while (used.has(id)) id += '-';
        used.add(id);
        if (depth === 2 || depth === 3) toc.push({ id, text: text.replace(/<[^>]+>/g, ''), depth });
        return `<h${depth} id="${id}"><a class="anchor" href="#${id}" aria-hidden="true">#</a>${text}</h${depth}>\n`;
      },
      image({ href: src, title, text }) {
        const local = !/^(https?:)?\//.test(src);
        const url = local ? `/docs/images/${src}` : src;
        const size = local && src.endsWith('.webp') ? webpSize(here(`./images/${src}`)) : null;
        const dims = size ? ` width="${size[0]}" height="${size[1]}"` : '';
        return `<figure class="shot"><div class="shot-frame"><img src="${url}" alt="${escape(text)}"${dims} loading="lazy" decoding="async" /></div>${title ? `<figcaption>${title}</figcaption>` : ''}</figure>`;
      },
      paragraph({ tokens }) {
        // A paragraph that is only an image renders as just the figure.
        if (tokens.length === 1 && tokens[0].type === 'image') return this.parser.parseInline(tokens);
        return `<p>${this.parser.parseInline(tokens)}</p>\n`;
      },
      blockquote({ tokens }) {
        const body = this.parser.parse(tokens);
        const m = /^<p>\[!(NOTE|TIP|WARNING)\]\s*/.exec(body);
        if (!m) return `<blockquote>${body}</blockquote>\n`;
        const kind = m[1];
        return `<div class="callout callout-${kind.toLowerCase()}"><span class="callout-icon">${svg(ICONS[kind])}</span><div>${body.replace(m[0], '<p>')}</div></div>\n`;
      },
      code({ text, lang }) {
        return `<div class="code"><button class="copy" type="button" aria-label="Copy">${svg('<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>', 14)}</button><pre><code${lang ? ` class="lang-${escape(lang)}"` : ''}>${escape(text)}</code></pre></div>\n`;
      },
    },
  });
  // Containers first: :::steps and :::cards.
  const html = md
    .split(/^:::(\w+)\s*$([\s\S]*?)^:::\s*$/m)
    .map((part, i, all) => {
      if (i % 3 === 0) return marked.parse(part);
      if (i % 3 === 2) return '';
      const kind = part;
      const inner = all[i + 1];
      if (kind === 'cards') {
        const cards = [...inner.matchAll(/^- \[(.+?)\]\((.+?)\)\s*(.*)$/gm)].map(
          ([, title, link, text]) => `<a class="card" href="${link}"><strong>${title}</strong><span>${marked.parseInline(text)}</span></a>`,
        );
        return `<div class="cards">${cards.join('')}</div>\n`;
      }
      if (kind === 'steps') return `<div class="steps">${marked.parse(inner)}</div>\n`;
      throw new Error(`Unknown container :::${kind}`);
    })
    .join('')
    // Wide tables scroll on phones.
    .replaceAll('<table>', '<div class="table-wrap"><table>')
    .replaceAll('</table>', '</table></div>');
  return { html, toc };
}

function frontMatter(src) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(src);
  if (!m) return { meta: {}, body: src };
  const meta = Object.fromEntries(
    m[1].split('\n').map((l) => {
      const i = l.indexOf(':');
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }),
  );
  return { meta, body: src.slice(m[0].length) };
}

// ---------- pages ----------

const pages = nav.flatMap((g) => g.pages.map((slug) => ({ slug, group: g.group })));
const known = new Set(readdirSync(here('./pages')).map((f) => f.replace(/\.md$/, '')));
for (const p of pages) if (!known.has(p.slug)) throw new Error(`nav.json lists ${p.slug}, but pages/${p.slug}.md is missing`);
for (const k of known) if (!pages.some((p) => p.slug === k)) throw new Error(`pages/${k}.md isn't in nav.json`);

for (const p of pages) {
  const { meta, body } = frontMatter(readFileSync(here(`./pages/${p.slug}.md`), 'utf8'));
  if (!meta.title) throw new Error(`pages/${p.slug}.md needs a title`);
  Object.assign(p, meta, render(body), { text: body });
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
