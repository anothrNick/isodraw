// Markdown for IsoDraw's static pages (the docs at /docs and the blog at /blog):
// marked with callouts, :::steps and :::cards containers, framed screenshots,
// heading anchors, and the h2/h3 headings collected for a table of contents.
import { readFileSync } from 'node:fs';
import { Marked } from 'marked';

// A WebP's pixel size, read from its header, so each screenshot reserves its
// space (and shows a skeleton) before it loads.
export const webpSize = (file) => {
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

export const escape = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const slugify = (s) =>
  s
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z]+;/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const ICONS = {
  NOTE: '<path d="M12 16v-4M12 8h.01"/><circle cx="12" cy="12" r="10"/>',
  TIP: '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/>',
  WARNING: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>',
};
export const svg = (paths, size = 16) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

/** Markdown to HTML, collecting the page's h2/h3 headings for its table of contents. */
export function render(md, { imageDir, imageUrl }) {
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
        const url = local ? `${imageUrl}${src}` : src;
        const size = local && src.endsWith('.webp') ? webpSize(`${imageDir}${src}`) : null;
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

export function frontMatter(src) {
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
