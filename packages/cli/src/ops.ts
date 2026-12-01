import {
  ISO_ICON_COLOR,
  catalogEntry,
  cloudIconUrl,
  containerOf,
  createEdge,
  createImageNode,
  createShape,
  edgeTitle,
  followPins,
  isContainer,
  isIsoIcon,
  levelAt,
  levelNodes,
  lineTop,
  noteDepth,
  nodeTitle,
  collectSlides,
  isSlide,
  refitSlides,
  regionAround,
  slideContents,
  slideOrder,
  withSlideOrder,
  settleLevelAsync,
  SHAPES,
  withLevel,
  type Diagram,
  type DiagramEdge,
  type DiagramNode,
  type LevelPath,
  type DocTarget,
  type LabelPosition,
  type LabelSize,
  type LineStyle,
  type ShapeKind,
} from './lib';
import { COL, ROW, messageEdge, messageHeights, nextMessageY, reach, type Message } from './sequence';

/**
 * Edits to a diagram, as data. The CLI's commands and `apply` turn into these,
 * and a future MCP server will use the same ones. Items are named by id or
 * label; `level` is a path of components drilled into ("orders/validate").
 */
/** How an item's label is shown: a second line, where it sits and its size ("" clears the second line, null the others). */
export interface LabelOpts {
  sublabel?: string;
  labelPosition?: LabelPosition | null;
  labelSize?: LabelSize | null;
}
/** Small labels at a connection's ends, like "1" and "0..*" ("" clears one). */
export interface EndLabels {
  startLabel?: string;
  endLabel?: string;
}

const LABEL_POSITIONS = new Set(['below', 'above', 'left', 'right', 'inside', 'hidden', 'top-left', 'top', 'floor']);
/** Areas and frames carry their icon beside their title rather than becoming a picture. */
const titled = (kind: string) => kind === 'area' || kind === 'frame';
const LABEL_SIZES = new Set(['s', 'm', 'l']);

/** The label fields an op sets on an item, checked. */
function labelPatch(op: LabelOpts): Partial<DiagramNode> {
  const patch: Partial<DiagramNode> = {};
  if (op.sublabel !== undefined) patch.sublabel = op.sublabel.trim() || undefined;
  if (op.labelPosition !== undefined) {
    if (op.labelPosition !== null && !LABEL_POSITIONS.has(op.labelPosition)) throw new OpError(`labelPosition is one of ${[...LABEL_POSITIONS].join(', ')}.`);
    patch.labelPosition = op.labelPosition ?? undefined;
  }
  if (op.labelSize !== undefined) {
    if (op.labelSize !== null && !LABEL_SIZES.has(op.labelSize)) throw new OpError('labelSize is s, m or l.');
    patch.labelSize = op.labelSize === 'm' ? undefined : op.labelSize ?? undefined;
  }
  return patch;
}

/** The end labels an op sets on a connection. */
function endLabelPatch(op: EndLabels): Partial<DiagramEdge> {
  const patch: Partial<DiagramEdge> = {};
  if (op.startLabel !== undefined) patch.startLabel = op.startLabel.trim() || undefined;
  if (op.endLabel !== undefined) patch.endLabel = op.endLabel.trim() || undefined;
  return patch;
}

export type Op = { level?: string } & (
  | {
      op: 'addNode';
      label: string;
      id?: string;
      kind?: ShapeKind;
      /** A Terraform resource type whose icon to use, like aws_lambda_function, or an image URL. */
      icon?: string;
      color?: string;
      /** An area to put it in. */
      in?: string;
      /** An item to put it next to. */
      near?: string;
      doc?: string;
    } & LabelOpts
  | {
      op: 'updateNode';
      item: string;
      label?: string;
      color?: string;
      kind?: ShapeKind;
      icon?: string;
      /** Give it a lifeline this long (a sequence participant), or 0 / null to take it away. */
      lifeline?: number | null;
    } & LabelOpts
  | { op: 'removeNode'; item: string }
  | ({ op: 'addEdge'; from: string; to: string; label?: string; style?: LineStyle } & EndLabels)
  | ({ op: 'updateEdge'; from: string; to: string; label?: string; style?: LineStyle } & EndLabels)
  | { op: 'removeEdge'; from: string; to: string }
  /** Set a doc. Without `item`, the level's overview: the diagram's doc, or inside a detail diagram its component's doc. */
  | { op: 'setDoc'; item?: string; markdown: string }
  /** Give a component an empty detail diagram to fill. */
  | { op: 'addDetail'; item: string }
  /**
   * A sequence diagram: participants (new, or existing items by id or label)
   * in a row with lifelines, and messages between them, top to bottom.
   */
  | {
      op: 'addSequence';
      participants: { label: string; id?: string; icon?: string; kind?: ShapeKind; color?: string; doc?: string }[];
      messages: Message[];
    }
  /** One more message between two participants, below the last one on the level. */
  | ({ op: 'addMessage' } & Message)
  /**
   * A presentation slide: a region drawn around some items. Presenting flies
   * the camera to it and walks through the docs of what's on it.
   */
  | ({ op: 'addSlide'; title: string; around: string[]; id?: string } & SlideSettings)
  /** Change a slide (by id or title): its title, what it's around, docs, notes, view or place in the order. */
  | ({ op: 'updateSlide'; slide: string; title?: string; around?: string[] } & SlideSettings)
  /** Put slides in presenting order (by id or title, any level); slides not listed follow in their current order. */
  | { op: 'orderSlides'; slides: string[] }
  | {
      /** A sticky note, beside an item (and following it) or on its own. */
      op: 'addNote';
      text: string;
      /** The item it sits beside and follows. */
      on?: string;
      id?: string;
      color?: string;
    }
);

