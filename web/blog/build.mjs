// Builds the blog (isodraw.app/blog) from the Markdown in web/blog/posts.
//
//   node web/blog/build.mjs      (the web app's dev and build scripts run it)
//
// Writes web/public/blog/ (generated, not committed): the post list, one
// index.html per post, an RSS feed, and the images. Publishing a post is
// adding a file here and deploying the web app.
//
// A post is posts/YYYY-MM-DD-slug.md, served at /blog/slug/, with front matter:
//   ---
//   title: The post's title
//   subtitle: One sentence under the title (also the description)
//   author: Who wrote it
//   date: 2026-11-06            (optional; defaults to the file name's date)
//   draft: true                 (optional; left out of the build)
//   ---
// The body is the same Markdown as the docs (callouts, :::cards, :::steps,
// screenshots from web/blog/images), and its h2/h3 headings make the TOC.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { escape, frontMatter, render, svg } from '../docs/markdown.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const out = here('../public/blog/');
const SITE = 'https://isodraw.app';
const href = (slug) => `/blog/${slug}/`;

const longDate = (iso) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
const initials = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

// ---------- posts ----------

const posts = [];
for (const file of readdirSync(here('./posts')).filter((f) => f.endsWith('.md'))) {
  const m = /^(\d{4}-\d{2}-\d{2})-([a-z0-9-]+)\.md$/.exec(file);
  if (!m) throw new Error(`posts/${file}: name it YYYY-MM-DD-slug.md`);
  const { meta, body } = frontMatter(readFileSync(here(`./posts/${file}`), 'utf8'));
  for (const k of ['title', 'subtitle', 'author']) if (!meta[k]) throw new Error(`posts/${file} needs a ${k}`);
  if (meta.draft === 'true') {
    console.log(`blog: skipping draft ${file}`);
    continue;
  }
  const date = meta.date || m[1];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`posts/${file}: date must be YYYY-MM-DD`);
  const words = body.replace(/```[\s\S]*?```/g, ' ').split(/\s+/).filter(Boolean).length;
  const images = (body.match(/^!\[/gm) || []).length; // about 8 seconds to look at each screenshot
  posts.push({ ...meta, slug: m[2], date, minutes: Math.max(1, Math.round(words / 230 + (images * 8) / 60)), ...render(body, { imageDir: here('./images/'), imageUrl: '/blog/images/' }) });
}
posts.sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
const slugs = new Set();
for (const p of posts) {
  if (slugs.has(p.slug)) throw new Error(`Two posts use the slug ${p.slug}`);
  slugs.add(p.slug);
}

// ---------- layout ----------

