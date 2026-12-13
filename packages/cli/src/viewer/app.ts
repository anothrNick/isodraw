/**
 * IsoDraw's diagram viewer: the MCP App that Claude (and other MCP Apps hosts)
 * shows under create_diagram, apply_changes, preview_diagram and
 * import_terraform. It draws the result's picture with pan and zoom, follows
 * the host's light or dark theme, drills into detail levels by calling
 * preview_diagram, and opens the editor. Bundled into one HTML page by
 * scripts/build-viewer.mjs.
 */
import { App, applyDocumentTheme, applyHostFonts, applyHostStyleVariables, type McpUiHostContext } from '@modelcontextprotocol/ext-apps/app-with-deps';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { VIEW_KEY, type DiagramView } from '../viewerData';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $<HTMLDivElement>('stage');
const img = $<HTMLImageElement>('pic');
const crumbs = $<HTMLElement>('crumbs');
const inside = $<HTMLElement>('inside');
const status = $<HTMLElement>('status');
const fullBtn = $<HTMLButtonElement>('full');

const app = new App({ name: 'IsoDraw diagram', version: '1.0.0' });
let view: DiagramView | undefined;
let dark = false;

// --- Pan and zoom: the picture is moved with a CSS transform inside the stage.
let scale = 1;
let x = 0;
let y = 0;
let fitted = true;
const apply = () => (img.style.transform = `translate(${x}px, ${y}px) scale(${scale})`);
function fit() {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) return;
  const pad = 16;
  const sw = stage.clientWidth - pad * 2;
  const sh = stage.clientHeight - pad * 2;
  scale = Math.min(sw / w, sh / h, 1.5);
  x = (stage.clientWidth - w * scale) / 2;
  y = (stage.clientHeight - h * scale) / 2;
  fitted = true;
  apply();
}
/** Zoom by `k` around a point of the stage. */
function zoom(k: number, cx = stage.clientWidth / 2, cy = stage.clientHeight / 2) {
  const next = Math.min(Math.max(scale * k, 0.05), 8);
  x = cx - ((cx - x) * next) / scale;
  y = cy - ((cy - y) * next) / scale;
  scale = next;
  fitted = false;
  apply();
}
stage.addEventListener(
  'wheel',
  (e) => {
    // A plain wheel scrolls the conversation; pinch (ctrl+wheel) or full screen zooms.
    if (!e.ctrlKey && !document.body.classList.contains('fullscreen')) return;
    e.preventDefault();
    const r = stage.getBoundingClientRect();
    zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), e.clientX - r.left, e.clientY - r.top);
  },
  { passive: false },
);
let drag: { id: number; sx: number; sy: number; x: number; y: number } | undefined;
stage.addEventListener('pointerdown', (e) => {
  drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x, y };
  stage.setPointerCapture(e.pointerId);
  stage.classList.add('dragging');
});
stage.addEventListener('pointermove', (e) => {
  if (drag?.id !== e.pointerId) return;
  x = drag.x + e.clientX - drag.sx;
  y = drag.y + e.clientY - drag.sy;
  fitted = false;
  apply();
});
const endDrag = () => {
  drag = undefined;
  stage.classList.remove('dragging');
};
stage.addEventListener('pointerup', endDrag);
stage.addEventListener('pointercancel', endDrag);
stage.addEventListener('dblclick', (e) => {
  const r = stage.getBoundingClientRect();
  zoom(2, e.clientX - r.left, e.clientY - r.top);
});
img.addEventListener('load', () => {
  stage.classList.remove('loading');
  fit();
});
img.addEventListener('error', () => setStatus("Couldn't load the picture. Open it in IsoDraw instead."));
new ResizeObserver(() => fitted && fit()).observe(stage);
$('zoom-in').onclick = () => zoom(1.25);
$('zoom-out').onclick = () => zoom(0.8);
$('fit').onclick = fit;

// --- What's shown.
function setStatus(msg: string) {
  status.textContent = msg;
  status.hidden = !msg;
}