export interface SlideSettings {
  /** Talking points shown before the docs (Markdown); null clears them. */
  notes?: string | null;
  /**
   * The docs to walk through, in order: items or connections on the slide (by
   * id or label), or "overview" for the level's overview. null goes back to
   * the default: everything on the slide that has a doc, in reading order.
   */
  docs?: string[] | null;
  /** How it's shown: the diagram's own view (default), flat, or 2.5D. */
  view?: 'diagram' | 'flat' | '2.5d';
  /** In 2.5D, the way the view faces. */
  facing?: 'N' | 'E' | 'S' | 'W';
  /** Its place in the presentation, from 1. New slides go last. */
  position?: number;
}

export class OpError extends Error {
  constructor(
    message: string,
    readonly code: 'not_found' | 'ambiguous' | 'invalid' = 'invalid',
  ) {
    super(message);
  }
}

export const parseLevel = (s?: string): LevelPath => (s ? s.split('/').map((p) => p.trim()).filter(Boolean) : []);

// The palette's shapes, plus images (what --icon makes).
const KINDS = new Set<ShapeKind>([...SHAPES.map((s) => s.kind), 'image']);

/** Find a level by component ids or labels: "orders-api/validate()" works as well as "orders/validate". */
export function resolveLevel(root: Diagram, path: string[]): LevelPath {
  const ids: string[] = [];
  let d: Diagram | undefined = root;
  for (const part of path) {
    const n = findNode(d!, part);
    if (!n.detail) throw new OpError(`${nodeTitle(n)} has no detail diagram.`, 'not_found');
    ids.push(n.id);
    d = n.detail;
  }
  return ids;
}

const norm = (s: string) => s.trim().toLowerCase();

/** Kinds whose words live in `text`, not in a label under the shape. */
const holdsText = (kind: string) => kind === 'note' || kind === 'text';

const SELF_NEEDS_ONE = 'A self message goes from an item to itself, so "from" and "to" must be the same.';

/** A node by id, or by label (case-insensitive). Ambiguous or missing names fail with the candidates. */
export function findNode(d: Diagram, ref: string): DiagramNode {
  const byId = d.nodes.find((n) => n.id === ref);
  if (byId) return byId;
  const matches = d.nodes.filter((n) => norm(nodeTitle(n)) === norm(ref));
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) {
    throw new OpError(`"${ref}" matches ${matches.length} items: ${matches.map((n) => n.id).join(', ')}. Use an id.`, 'ambiguous');
  }
  const close = d.nodes.filter((n) => norm(nodeTitle(n)).includes(norm(ref)) || n.id.includes(norm(ref))).slice(0, 5);
  throw new OpError(
    `No item "${ref}" here.${close.length ? ` Did you mean ${close.map((n) => `${n.id} (${nodeTitle(n)})`).join(', ')}?` : ' Run describe to see the items.'}`,
    'not_found',
  );
}

/** Connections from one item to another (either direction if none run that way). */
/** A doc's Markdown: an item's (component or connection id or label), or without one the level's overview. */
export function readDoc(root: Diagram, level: LevelPath, item?: string): string {
  const at = levelAt(root, level)!;
  if (item) {
    const edge = at.edges.find((e) => e.id === item);
    return edge ? (edge.doc ?? '') : (findNode(at, item).doc ?? '');
  }
  // A detail diagram's overview is its component's doc.
  if (level.length) return levelAt(root, level.slice(0, -1))!.nodes.find((n) => n.id === level[level.length - 1])?.doc ?? '';
  return root.doc ?? '';
}

export function findEdges(d: Diagram, from: string, to: string): DiagramEdge[] {
  const a = findNode(d, from).id;
  const b = findNode(d, to).id;
  const forward = d.edges.filter((e) => e.from === a && e.to === b);
  const found = forward.length ? forward : d.edges.filter((e) => e.from === b && e.to === a);
  if (!found.length) throw new OpError(`No connection between ${from} and ${to}.`, 'not_found');
  return found;
}