function shell({ title, description, path, head = '', body }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}" />
<link rel="canonical" href="${SITE}${path}" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png" />
<link rel="alternate" type="application/rss+xml" title="IsoDraw Blog" href="${SITE}/blog/feed.xml" />
<meta name="theme-color" content="#2563eb" />
<meta property="og:site_name" content="IsoDraw" />
<meta property="og:url" content="${SITE}${path}" />
<meta property="og:image" content="${SITE}/og.png" />
<meta name="twitter:card" content="summary_large_image" />
${head}
<script>document.documentElement.classList.add('js');try{var t=localStorage.getItem('docs-theme');if(t)document.documentElement.dataset.theme=t}catch(e){}</script>
<link rel="stylesheet" href="/docs/docs.css" />
<link rel="stylesheet" href="/blog/blog.css" />
</head>
<body class="blog">
<header class="top">
  <a class="brand" href="/blog/"><img src="/favicon.svg" alt="" width="22" height="22" /><span>IsoDraw</span><span class="brand-docs">Blog</span></a>
  <nav class="top-links">
    <a class="hide-sm" href="/docs/">Docs</a>
    <a class="hide-sm" href="https://github.com/anothrNick/isodraw">GitHub</a>
    <button class="theme" type="button" aria-label="Switch light and dark">${svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', 16)}</button>
    <a class="cta" href="/">Open IsoDraw</a>
  </nav>
</header>
${body}
<footer class="foot blog-foot">
  <span>© ${new Date().getFullYear()} IsoDraw</span>
  <a href="/">Home</a>
  <a href="/docs/">Docs</a>
  <a href="/blog/feed.xml">RSS</a>
  <a href="/privacy">Privacy</a>
  <a href="mailto:hello@isodraw.app">hello@isodraw.app</a>
</footer>
<script src="/docs/docs.js" defer></script>
</body>
</html>
`;
}

const byline = (p) => `<div class="byline">
  <span class="avatar" aria-hidden="true">${escape(initials(p.author))}</span>
  <span><strong>${escape(p.author)}</strong><span class="meta"><time datetime="${p.date}">${longDate(p.date)}</time> · ${p.minutes} min read</span></span>
</div>`;

function postPage(p) {
  const tocItems = p.toc.map((t) => `<li class="d${t.depth}"><a href="#${t.id}">${t.text}</a></li>`).join('');
  const others = posts.filter((x) => x !== p).slice(0, 3);
  return shell({
    title: `${p.title} · IsoDraw Blog`,
    description: p.subtitle,
    path: href(p.slug),
    head: `<meta property="og:type" content="article" />
<meta property="og:title" content="${escape(p.title)}" />
<meta property="og:description" content="${escape(p.subtitle)}" />
<meta property="article:published_time" content="${p.date}" />
<meta property="article:author" content="${escape(p.author)}" />`,
    body: `<div class="post-layout">
  <main class="post">
    <a class="back" href="/blog/">${svg('<path d="m15 18-6-6 6-6"/>', 15)}All posts</a>
    <article>
      <header class="post-head">
        <h1>${escape(p.title)}</h1>
        <p class="lead">${escape(p.subtitle)}</p>
        ${byline(p)}
      </header>
      ${tocItems ? `<details class="toc-inline"><summary>On this page</summary><ul>${tocItems}</ul></details>` : ''}
      <div class="prose">${p.html}</div>
    </article>
    ${
      others.length
        ? `<section class="more" aria-label="More posts"><h2>More from the blog</h2>${others.map(card).join('')}</section>`
        : ''
    }
  </main>
  ${tocItems ? `<nav class="toc" aria-label="On this page"><h5>On this page</h5><ul>${tocItems}</ul></nav>` : '<span></span>'}
</div>`,
  });
}

const card = (p) => `<a class="post-card" href="${href(p.slug)}">
  <time datetime="${p.date}">${longDate(p.date)}</time>
  <strong>${escape(p.title)}</strong>
  <span>${escape(p.subtitle)}</span>
  <small>${escape(p.author)} · ${p.minutes} min read</small>
</a>`;

const indexPage = () =>
  shell({
    title: 'Blog · IsoDraw',
    description: 'News and notes from the people building IsoDraw.',
    path: '/blog/',
    head: `<meta property="og:type" content="website" />
<meta property="og:title" content="IsoDraw Blog" />
<meta property="og:description" content="News and notes from the people building IsoDraw." />`,
    body: `<main class="blog-index">
  <header class="post-head">
    <h1>Blog</h1>
    <p class="lead">News and notes from the people building IsoDraw.</p>
  </header>
  <div class="post-list">${posts.length ? posts.map(card).join('') : '<p class="lead">No posts yet.</p>'}</div>
</main>`,
  });

const xml = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
const feed = () => `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>IsoDraw Blog</title>
<link>${SITE}/blog/</link>
<description>News and notes from the people building IsoDraw.</description>
<language>en</language>
<atom:link href="${SITE}/blog/feed.xml" rel="self" type="application/rss+xml" />
${posts
  .map(
    (p) => `<item>
<title>${xml(p.title)}</title>
<link>${SITE}${href(p.slug)}</link>
<guid isPermaLink="true">${SITE}${href(p.slug)}</guid>
<pubDate>${new Date(`${p.date}T12:00:00Z`).toUTCString()}</pubDate>
<description>${xml(p.subtitle)}</description>
</item>`,
  )
  .join('\n')}
</channel>
</rss>
`;

// ---------- write ----------

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(`${out}index.html`, indexPage());
for (const p of posts) {
  mkdirSync(`${out}${p.slug}`, { recursive: true });
  writeFileSync(`${out}${p.slug}/index.html`, postPage(p));
}
writeFileSync(`${out}feed.xml`, feed());
if (existsSync(here('./images'))) cpSync(here('./images'), `${out}images`, { recursive: true });
cpSync(here('./blog.css'), `${out}blog.css`);
console.log(`blog: ${posts.length} posts → web/public/blog`);