function el(tag: string, text: string, onclick?: () => void): HTMLElement {
  const e = document.createElement(onclick ? 'button' : tag);
  e.textContent = text;
  if (onclick) e.onclick = onclick;
  return e;
}

function picture(v: DiagramView): string {
  return dark ? `${v.svg}${v.svg.includes('?') ? '&' : '?'}theme=dark` : v.svg;
}

function render() {
  const v = view;
  document.body.classList.toggle('empty', !v);
  if (!v) return;
  crumbs.replaceChildren();
  const levels = [{ id: '', label: v.title }, ...v.path];
  levels.forEach((l, i) => {
    if (i) crumbs.append(el('span', '›'));
    const here = i === levels.length - 1;
    const at = levels.slice(1, i + 1).map((p) => p.id);
    crumbs.append(here ? el('strong', l.label) : el('button', l.label, () => show(at)));
  });
  inside.replaceChildren();
  if (v.inside.length) {
    inside.append(el('span', 'Inside:'));
    for (const n of v.inside) inside.append(el('button', n.label, () => show([...v.path.map((p) => p.id), n.id])));
  }
  inside.hidden = !v.inside.length;
  const src = picture(v);
  if (img.getAttribute('src') !== src) {
    stage.classList.add('loading');
    img.alt = v.title;
    img.src = src;
  }
}

/** Read a tool result: the view in its _meta, or its text when there's none (an error, a dry run). */
function receive(result: CallToolResult) {
  const v = result._meta?.[VIEW_KEY] as DiagramView | undefined;
  if (v) {
    view = v;
    setStatus('');
    render();
    // So later replies don't repeat the picture the user already sees here.
    const where = [v.title, ...v.path.map((p) => p.label)].join(' › ');
    Promise.resolve()
      .then(() => app.updateModelContext({ content: [{ type: 'text', text: `The user sees "${where}" in IsoDraw's diagram viewer; no need to repeat its picture.` }] }))
      .catch(() => {}); // hosts that don't take context
    return;
  }
  const msg = result.content?.find((c) => c.type === 'text')?.text ?? '';
  if (!view) document.body.classList.add('empty');
  setStatus(result.isError ? msg || 'Something went wrong.' : msg);
}

/** Drill into a level (component ids from the top) without a chat turn. */
async function show(level: string[]) {
  if (!view) return;
  setStatus('Loading…');
  try {
    const result = await app.callServerTool({ name: 'preview_diagram', arguments: { diagram: view.id, level: level.join('/'), include_image: false } });
    receive(result);
  } catch (e) {
    setStatus(`Couldn't open that level: ${(e as Error).message}`);
  }
}

$('open').onclick = () => view && app.openLink({ url: view.url });

// --- The host: theme, fonts, display mode.
function host(ctx: McpUiHostContext | undefined) {
  if (!ctx) return;
  if (ctx.theme) {
    applyDocumentTheme(ctx.theme);
    const d = ctx.theme === 'dark';
    if (d !== dark) {
      dark = d;
      render();
    }
  }
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
  if (ctx.availableDisplayModes) fullBtn.hidden = !ctx.availableDisplayModes.includes('fullscreen');
  if (ctx.displayMode) {
    document.body.classList.toggle('fullscreen', ctx.displayMode === 'fullscreen');
    fullBtn.textContent = ctx.displayMode === 'fullscreen' ? 'Exit full screen' : 'Full screen';
  }
}
fullBtn.onclick = async () => {
  const mode = document.body.classList.contains('fullscreen') ? 'inline' : 'fullscreen';
  const r = await app.requestDisplayMode({ mode });
  host({ displayMode: r.mode });
};

dark = matchMedia('(prefers-color-scheme: dark)').matches;
app.ontoolinput = () => setStatus(view ? '' : 'Drawing…');
app.ontoolresult = receive;
app.ontoolcancelled = () => setStatus(view ? '' : 'Cancelled.');
app.onhostcontextchanged = host;
await app.connect();
host(app.getHostContext());