/** A slide on a level, by id or title. */
function findSlide(d: Diagram, ref: string): DiagramNode {
  const slides = d.nodes.filter(isSlide);
  const hit = slides.find((n) => n.id === ref) ?? slides.filter((n) => norm(n.label ?? '') === norm(ref));
  if (hit && !Array.isArray(hit)) return hit;
  if (Array.isArray(hit) && hit.length === 1) return hit[0];
  if (Array.isArray(hit) && hit.length > 1) throw new OpError(`"${ref}" matches ${hit.length} slides: ${hit.map((n) => n.id).join(', ')}. Use an id.`, 'ambiguous');
  throw new OpError(
    `No slide "${ref}" here.${slides.length ? ` The slides on this level: ${slides.map((n) => `${n.id} (${n.label ?? 'untitled'})`).join(', ')}.` : ' There are none on this level; slides on other levels need "level".'}`,
    'not_found',
  );
}

/** The items a slide goes around: components or areas on the level, never other slides. */
function slideItems(d: Diagram, refs: string[]): DiagramNode[] {
  if (!refs?.length) throw new OpError('A slide needs "around": the items it shows.');
  return refs.map((r) => {
    const n = findNode(d, r);
    if (isSlide(n)) throw new OpError(`${nodeTitle(n)} is a slide; a slide goes around components and areas.`);
    return n;
  });
}

/** A doc reference on a slide: "overview", a connection's id or label, or an item's id or label. */
function docTarget(d: Diagram, ref: string): DocTarget {
  if (norm(ref) === 'overview') return { kind: 'diagram' };
  const edge = d.edges.find((e) => e.id === ref) ?? (() => {
    const byLabel = d.edges.filter((e) => e.label && norm(e.label) === norm(ref));
    return byLabel.length === 1 ? byLabel[0] : undefined;
  })();
  if (edge) return { kind: 'edge', id: edge.id };
  const n = findNode(d, ref);
  if (isSlide(n)) throw new OpError(`${nodeTitle(n)} is a slide, not something with a doc.`);
  return { kind: 'node', id: n.id };
}

/** A slide's view settings as node fields. */
function slideView(s: SlideSettings): Partial<DiagramNode> {
  if (s.view === undefined && s.facing === undefined) return {};
  if (s.view === 'diagram') return { slideView: undefined, slideRotation: undefined };
  if (s.view === 'flat') return { slideView: '2d', slideRotation: undefined };
  return { slideView: '3d', slideRotation: (['N', 'E', 'S', 'W'].indexOf(s.facing ?? 'N') as 0 | 1 | 2 | 3) || 0 };
}

function slug(label: string) {
  return (
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'item'
  );
}

function freeId(d: Diagram, base: string) {
  const taken = new Set([...d.nodes.map((n) => n.id), ...d.edges.map((e) => e.id)]);
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
}

/** An icon reference: one of IsoDraw's isometric icons (`isodraw:laptop`), a Terraform resource type from the catalog, or a URL. */
export function iconUrl(icon: string): string {
  if (/^https?:\/\//.test(icon)) return icon;
  if (icon.startsWith('isodraw:')) {
    if (!isIsoIcon(icon)) throw new OpError(`Unknown icon "${icon}". \`isodraw icons isodraw:\` lists the isometric icons.`, 'not_found');
    return icon;
  }
  const e = catalogEntry(icon);
  const ref = e.role === 'node' ? (typeof e.icon === 'string' ? e.icon : e.icon({})) : '';
  const url = ref ? cloudIconUrl(ref) : null;
  if (!url) throw new OpError(`Unknown icon "${icon}". Use a Terraform resource type (isodraw icons lists them) or an image URL.`, 'not_found');
  return url;
}

type Rect = { x: number; y: number; w: number; d: number };
/** Room between items, so connection labels have space. */
const GAP = 3;
const overlaps = (a: Rect, b: Rect, gap = 1) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.d + gap && b.y < a.y + a.d + gap;

/**
 * Where a new node goes: beside `near` (or inside `area`, or right of
 * everything), on the first free spot, never overlapping another item or an
 * area it isn't in. An area grows to fit it.
 */
export function place(d: Diagram, node: DiagramNode, near?: DiagramNode, area?: DiagramNode, side: 'right' | 'left' = 'right'): Diagram {
  const container = area ?? (near ? containerOf(near, d.nodes) : undefined);
  const insideContainer = (n: DiagramNode) => !!container && (n.id === container.id || isAncestor(d, n, container));
  const obstacles = d.nodes.filter((n) => !insideContainer(n) && (!isContainer(n) || !container || n.id !== container.id));
  const fits = (r: Rect) => obstacles.every((o) => !overlaps(r, o));

  let ax: number, ay: number;
  const dir = side === 'left' ? -1 : 1;
  if (near) [ax, ay] = [side === 'left' ? near.x - node.w - GAP : near.x + near.w + GAP, near.y];
  else if (container) [ax, ay] = [container.x + 1, container.y + 1.5];
  else {
    const top = d.nodes.filter((n) => !containerOf(n, d.nodes));
    ax = top.length ? Math.max(...top.map((n) => n.x + n.w)) + GAP : 0;
    ay = top.length ? Math.min(...top.map((n) => n.y)) : 0;
  }

  let spot: Rect | undefined;
  for (let ring = 0; ring < 12 && !spot; ring++) {
    for (let row = 0; row <= ring && !spot; row++) {
      for (const [dx, dy] of [
        [ring, row],
        [row, ring],
      ]) {
        const r = { x: ax + dir * dx * (node.w + GAP), y: ay + dy * (node.d + GAP), w: node.w, d: node.d };
        if (fits(r)) {
          spot = r;
          break;
        }
      }
    }
  }
  spot ??= { x: Math.max(0, ...d.nodes.map((n) => n.x + n.w)) + GAP, y: ay, w: node.w, d: node.d };

  const placed = { ...node, x: spot.x, y: spot.y, z: container?.z ?? 0 };
  let nodes = [...d.nodes, placed];
  // Areas grow to keep what's put in them.
  if (container) {
    const c = container;
    const pad = 1;
    const x0 = Math.min(c.x, placed.x - pad);
    const y0 = Math.min(c.y, placed.y - pad);
    const x1 = Math.max(c.x + c.w, placed.x + placed.w + pad);
    const y1 = Math.max(c.y + c.d, placed.y + placed.d + pad);
    nodes = nodes.map((n) => (n.id === c.id ? { ...n, x: x0, y: y0, w: x1 - x0, d: y1 - y0 } : n));
  }
  return { ...d, nodes };
}

function isAncestor(d: Diagram, maybeAncestor: DiagramNode, of: DiagramNode): boolean {
  for (let p = containerOf(of, d.nodes); p; p = containerOf(p, d.nodes)) if (p.id === maybeAncestor.id) return true;
  return false;
}

export interface Applied {
  diagram: Diagram;
  /** One line per change, for --dry-run and the command's output. */
  changes: string[];
  /** Ids of items added, in order, so callers can refer to them. */
  added: string[];
}

/** Apply edits in order. Each op works on the result of the ones before it. */
export async function applyOps(root: Diagram, ops: Op[], defaultLevel: LevelPath = []): Promise<Applied> {
  let diagram = root;
  const changes: string[] = [];
  const added: string[] = [];
  /** Levels changed by this batch, to tidy afterwards. */
  const touched = new Map<string, LevelPath>();
  /** New items placed without --near, to move beside what they end up connected to. */
  const loose: { level: LevelPath; id: string }[] = [];
  /** Slides added or changed: drawn around their items once layout is done, then checked and put in order. */
  const slides: { level: LevelPath; id: string; around?: string[]; docs?: boolean; position?: number; added?: boolean }[] = [];
  for (const [i, op] of ops.entries()) {
    try {
      const level = op.level !== undefined ? resolveLevel(diagram, parseLevel(op.level)) : defaultLevel;
      touched.set(level.join('/'), level);
      const where = level.length ? ` in ${levelNodes(diagram, level).map(nodeTitle).join(' › ')}` : '';
      if (!levelAt(diagram, level)) throw new OpError(`No such level: ${level.join('/')}`, 'not_found');

      if (op.op === 'orderSlides') {
        const all = collectSlides(diagram);
        const ids = (op.slides ?? []).map((ref) => {
          const hit = all.filter((s) => s.node.id === ref || norm(s.node.label ?? '') === norm(ref));
          if (hit.length === 1) return hit[0].node.id;
          throw new OpError(
            hit.length ? `"${ref}" matches ${hit.length} slides: ${hit.map((s) => s.node.id).join(', ')}. Use an id.` : `No slide "${ref}". The slides: ${all.map((s) => `${s.node.id} (${s.node.label ?? 'untitled'})`).join(', ') || 'none'}.`,
            hit.length ? 'ambiguous' : 'not_found',
          );
        });
        if (new Set(ids).size !== ids.length) throw new OpError('A slide is listed twice.');
        const rest = slideOrder(diagram).map((s) => s.node.id).filter((id) => !ids.includes(id));
        diagram = withSlideOrder(diagram, [...ids, ...rest]);
        changes.push(`put the slides in order: ${[...ids, ...rest].join(', ')}`);
        continue;
      }

      if (op.op === 'setDoc' && !op.item && level.length) {
        // A detail diagram's overview is its component's doc, one level up.
        const parent = level.slice(0, -1);
        const id = level[level.length - 1];
        diagram = withLevel(diagram, parent, (d) => ({ ...d, nodes: d.nodes.map((n) => (n.id === id ? { ...n, doc: op.markdown || undefined } : n)) }));
        changes.push(`set the overview doc${where}`);
        continue;
      }

      diagram = withLevel(diagram, level, (d) => {
        switch (op.op) {
          case 'addNode': {
            if (!op.label?.trim()) throw new OpError('A new item needs a label.');
            const kind = op.kind ?? (op.icon ? 'image' : 'block');
            if (!KINDS.has(kind)) throw new OpError(`Unknown kind "${kind}". Use one of: ${[...KINDS].join(', ')}.`);
            const id = op.id ? (d.nodes.some((n) => n.id === op.id) ? fail(`An item with id "${op.id}" already exists.`) : op.id) : freeId(d, slug(op.label));
            // A note's or text item's label is what it says; a frame's its title.
            const base =
              op.icon && !titled(kind)
                ? createImageNode(iconUrl(op.icon), op.label, 0, 0)
                : createShape(kind, 0, 0, holdsText(kind) ? { text: op.label } : { label: op.label, ...(op.icon ? { src: iconUrl(op.icon) } : {}) });
            // Placed by the platform: automatic layout may move it until a person does.
            const node: DiagramNode = { ...base, id, label: op.label, placed: 'auto', ...(op.color ? { color: op.color } : {}), ...(op.doc ? { doc: op.doc } : {}), ...labelPatch(op) };
            const area = op.in ? findNode(d, op.in) : undefined;
            if (area && !isContainer(area)) throw new OpError(`${nodeTitle(area)} isn't an area, so nothing can go in it.`);
            const near = op.near ? findNode(d, op.near) : undefined;
            added.push(id);
            if (!near) loose.push({ level, id });
            changes.push(`added ${id} (${op.label})${area ? ` in ${nodeTitle(area)}` : ''}${where}`);
            return place(d, node, near, area);
          }
          case 'updateNode': {
            const n = findNode(d, op.item);
            const patch: Partial<DiagramNode> = {};
            if (op.label !== undefined) {
              // What a note or text item shows is its text; a note made by addNote has no label to keep in step.
              if (holdsText(n.kind)) patch.text = op.label;
              if (!holdsText(n.kind) || n.label !== undefined) patch.label = op.label;
            }
            if (op.color) patch.color = op.color;
            Object.assign(patch, labelPatch(op));
            if (op.kind) {
              if (!KINDS.has(op.kind)) throw new OpError(`Unknown kind "${op.kind}".`);
              patch.kind = op.kind;
            }
            if (op.lifeline !== undefined) {
              if (op.lifeline) patch.lifeline = Math.max(1, op.lifeline);
              else Object.assign(patch, { lifeline: undefined, activationBars: undefined });
            }
            if (op.icon !== undefined && titled(op.kind ?? n.kind)) patch.src = op.icon ? iconUrl(op.icon) : undefined;
            else if (op.icon) {
              const src = iconUrl(op.icon);
              // Isometric icons stand on their tiles in the component's color; other images sit on a tile.
              if (isIsoIcon(src)) {
                // Its box becomes the drawing's, around the same middle.
                const fresh = createImageNode(src, n.label ?? '', n.x + n.w / 2, n.y + n.d / 2);
                Object.assign(patch, { kind: 'image', src, x: fresh.x, y: fresh.y, w: fresh.w, d: fresh.d, h: fresh.h, imageStyle: undefined, color: op.color ?? ISO_ICON_COLOR });
              }
              else Object.assign(patch, { kind: 'image', src, imageStyle: n.imageStyle ?? 'tile' });
            }
            // Without its lifeline a participant's messages have nothing to attach to, so they go with it.
            const heights = messageHeights(d);
            const lost = op.lifeline !== undefined && !op.lifeline ? new Set(d.edges.filter((e) => heights.has(e.id) && (e.from === n.id || e.to === n.id)).map((e) => e.id)) : new Set<string>();
            changes.push(`changed ${n.id} (${Object.keys(patch).join(', ') || 'nothing'})${lost.size ? ` and removed ${lost.size} message(s)` : ''}${where}`);
            return { ...d, nodes: d.nodes.map((x) => (x.id === n.id ? { ...x, ...patch } : x)), edges: d.edges.filter((e) => !lost.has(e.id)) };
          }
          case 'removeNode': {
            const n = findNode(d, op.item);
            const gone = new Set([n.id]);
            const edges = d.edges.filter((e) => !gone.has(e.from) && !gone.has(e.to));
            changes.push(`removed ${n.id} (${nodeTitle(n)}) and ${d.edges.length - edges.length} connection(s)${where}`);
            return { ...d, nodes: d.nodes.filter((x) => x.id !== n.id), edges };
          }
          case 'addEdge': {
            const a = findNode(d, op.from);
            const b = findNode(d, op.to);
            if (a.id === b.id) throw new OpError('A connection needs two different items. For a self call in a sequence, use addMessage.');
            if (isSlide(a) || isSlide(b)) throw new OpError('Slides are regions to present, not things to connect.');
            const edge = { ...createEdge(a.id, b.id, { ...(op.label ? { label: op.label } : {}), ...(op.style ? { lineStyle: op.style } : {}), ...endLabelPatch(op) }), id: freeId(d, `${a.id}-${b.id}`) };
            added.push(edge.id);
            changes.push(`connected ${a.id} → ${b.id}${op.label ? ` "${op.label}"` : ''}${where}`);
            return { ...d, edges: [...d.edges, edge] };
          }
          case 'updateEdge': {
            const [e] = findEdges(d, op.from, op.to);
            const patch: Partial<DiagramEdge> = {};
            if (op.label !== undefined) patch.label = op.label || undefined;
            Object.assign(patch, endLabelPatch(op));
            if (op.style) {
              if (messageHeights(d).has(e.id) && op.style !== (e.lineStyle ?? (e.dashed ? 'dashed' : 'solid'))) {
                fail(`${edgeTitle(e, d.nodes)} is a sequence message: its line comes from its kind (a return is dashed), so its style can't be changed.`);
              }
              patch.lineStyle = op.style;
            }
            changes.push(`changed ${edgeTitle(e, d.nodes)}${where}`);
            return { ...d, edges: d.edges.map((x) => (x.id === e.id ? { ...x, ...patch } : x)) };
          }
          case 'removeEdge': {
            const es = findEdges(d, op.from, op.to);
            const ids = new Set(es.map((e) => e.id));
            changes.push(`removed ${es.map((e) => edgeTitle(e, d.nodes)).join(', ')}${where}`);
            return { ...d, edges: d.edges.filter((e) => !ids.has(e.id)) };
          }
          case 'setDoc': {
            if (!op.item) {
              changes.push('set the diagram overview doc');
              return { ...d, doc: op.markdown || undefined };
            }
            const n = d.nodes.find((x) => x.id === op.item) ?? (d.edges.find((e) => e.id === op.item) ? undefined : findNode(d, op.item));
            if (n) {
              changes.push(`set the doc of ${n.id}${where}`);
              return { ...d, nodes: d.nodes.map((x) => (x.id === n.id ? { ...x, doc: op.markdown || undefined } : x)) };
            }
            changes.push(`set the doc of connection ${op.item}${where}`);
            return { ...d, edges: d.edges.map((e) => (e.id === op.item ? { ...e, doc: op.markdown || undefined } : e)) };
          }
          case 'addDetail': {
            const n = findNode(d, op.item);
            if (n.detail) return d;
            changes.push(`added a detail diagram to ${n.id}${where}`);
            return { ...d, nodes: d.nodes.map((x) => (x.id === n.id ? { ...x, detail: { version: 1, nodes: [], edges: [] } } : x)) };
          }
          case 'addSequence': {
            if (!op.participants?.length) throw new OpError('A sequence needs participants.');
            // New participants go in a row below everything on the level, bottoms lined up.
            const bottom = d.nodes.length ? Math.max(...d.nodes.map((n) => (n.lifeline ? lineTop(n).y + n.lifeline : n.y + n.d))) + 3 : 0;
            const left = d.nodes.length ? Math.min(...d.nodes.map((n) => n.x)) : 0;
            let next = d;
            const ids: string[] = [];
            const joined = new Set<string>();
            let col = -1;
            for (const p of op.participants) {
              col++;
              let existing: DiagramNode | undefined;
              try {
                existing = findNode(next, p.id ?? p.label);
              } catch {
                existing = undefined;
              }
              if (existing) {
                ids.push(existing.id);
                // An item the platform placed joins the row. One a person placed, or one in an area, stays where it is.
                const joins = existing.placed === 'auto' && !existing.lifeline && !containerOf(existing, next.nodes);
                if (joins) joined.add(existing.id);
                const spot = joins ? { x: left + col * COL + 1 - existing.w / 2, y: bottom + 1.5 - existing.d } : {};
                if (!existing.lifeline) next = { ...next, nodes: next.nodes.map((x) => (x.id === existing!.id ? { ...x, ...spot, lifeline: 2 } : x)) };
                continue;
              }
              if (!p.label?.trim()) throw new OpError('Each participant needs a label.');
              const base = p.icon ? createImageNode(iconUrl(p.icon), p.label, 0, 0) : createShape(p.kind ?? 'block', 0, 0, { label: p.label, w: 2.4, d: 1.2, h: 0.4 });
              const id = p.id ?? freeId(next, slug(p.label));
              const node: DiagramNode = {
                ...base,
                id,
                label: p.label,
                x: left + col * COL + 1 - base.w / 2,
                y: bottom + 1.5 - base.d,
                lifeline: 2,
                ...(p.color ? { color: p.color } : {}),
                ...(p.doc ? { doc: p.doc } : {}),
              };
              ids.push(id);
              added.push(id);
              next = { ...next, nodes: [...next.nodes, node] };
            }
            if (joined.size) {
              // Their notes come along, and their old connections' bends no longer apply.
              const edges = next.edges.map((e) => {
                if (!joined.has(e.from) && !joined.has(e.to)) return e;
                const { waypoints: _bends, ...rest } = e;
                return rest;
              });
              next = { ...followPins(d, next), edges };
            }
            const byId = () => new Map(next.nodes.map((n) => [n.id, n]));
            const y0 = nextMessageY(next, ids.map((id) => byId().get(id)!));
            const last = y0 + Math.max(0, (op.messages?.length ?? 0) - 1) * ROW;
            // Lifelines reach the last message first: an anchor can't sit below the end of its line.
            next = { ...next, nodes: next.nodes.map((n) => (ids.includes(n.id) ? reach(n, last) : n)) };
            for (const [i, m] of (op.messages ?? []).entries()) {
              const a = findNode(next, m.from);
              const b = findNode(next, m.to);
              if (!ids.includes(a.id) || !ids.includes(b.id)) throw new OpError(`Message ${i + 1}: ${m.from} → ${m.to} isn't between this sequence's participants.`);
              if (m.kind === 'self' && a.id !== b.id) throw new OpError(`Message ${i + 1}: ${SELF_NEEDS_ONE}`);
              const edge = messageEdge(freeId(next, `${a.id}-${b.id}`), a, b, y0 + i * ROW, m);
              added.push(edge.id);
              next = { ...next, edges: [...next.edges, edge] };
            }
            changes.push(`added a sequence: ${ids.length} participants, ${op.messages?.length ?? 0} messages${where}`);
            // A sequence on its own reads best flat.
            if (d.nodes.every((n) => joined.has(n.id)) && !level.length) {
              changes.push('switched the diagram to the flat view');
              return { ...next, view: '2d' };
            }
            return next;
          }
          case 'addSlide': {
            if (!op.title?.trim()) throw new OpError('A slide needs a title.');
            const items = slideItems(d, op.around);
            const id = op.id ? (d.nodes.some((n) => n.id === op.id) ? fail(`An item with id "${op.id}" already exists.`) : op.id) : freeId(d, `slide-${slug(op.title)}`);
            const slide: DiagramNode = {
              ...createShape('slide', 0, 0),
              id,
              label: op.title,
              ...regionAround(items),
              // It shows exactly these, whatever else its outline happens to cover.
              shows: items.map((n) => n.id),
              ...(op.notes ? { notes: op.notes } : {}),
              // Its docs: the ones given, or else the items it was drawn around that have docs, in the order given.
              docs: op.docs ? op.docs.map((r) => docTarget(d, r)) : items.filter((n) => n.doc?.trim()).map((n) => ({ kind: 'node' as const, id: n.id })),
              ...slideView(op),
            };
            added.push(id);
            slides.push({ level, id, around: items.map((n) => n.id), docs: true, position: op.position, added: true });
            changes.push(`added slide ${id} (${op.title}) around ${items.map((n) => n.id).join(', ')}${where}`);
            return { ...d, nodes: [...d.nodes, slide] };
          }
          case 'updateSlide': {
            const s = findSlide(d, op.slide);
            const patch: Partial<DiagramNode> = { ...slideView(op) };
            if (op.title !== undefined) patch.label = op.title;
            if (op.notes !== undefined) patch.notes = op.notes || undefined;
            if (op.docs !== undefined) patch.docs = op.docs === null ? undefined : op.docs.map((r) => docTarget(d, r));
            const items = op.around ? slideItems(d, op.around) : undefined;
            if (items) Object.assign(patch, regionAround(items), { shows: items.map((n) => n.id) });
            slides.push({ level, id: s.id, around: items?.map((n) => n.id), docs: !!patch.docs?.length, position: op.position });
            changes.push(`changed slide ${s.id} (${[...Object.keys(patch).filter((k) => !['x', 'y', 'w', 'd'].includes(k)), ...(items ? ['around'] : []), ...(op.position ? ['position'] : [])].join(', ') || 'nothing'})${where}`);
            return { ...d, nodes: d.nodes.map((x) => (x.id === s.id ? { ...x, ...patch } : x)) };
          }
          case 'addNote': {
            if (!op.text?.trim()) throw new OpError('A note needs some text.');
            const on = op.on ? findNode(d, op.on) : undefined;
            const id = op.id ? (d.nodes.some((n) => n.id === op.id) ? fail(`An item with id "${op.id}" already exists.`) : op.id) : freeId(d, 'note');
            const shape = createShape('note', 0, 0, { text: op.text });
            const note: DiagramNode = { ...shape, d: noteDepth(shape), id, ...(op.color ? { color: op.color } : {}), ...(on ? { pin: on.id } : {}) };
            added.push(id);
            changes.push(`added a note${on ? ` on ${nodeTitle(on)}` : ''}${where}`);
            if (!on) {
              // On its own: under everything, where it's out of the way.
              const bottom = d.nodes.length ? Math.max(...d.nodes.map((n) => (n.lifeline ? lineTop(n).y + n.lifeline : n.y + n.d))) + 1.5 : 0;
              const left = d.nodes.length ? Math.min(...d.nodes.map((n) => n.x)) : 0;
              return { ...d, nodes: [...d.nodes, { ...note, x: left, y: bottom }] };
            }
            // Beside the item's top-right corner, clear of its label.
            return { ...d, nodes: [...d.nodes, { ...note, x: on.x + on.w + 0.6, y: on.y - 0.4 }] };
          }
          case 'addMessage': {
            const a = findNode(d, op.from);
            const b = findNode(d, op.to);
            if (op.kind === 'self' && a.id !== b.id) fail(SELF_NEEDS_ONE);
            const withLine = (n: DiagramNode) => (n.lifeline ? n : { ...n, lifeline: 2 });
            const y = nextMessageY(d, a.id === b.id ? [withLine(a)] : [withLine(a), withLine(b)]);
            const [la, lb] = [reach(withLine(a), y), reach(withLine(b), y)];
            const edge = messageEdge(freeId(d, `${a.id}-${b.id}`), la, lb, y, op);
            added.push(edge.id);
            changes.push(`added message ${a.id} → ${b.id}${op.label ? ` "${op.label}"` : ''} (${a.id === b.id ? 'self' : (op.kind ?? 'call')})${where}`);
            return {
              ...d,
              nodes: d.nodes.map((n) => (n.id === a.id ? la : n.id === b.id ? lb : n)),
              edges: [...d.edges, edge],
            };
          }
          default:
            throw new OpError(`Unknown op "${(op as { op: string }).op}".`);
        }
      });
    } catch (e) {
      if (e instanceof OpError) throw new OpError(`Change ${i + 1} (${op.op}): ${e.message}`, e.code);
      throw e;
    }
  }
  diagram = await arrange(diagram, touched, loose);
  diagram = finishSlides(diagram, root, slides, changes);
  return { diagram, changes, added };
}

/**
 * Layout after a batch: a level whose items were all placed by the platform
 * is laid out again in full. On a level a person arranged, only new items
 * that weren't put near something move, to sit beside what they connect to:
 * after something that feeds them, or before something they feed.
 */
async function arrange(root: Diagram, touched: Map<string, LevelPath>, loose: { level: LevelPath; id: string }[]): Promise<Diagram> {
  let diagram = root;
  for (const level of touched.values()) {
    const before = levelAt(diagram, level);
    if (!before) continue;
    const settled = await settleLevelAsync(before);
    if (settled !== before) {
      // Slides follow what they showed.
      diagram = withLevel(diagram, level, () => refitSlides(before, settled));
      continue;
    }
    for (const { id } of loose.filter((l) => l.level.join('/') === level.join('/'))) {
      diagram = withLevel(diagram, level, (d) => {
        const n = d.nodes.find((x) => x.id === id);
        // A participant stays put: its messages are measured down its lifeline from where it is.
        if (!n || n.lifeline) return d;
        const into = d.edges.find((e) => e.to === id && e.from !== id);
        const out = d.edges.find((e) => e.from === id && e.to !== id);
        const neighbor = d.nodes.find((x) => x.id === (into ? into.from : out?.to));
        if (!neighbor) return d;
        const area = containerOf(n, d.nodes);
        const rest = { ...d, nodes: d.nodes.filter((x) => x.id !== id) };
        return place(rest, n, neighbor, area, into ? 'right' : 'left');
      });
    }
  }
  return diagram;
}

/**
 * Slides changed in a batch, once everything is placed: drawn around their
 * items where they are now, their docs checked to be on the slide, and put in
 * the presenting order (new ones last unless given a position).
 */
function finishSlides(root: Diagram, original: Diagram, slides: { level: LevelPath; id: string; around?: string[]; docs?: boolean; position?: number; added?: boolean }[], changes: string[]): Diagram {
  if (!slides.length) return root;
  let diagram = root;
  for (const s of slides) {
    diagram = withLevel(diagram, s.level, (d) => {
      const slide = d.nodes.find((n) => n.id === s.id);
      if (!slide) return d;
      let next = slide;
      if (s.around) {
        const items = d.nodes.filter((n) => s.around!.includes(n.id));
        if (items.length) next = { ...slide, ...regionAround(items) };
      }
      if (s.docs && next.docs) {
        const on = slideContents(next, d);
        const off = next.docs.filter((t) => t.kind !== 'diagram' && !(t.kind === 'node' ? on.nodes.some((n) => n.id === t.id) : on.edges.some((e) => e.id === t.id)));
        if (off.length) {
          const name = (t: DocTarget) => (t.kind === 'node' ? nodeTitle(d.nodes.find((n) => n.id === t.id)!) : t.kind === 'edge' ? t.id : 'overview');
          throw new OpError(`Slide ${slide.id} can only walk through what's on it, and ${off.map(name).join(', ')} ${off.length === 1 ? "isn't" : "aren't"}. Add ${off.length === 1 ? 'it' : 'them'} to "around", or leave ${off.length === 1 ? 'it' : 'them'} out of "docs".`);
        }
      }
      return next === slide ? d : { ...d, nodes: d.nodes.map((n) => (n.id === s.id ? next : n)) };
    });
  }
  // The order: what it was, new slides last, then any positions asked for.
  // New slides follow in the order they were added.
  const before = slideOrder(original).map((s) => s.node.id);
  const all = slideOrder(diagram).map((s) => s.node.id);
  const fresh = slides.filter((s) => s.added).map((s) => s.id);
  let ids = [...before.filter((id) => all.includes(id)), ...all.filter((id) => !before.includes(id) && !fresh.includes(id)), ...fresh.filter((id) => all.includes(id))];
  for (const s of slides) {
    if (!s.position) continue;
    const rest = ids.filter((id) => id !== s.id);
    rest.splice(Math.max(0, Math.min(rest.length, Math.round(s.position) - 1)), 0, s.id);
    ids = rest;
    changes.push(`moved slide ${s.id} to position ${ids.indexOf(s.id) + 1}`);
  }
  return withSlideOrder(diagram, ids);
}

function fail(msg: string): never {
  throw new OpError(msg);
}
