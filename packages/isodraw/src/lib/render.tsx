import { BAR, lifelineBars, lineTop } from './lifelines';
import { Fragment, useId, useMemo, type CSSProperties, type MouseEvent as RMouseEvent, type ReactNode } from 'react';
import {
  TILE,
  Projector,
  type Pt,
  center,
  contrastText,
  depthSort,
  footprint,
  isFlat,
  matrixAttr,
  pointsAttr,
  flipTurns,
  readableTurns,
  shade,
  solidFaces,
} from './geometry';
import { depthMap, isContainer } from './containers';
import { ISO_ICON_BOX, imageHref, isIsoIcon, isoIconPlacement, isoIconScale } from './isoIcons';
import { CANVAS_BG, INK, themedDiagram, useTheme } from './theme';
import { pointAlong } from './autoRoute';
import { EDGE_LABEL_FONT, END_LABEL_FONT, END_LABEL_MAX_W, LABEL_FONT, LABEL_LINE, LABEL_LINES, SIDE_LABEL_W, labelFont, labelWrapWidth, pillText, pillWidth, sublabelFont, textWidth, truncate, wrapText } from './text';
import { isSlide } from './slides';
import { NOTE_FOLD, NOTE_FONT, NOTE_PAD, noteDepth, noteLines } from './notes';
import { edgePathD, endMarkerOf, lineStyleOf, polylineLength, resolveEdge, startMarkerOf } from './routing';
import type { Diagram, DiagramEdge, DiagramNode, DocTarget, LineStyle, MarkerKind } from './types';

const CURVED = new Set(['cylinder', 'cone']);
const INSIDE_LABEL_2D = new Set(['block', 'cylinder', 'hexagon']);
const INV_TILE = 1 / TILE;

/**
 * A node's footprint as seen in its upright reading frame: content is rotated
 * about the center and laid out in a `w` × `d` box (swapped for odd turns).
 * `flip` only ever turns 180° (for text, so it keeps its direction); `turn`
 * may also turn 90° (for square logos, so they always face up).
 */
function uprightFrame(node: DiagramNode, proj: Projector, mode: 'flip' | 'turn') {
  const k = mode === 'flip' ? flipTurns(proj) : readableTurns(proj);
  const c = center(node);
  const odd = k % 2 === 1;
  return {
    transform: `rotate(${k * 90} ${c.x * TILE} ${c.y * TILE})`,
    cx: c.x,
    cy: c.y,
    w: odd ? node.d : node.w,
    d: odd ? node.w : node.d,
  };
}

/** Group that maps TILE-scaled ground coordinates onto the ground plane at z. */
function Ground({ proj, z, children }: { proj: Projector; z: number; children: ReactNode }) {
  return (
    <g transform={matrixAttr(proj.groundMatrix(z))}>
      <g transform={`scale(${INV_TILE})`}>{children}</g>
    </g>
  );
}

/** The bold outline around shapes, as on the isometric icons: a dark shade of the shape's own color. */
const OUTLINE_WIDTH = 2.4;
export const outlineColor = (color: string) => shade(color, 0.25);

function SolidFaces({ node, proj }: { node: DiagramNode; proj: Projector }) {
  const curved = CURVED.has(node.kind);
  const faces = solidFaces(node, proj);
  const ink = outlineColor(node.color);
  return (
    <>
      {/* Solids are convex, so their outline is the hull of their faces, drawn under them: the outer half shows. */}
      <polygon
        points={pointsAttr(hull(faces.flatMap((f) => f.points)))}
        fill={ink}
        stroke={ink}
        strokeWidth={OUTLINE_WIDTH}
        strokeLinejoin="round"
      />
      {faces.map((f, i) => {
        const fill = shade(node.color, f.light);
        return (
          <polygon
            key={i}
            points={pointsAttr(f.points)}
            fill={fill}
            stroke={curved ? fill : shade(node.color, f.light * 0.72)}
            strokeWidth={curved ? 0.6 : 1}
            strokeLinejoin="round"
          />
        );
      })}
    </>
  );
}

/** The light outline that keeps dark line-art pictures (AWS resource icons, logos) readable on the dark canvas. */
export const DARK_HALO_ID = 'isd-dark-halo';
export function DarkHaloFilter() {
  return (
    <defs>
      <filter id={DARK_HALO_ID} x="-15%" y="-15%" width="130%" height="130%" colorInterpolationFilters="sRGB">
        <feMorphology in="SourceAlpha" operator="dilate" radius="1.1" result="grown" />
        <feFlood floodColor="#e2e8f0" floodOpacity="0.85" />
        <feComposite in2="grown" operator="in" result="halo" />
        <feMerge>
          <feMergeNode in="halo" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
  );
}

function ImageNode({ node, proj }: { node: DiagramNode; proj: Projector }) {
  const theme = useTheme();
  if (isIsoIcon(node.src)) return <IsoIconNode node={node} proj={proj} />;
  const style = node.imageStyle ?? 'tile';
  const pad = style === 'tile' ? Math.min(node.w, node.d) * 0.12 : 0;
  // Pictures straight on the dark canvas get a light outline; tiles have their own light top.
  const halo = theme === 'dark' && style !== 'tile' ? `url(#${DARK_HALO_ID})` : undefined;
  // Standing: the picture alone, upright on the ground at the node's elevation.
  const stand = standingRect(node, proj);
  if (stand) return <image href={node.src} x={stand.x} y={stand.y} width={stand.w} height={stand.h} preserveAspectRatio="xMidYMid meet" filter={halo} />;
  const top = style === 'tile' ? node.z + node.h : node.z;
  const f = uprightFrame(node, proj, 'turn');
  return (
    <>
      {style === 'tile' && <SolidFaces node={{ ...node, kind: 'block' }} proj={proj} />}
      <Ground proj={proj} z={top}>
        <image
          href={node.src}
          transform={f.transform}
          x={(f.cx - f.w / 2 + pad) * TILE}
          y={(f.cy - f.d / 2 + pad) * TILE}
          width={(f.w - 2 * pad) * TILE}
          height={(f.d - 2 * pad) * TILE}
          preserveAspectRatio="xMidYMid meet"
          filter={halo}
        />
      </Ground>
    </>
  );
}

/** One of IsoDraw's isometric icons, drawn standing on the component's tiles. */
function IsoIconNode({ node, proj }: { node: DiagramNode; proj: Projector }) {
  const theme = useTheme();
  const href = imageHref(node.src, node.color, theme);
  const r = isoIconRect(node, proj);
  if (!r) return null;
  const b = ISO_ICON_BOX;
  // 2D shows the part of the picture with the drawing in it.
  return r.viewBox ? (
    <svg x={r.x} y={r.y} width={r.w} height={r.h} viewBox={r.viewBox} overflow="visible">
      <image href={href} x={b.x} y={b.y} width={b.w} height={b.h} />
    </svg>
  ) : (
    <image href={href} x={r.x} y={r.y} width={r.w} height={r.h} preserveAspectRatio="xMidYMid meet" />
  );
}

/** Where a standing (billboard) picture is drawn in 2.5D, in scene pixels; null for anything else. */
export function standingRect(node: DiagramNode, proj: Projector) {
  if (node.kind !== 'image' || node.imageStyle !== 'standing' || isIsoIcon(node.src) || proj.mode !== '3d') return null;
  const c = center(node);
  const base = proj.project(c.x, c.y, node.z);
  const s = Math.min(node.w, node.d) * TILE;
  return { x: base.x - s / 2, y: base.y - s, w: s, h: s };
}

/** Where an isometric icon component's picture is drawn, in scene pixels. */
export function isoIconRect(node: DiagramNode, proj: Projector) {
  const c = center(node);
  const base = proj.project(c.x, c.y, node.z);
  const r = node.src ? isoIconPlacement(node.src, isoIconScale(node), proj.mode) : null;
  return r && { ...r, x: base.x + r.x, y: base.y + r.y };
}

function Sphere({ node, proj, gradId }: { node: DiagramNode; proj: Projector; gradId: string }) {
  const c = center(node);
  const r = Math.min(node.w, node.d) / 2;
  const p = proj.project(c.x, c.y, node.z + r);
  return (
    <>
      <defs>
        <radialGradient id={gradId} cx="38%" cy="32%" r="70%">
          <stop offset="0%" stopColor={shade(node.color, 1.45)} />
          <stop offset="55%" stopColor={node.color} />
          <stop offset="100%" stopColor={shade(node.color, 0.6)} />
        </radialGradient>
      </defs>
      <polygon points={pointsAttr(footprint(node).map((q) => proj.project(q.x, q.y, node.z)))} fill="#000" opacity={0.1} />
      <circle cx={p.x} cy={p.y} r={r * TILE + OUTLINE_WIDTH / 2} fill={outlineColor(node.color)} />
      <circle cx={p.x} cy={p.y} r={r * TILE} fill={`url(#${gradId})`} />
    </>
  );
}

/** A sticky note: a pale box with a folded corner and wrapped text, flat on the ground. */
function NoteNode({ node, proj }: { node: DiagramNode; proj: Projector }) {
  const theme = useTheme();
  const f = uprightFrame(node, proj, 'flip');
  const fs = (node.fontSize ?? NOTE_FONT) * TILE;
  // The box grows to fit its text if it was left too short.
  const depth = Math.max(f.d, noteDepth({ ...node, w: f.w }));
  const [x0, y0, w, d] = [(f.cx - f.w / 2) * TILE, (f.cy - f.d / 2) * TILE, f.w * TILE, depth * TILE];
  const fold = Math.min(NOTE_FOLD, w / 4);
  const pad = NOTE_PAD;
  const lines = noteLines({ ...node, w: f.w });
  const ink = node.labelColor ?? contrastText(node.color);
  return (
    <Ground proj={proj} z={node.z}>
      <g transform={f.transform}>
        <path
          d={`M${x0},${y0} H${x0 + w - fold} L${x0 + w},${y0 + fold} V${y0 + d} H${x0} Z`}
          fill={node.color}
          fillOpacity={node.opacity ?? (theme === 'dark' ? 0.85 : 0.9)}
          stroke={shade(node.color, 0.75)}
          strokeWidth={1}
          strokeLinejoin="round"
        />
        <path d={`M${x0 + w - fold},${y0} V${y0 + fold} H${x0 + w}`} fill={shade(node.color, 0.82)} stroke={shade(node.color, 0.7)} strokeWidth={1} strokeLinejoin="round" />
        <text x={x0 + pad} y={y0 + pad} fontSize={fs} fill={ink} dominantBaseline="hanging" style={{ userSelect: 'none' }} pointerEvents="none">
          {lines.map((l, i) => (
            <tspan key={i} x={x0 + pad} dy={i === 0 ? 0 : fs * 1.25}>
              {l || ' '}
            </tspan>
          ))}
        </text>
      </g>
    </Ground>
  );
}

/** A frame: a thin outline with a title tab in its top-left corner, nothing filled in. */
function FrameNode({ node, proj }: { node: DiagramNode; proj: Projector }) {
  const theme = useTheme();
  const pts = footprint(node).map((q) => proj.project(q.x, q.y, node.z));
  const f = uprightFrame(node, proj, 'flip');
  const [x0, y0] = [(f.cx - f.w / 2) * TILE, (f.cy - f.d / 2) * TILE];
  const title = node.label ? truncate(node.label, f.w * TILE - 22, 11, 700) : '';
  const tabW = node.label ? Math.min(f.w * TILE - 4, textWidth(title, 11, 700) + 18) : 0;
  return (
    <>
      <polygon
        points={pointsAttr(pts)}
        fill={node.color}
        fillOpacity={node.opacity ?? 0.04}
        stroke={node.color}
        strokeWidth={1.5}
        strokeDasharray={node.dashed ? '6 4' : undefined}
        strokeLinejoin="round"
      />
      {node.label && node.labelPosition === 'floor' && (
        <Ground proj={proj} z={node.z}>
          <g transform={f.transform}>
            <path d={`M${x0},${y0} H${x0 + tabW} V${y0 + 14} L${x0 + tabW - 6},${y0 + 20} H${x0} Z`} fill={node.color} fillOpacity={theme === 'dark' ? 0.9 : 1} />
            <text x={x0 + 8} y={y0 + 10} fontSize={11} fontWeight={700} dominantBaseline="central" fill={node.labelColor ?? contrastText(node.color)} style={{ userSelect: 'none' }} pointerEvents="none">
              {title}
            </text>
          </g>
        </Ground>
      )}
    </>
  );
}

/** A slide's region: a dashed outline with a faint fill, only ever drawn by the editor (and the palette). */
export function SlideOutline({ node, proj, selected }: { node: DiagramNode; proj: Projector; selected?: boolean }) {
  const pts = footprint(node).map((q) => proj.project(q.x, q.y, node.z));
  return (
    <polygon
      points={pointsAttr(pts)}
      fill={node.color}
      fillOpacity={0.03}
      stroke={node.color}
      strokeOpacity={selected ? 1 : 0.7}
      strokeWidth={selected ? 2 : 1.5}
      strokeDasharray="10 6"
      strokeLinejoin="round"
      vectorEffect="non-scaling-stroke"
    />
  );
}

function TextNode({ node, proj }: { node: DiagramNode; proj: Projector }) {
  const c = center(node);
  const fs = (node.fontSize ?? 0.7) * TILE;
  const lines = (node.text ?? '').split('\n');
  return (
    <Ground proj={proj} z={node.z}>
      <text
        transform={uprightFrame(node, proj, 'flip').transform}
        x={c.x * TILE}
        y={c.y * TILE - ((lines.length - 1) * fs * 1.2) / 2}
        fontSize={fs}
        fill={node.color}
        textAnchor="middle"
        dominantBaseline="central"
        fontWeight={600}
        style={{ userSelect: 'none' }}
      >
        {lines.map((l, i) => (
          <tspan key={i} x={c.x * TILE} dy={i === 0 ? 0 : fs * 1.2}>
            {l || ' '}
          </tspan>
        ))}
      </text>
    </Ground>
  );
}

/** A node's lifeline: a dashed line hanging below it, with activation bars from its messages. */
function Lifeline({ node, diagram, proj }: { node: DiagramNode; diagram: Diagram; proj: Projector }) {
  const theme = useTheme();
  const top = lineTop(node);
  const len = node.lifeline ?? 0;
  const ink = node.lifelineColor ?? (theme === 'dark' ? '#64748b' : '#94a3b8');
  const style = node.lifelineStyle ?? 'dashed';
  // Index each bar before drawing deeper ones on top, so data-bar names the bar the canvas edits.
  const bars = lifelineBars(diagram, node)
    .map((b, i) => ({ ...b, i }))
    .sort((a, b) => a.depth - b.depth);
  // data-lifeline: pressing on the line draws a message from that point (IsoCanvas).
  return (
    <g data-node-id={node.id} data-lifeline={node.id}>
      <Ground proj={proj} z={node.z}>
        {/* A wide invisible stroke, so the line can be clicked and connected to. */}
        <line x1={top.x * TILE} y1={top.y * TILE} x2={top.x * TILE} y2={(top.y + len) * TILE} stroke="transparent" strokeWidth={TILE * 0.9} />
        <line
          x1={top.x * TILE}
          y1={top.y * TILE}
          x2={top.x * TILE}
          y2={(top.y + len) * TILE}
          stroke={ink}
          strokeWidth={1.4}
          strokeDasharray={style === 'dashed' ? '6 5' : style === 'dotted' ? '0.5 4' : undefined}
          strokeLinecap={style === 'dotted' ? 'round' : undefined}
          vectorEffect="non-scaling-stroke"
        />
        {bars.map((b) => (
          <rect
            key={b.i}
            data-bar={`${node.id}:${b.i}`}
            x={(top.x - BAR / 2 + b.depth * (BAR / 2)) * TILE}
            y={(top.y + b.from - 0.3) * TILE}
            width={BAR * TILE}
            height={(b.to - b.from + 0.6) * TILE}
            rx={3}
            fill={theme === 'dark' ? shade(node.color, 0.45) : shade(node.color, 1.75)}
            stroke={shade(node.color, theme === 'dark' ? 1.2 : 0.75)}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </Ground>
    </g>
  );
}

/** Scene-space anchor below a node for its label. */
export function labelAnchor(node: DiagramNode, proj: Projector): Pt {
  const c = center(node);
  // In 2D an isometric icon's picture can reach past its footprint: go under the picture.
  const iso = node.kind === 'image' && isIsoIcon(node.src) && proj.mode === '2d' ? isoIconRect(node, proj) : null;
  if (iso) return { x: iso.x + iso.w / 2, y: iso.y + iso.h + 14 };
  if (node.kind === 'image' && node.imageStyle === 'standing' && !isIsoIcon(node.src) && proj.mode === '3d') {
    const p = proj.project(c.x, c.y, node.z);
    return { x: p.x, y: p.y + 16 };
  }
  const pts = footprint(node).map((q) => proj.project(q.x, q.y, node.z));
  const maxY = Math.max(...pts.map((p) => p.y));
  return { x: proj.project(c.x, c.y, node.z).x, y: maxY + 15 };
}

/** How wide an item is drawn on screen, which sets how wide its label may wrap. */
function itemWidthPx(node: DiagramNode, proj: Projector): number {
  const iso = node.kind === 'image' && isIsoIcon(node.src) ? isoIconRect(node, proj) : null;
  if (iso) return iso.w;
  const xs = footprint(node).map((q) => proj.project(q.x, q.y, node.z).x);
  return Math.max(...xs) - Math.min(...xs);
}

/** The screen box of what's drawn for an item: its footprint, its height, and a picture that reaches past them. */
export function itemScreenBox(node: DiagramNode, proj: Projector): { x0: number; y0: number; x1: number; y1: number } {
  const top = node.z + (isFlat(node) ? 0 : node.kind === 'sphere' ? Math.min(node.w, node.d) : node.h);
  const pts: Pt[] = [];
  for (const q of footprint(node)) pts.push(proj.project(q.x, q.y, node.z), proj.project(q.x, q.y, top));
  const pic = node.kind === 'image' && isIsoIcon(node.src) ? isoIconRect(node, proj) : standingRect(node, proj);
  if (pic) pts.push({ x: pic.x, y: pic.y }, { x: pic.x + pic.w, y: pic.y + pic.h });
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

export interface NodeLabelLayout {
  lines: string[];
  /** The second, quieter line, cut to fit. */
  sub?: string;
  /** Where the lines are anchored (x, by `anchor`) and the first line's baseline (y). */
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
  /** Drawn on the shape's face (2D solids) in the shape's contrast ink, rather than with a halo beside it. */
  inside: boolean;
  /** The widest line, in px. */
  width: number;
  font: number;
  line: number;
  subFont: number;
  /** Everything the label covers, in scene px. */
  box: { x: number; y: number; w: number; h: number };
}

/** A label's lines laid out from the top of the block. */
function labelBlock(lines: string[], sub: string | undefined, font: number, x: number, top: number, anchor: NodeLabelLayout['anchor'], inside: boolean): NodeLabelLayout {
  const line = (font * LABEL_LINE) / LABEL_FONT;
  const subFont = sublabelFont(font);
  const width = Math.max(...lines.map((l) => textWidth(l, font)), sub ? textWidth(sub, subFont, 500) : 0);
  const h = lines.length * line + (sub ? (subFont * LABEL_LINE) / LABEL_FONT : 0);
  const bx = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width : x;
  return { lines, sub, x, y: top + 0.8 * line, anchor, inside, width, font, line, subFont, box: { x: bx, y: top, w: width, h } };
}

/**
 * Where and in how many lines an item's label is drawn: wrapped to about the
 * item's width, three lines at most, ending in an ellipsis if it's longer,
 * with its sublabel under it. It sits where `labelPosition` says; unset, 2D
 * solids carry it on their face when it fits there, and everything else below.
 */
export function nodeLabelLayout(node: DiagramNode, proj: Projector): NodeLabelLayout | null {
  if (!node.label || node.kind === 'text' || node.kind === 'note' || node.kind === 'frame' || node.kind === 'area' || node.kind === 'slide') return null;
  const pos = AREA_ONLY.has(node.labelPosition!) ? undefined : node.labelPosition;
  if (pos === 'hidden') return null;
  const font = labelFont(node.labelSize);
  const subFont = sublabelFont(font);
  const subLine = (subFont * LABEL_LINE) / LABEL_FONT;
  const line = (font * LABEL_LINE) / LABEL_FONT;
  const sublabel = node.sublabel?.trim() || undefined;
  if ((!pos || pos === 'inside') && proj.mode === '2d' && INSIDE_LABEL_2D.has(node.kind)) {
    const pts = footprint(node).map((q) => proj.project(q.x, q.y));
    const fw = Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x));
    const fh = Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y));
    // A round face has less room than its box.
    const room = node.kind === 'block' ? 0.86 : 0.7;
    const sub = sublabel && fh * room >= line + subLine ? truncate(sublabel, fw * room, subFont, 500) : undefined;
    const fitLines = Math.max(1, Math.floor((fh * room - (sub ? subLine : 0)) / line));
    const lines = wrapText(node.label, fw * room, font, Math.min(LABEL_LINES, fitLines));
    const cut = lines.some((l) => l.endsWith('…') && !node.label!.endsWith('…'));
    if (pos === 'inside' || (!cut && (sub || !sublabel))) {
      const c = proj.project(center(node).x, center(node).y);
      const h = lines.length * line + (sub ? subLine : 0);
      return labelBlock(lines, sub, font, c.x, c.y - h / 2, 'middle', true);
    }
  }
  const box = itemScreenBox(node, proj);
  if (pos === 'left' || pos === 'right') {
    const max = (SIDE_LABEL_W * font) / LABEL_FONT;
    const lines = wrapText(node.label, max, font, LABEL_LINES);
    const sub = sublabel && truncate(sublabel, max, subFont, 500);
    const h = lines.length * line + (sub ? subLine : 0);
    const midY = (box.y0 + box.y1) / 2;
    return pos === 'left' ? labelBlock(lines, sub, font, box.x0 - 8, midY - h / 2, 'end', false) : labelBlock(lines, sub, font, box.x1 + 8, midY - h / 2, 'start', false);
  }
  const wrap = labelWrapWidth(itemWidthPx(node, proj), font);
  const lines = wrapText(node.label, wrap, font, LABEL_LINES);
  const sub = sublabel && truncate(sublabel, wrap, subFont, 500);
  const h = lines.length * line + (sub ? subLine : 0);
  if (pos === 'inside') return labelBlock(lines, sub, font, (box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2 - h / 2, 'middle', false);
  if (pos === 'above') return labelBlock(lines, sub, font, (box.x0 + box.x1) / 2, box.y0 - 6 - h, 'middle', false);
  const a = labelAnchor(node, proj);
  return labelBlock(lines, sub, font, a.x, a.y - 0.8 * LABEL_LINE, 'middle', false);
}

type Box = { x: number; y: number; w: number; h: number };
const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const grow = (b: Box, m: number): Box => ({ x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m });

/**
 * Every component's label, laid out so none draws over another: labels whose
 * position was chosen stay where they are, and an automatic label that would
 * land on an earlier one moves above its item, beside it, or below the label
 * in its way, whichever covers the least (labels first, then other items).
 * Older items keep their spots; the newer one moves.
 */
export function labelLayouts(nodes: DiagramNode[], proj: Projector): Map<string, NodeLabelLayout> {
  const out = new Map<string, NodeLabelLayout>();
  const taken: Box[] = [];
  const auto: [DiagramNode, NodeLabelLayout][] = [];
  for (const n of nodes) {
    if (isSlide(n)) continue;
    const l = nodeLabelLayout(n, proj);
    if (!l) continue;
    if (l.inside || (n.labelPosition && !AREA_ONLY.has(n.labelPosition))) {
      out.set(n.id, l);
      if (!l.inside) taken.push(l.box);
    } else auto.push([n, l]);
  }
  if (!auto.length) return out;
  const items = nodes
    .filter((n) => !isSlide(n) && !isContainer(n) && n.kind !== 'text' && n.kind !== 'note' && n.kind !== 'frame')
    .map((n) => {
      const b = itemScreenBox(n, proj);
      return { id: n.id, box: { x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 } };
    });
  for (const [n, base] of auto) {
    const onLabels = (l: NodeLabelLayout) => taken.reduce((sum, b) => sum + overlap(grow(l.box, 2), b), 0);
    let pick = base;
    if (onLabels(base) > 0) {
      const onItems = (l: NodeLabelLayout) => items.reduce((sum, it) => sum + (it.id === n.id ? 0 : overlap(l.box, it.box)), 0);
      // Below the labels in its way, as a second row.
      const inWay = taken.filter((b) => overlap(grow(base.box, 2), b) > 0);
      const dy = Math.max(...inWay.map((b) => b.y + b.h)) + 3 - base.box.y;
      const lower = { ...base, y: base.y + dy, box: { ...base.box, y: base.box.y + dy } };
      const candidates = [base, ...(['above', 'right', 'left'] as const).map((p) => nodeLabelLayout({ ...n, labelPosition: p }, proj)!), lower];
      let best = Infinity;
      for (const c of candidates) {
        const score = onLabels(c) * 10 + onItems(c);
        if (score < best - 0.5) [best, pick] = [score, c];
      }
    }
    out.set(n.id, pick);
    taken.push(pick.box);
  }
  return out;
}

const AREA_ONLY = new Set(['top-left', 'top', 'floor']);

/** Where a horizontal line at screen height `y` crosses a convex polygon. */
function spanAt(poly: Pt[], y: number): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if ((a.y - y) * (b.y - y) > 0) continue;
    if (a.y === b.y) {
      lo = Math.min(lo, a.x, b.x);
      hi = Math.max(hi, a.x, b.x);
      continue;
    }
    const x = a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x);
    lo = Math.min(lo, x);
    hi = Math.max(hi, x);
  }
  return lo <= hi ? [lo, hi] : null;
}

export interface AreaLabelLayout {
  /** The title as drawn, cut to fit. */
  text: string;
  font: number;
  /** Left edge of the title (after the icon) and its middle line. */
  x: number;
  y: number;
  icon?: { x: number; y: number; size: number };
  /** Outside the area, above its top edge (drawn with a halo). */
  outside: boolean;
  /** Everything the label covers, in scene px (a frame's tab included). */
  box: { x: number; y: number; w: number; h: number };
}

/**
 * An area's or frame's title, standing upright: in the first spot from the
 * top of its outline where it fits, at the left ('top-left', the default) or
 * centered ('top'), or outside above the top edge ('above'). An icon (`src`)
 * goes before it. If it fits nowhere in the top part, it's cut where there's
 * the most room. Frames draw it on a tab.
 */
export function areaLabelLayout(node: DiagramNode, proj: Projector): AreaLabelLayout | null {
  if (!node.label || (node.kind !== 'area' && node.kind !== 'frame')) return null;
  const pos = node.labelPosition;
  if (pos === 'hidden' || pos === 'floor') return null;
  const tab = node.kind === 'frame';
  const font = ((tab ? 11 : 13) * labelFont(node.labelSize)) / LABEL_FONT;
  const iconSize = node.src ? Math.round(font * 1.4) : 0;
  const gap = node.src ? 5 : 0;
  const tabPad = tab ? 8 : 0;
  const boxH = Math.max(font * 1.3, iconSize) + (tab ? 6 : 0);
  const fits = (text: string) => iconSize + gap + textWidth(text, font, 700) + 2 * tabPad;
  const poly = footprint(node).map((q) => proj.project(q.x, q.y, node.z));
  const ys = poly.map((p) => p.y);
  const ymin = Math.min(...ys);
  const ymax = Math.max(...ys);
  const make = (text: string, left: number, top: number, outside: boolean): AreaLabelLayout => {
    const w = fits(text);
    const midY = top + boxH / 2;
    return {
      text,
      font,
      x: left + tabPad + iconSize + gap,
      y: midY,
      icon: node.src ? { x: left + tabPad, y: midY - iconSize / 2, size: iconSize } : undefined,
      outside,
      box: { x: left, y: top, w, h: boxH },
    };
  };
  const need = fits(node.label);
  if (pos === 'above') {
    // Over a top edge, from its left end; over a top corner (2.5D), centered on it.
    const tops = poly.filter((p) => p.y < ymin + 1).map((p) => p.x);
    const [l, r] = [Math.min(...tops), Math.max(...tops)];
    const xs = poly.map((p) => p.x);
    const max = Math.max(SIDE_LABEL_W, Math.max(...xs) - Math.min(...xs));
    const text = need > max ? truncate(node.label, max - (need - textWidth(node.label, font, 700)), font, 700) : node.label;
    const w = fits(text);
    return make(text, r - l > 20 ? l : l - w / 2, ymin - 5 - boxH, true);
  }
  const pad = tab ? 1 : 7;
  const limit = ymin + Math.max(boxH + pad, (ymax - ymin) * 0.45);
  let best: { lo: number; hi: number; top: number } | null = null;
  for (let top = ymin + pad; top + boxH <= Math.max(limit, ymin + pad + boxH); top += 2) {
    const a = spanAt(poly, top);
    const b = spanAt(poly, top + boxH);
    if (!a || !b) continue;
    const lo = Math.max(a[0], b[0]) + pad;
    const hi = Math.min(a[1], b[1]) - pad;
    if (!best || hi - lo > best.hi - best.lo) best = { lo, hi, top };
    if (hi - lo >= need) return make(node.label, pos === 'top' ? (lo + hi) / 2 - need / 2 : lo, top, false);
    if (top + boxH > limit) break;
  }
  if (!best) return null;
  const room = best.hi - best.lo - (need - textWidth(node.label, font, 700));
  const text = truncate(node.label, Math.max(font, room), font, 700);
  const w = fits(text);
  return make(text, pos === 'top' ? (best.lo + best.hi) / 2 - w / 2 : best.lo, best.top, false);
}

function AreaLabel({ node, proj }: { node: DiagramNode; proj: Projector }) {
  const theme = useTheme();
  const l = areaLabelLayout(node, proj);
  if (!l) return null;
  const tab = node.kind === 'frame';
  const ink = node.labelColor ?? (tab ? contrastText(node.color) : shade(node.color, theme === 'dark' ? 1.5 : 0.6));
  const halo = l.outside && !tab ? { stroke: INK[theme].halo, strokeWidth: 3, strokeLinejoin: 'round' as const, paintOrder: 'stroke' } : {};
  // A picture that isn't an isometric icon is drawn as is: a provider's own icon.
  const href = node.src ? imageHref(node.src, isIsoIcon(node.src) ? node.color : undefined, theme) : '';
  return (
    <g data-label-of={node.id} pointerEvents="none" style={{ userSelect: 'none' }}>
      {tab && (
        <path
          d={`M${l.box.x},${l.box.y} H${l.box.x + l.box.w} V${l.box.y + l.box.h - 6} L${l.box.x + l.box.w - 6},${l.box.y + l.box.h} H${l.box.x} Z`}
          fill={node.color}
          fillOpacity={theme === 'dark' ? 0.9 : 1}
        />
      )}
      {l.icon && <image href={href} x={l.icon.x} y={l.icon.y} width={l.icon.size} height={l.icon.size} preserveAspectRatio="xMidYMid meet" />}
      <text x={l.x} y={l.y} fontSize={l.font} fontWeight={700} dominantBaseline="central" fill={ink} {...halo}>
        {l.text !== node.label && <title>{node.label}</title>}
        {l.text}
      </text>
    </g>
  );
}

function Label({ node, proj, layout }: { node: DiagramNode; proj: Projector; layout?: NodeLabelLayout | null }) {
  const theme = useTheme();
  // Text and notes carry their own text.
  if (!node.label || node.kind === 'text' || node.kind === 'note' || node.labelPosition === 'hidden') return null;
  if (node.kind === 'frame') return node.labelPosition === 'floor' ? null : <AreaLabel node={node} proj={proj} />;
  if (node.kind === 'area' && node.labelPosition !== 'floor') return <AreaLabel node={node} proj={proj} />;
  if (node.kind === 'area') {
    // Painted on the ground inside the (upright) top-left corner, like a floor marking, cut to the area's width.
    const f = uprightFrame(node, proj, 'flip');
    const size = (13 * labelFont(node.labelSize)) / LABEL_FONT;
    const shown = truncate(node.label, Math.max(TILE, (f.w - 0.6) * TILE), size, 700);
    return (
      <Ground proj={proj} z={node.z}>
        <text
          data-label-of={node.id}
          transform={f.transform}
          x={(f.cx - f.w / 2 + 0.3) * TILE}
          y={(f.cy - f.d / 2 + 0.3) * TILE}
          fontSize={size}
          fontWeight={700}
          dominantBaseline="hanging"
          fill={node.labelColor ?? shade(node.color, theme === 'dark' ? 1.5 : 0.6)}
          style={{ userSelect: 'none' }} pointerEvents="none"
        >
          {shown !== node.label && <title>{node.label}</title>}
          {shown}
        </text>
      </Ground>
    );
  }
  const l = layout === undefined ? nodeLabelLayout(node, proj) : layout;
  if (!l) return null;
  const sublabel = node.sublabel?.trim();
  const cut = l.lines.join(' ') !== node.label.replace(/\s+/g, ' ') || (!!sublabel && l.sub !== sublabel);
  const ink = node.labelColor ?? (l.inside ? contrastText(node.color) : INK[theme].text);
  return (
    <text
      data-label-of={node.id}
      x={l.x}
      y={l.y}
      fontSize={l.font}
      fontWeight={600}
      textAnchor={l.anchor}
      fill={ink}
      {...(l.inside ? {} : { stroke: INK[theme].halo, strokeWidth: 3, strokeLinejoin: 'round' as const, paintOrder: 'stroke' })}
      style={{ userSelect: 'none' }}
      pointerEvents="none"
    >
      {cut && <title>{sublabel ? `${node.label}\n${sublabel}` : node.label}</title>}
      {l.lines.map((line, i) => (
        <tspan key={i} x={l.x} dy={i === 0 ? 0 : l.line}>
          {line}
        </tspan>
      ))}
      {l.sub && (
        <tspan x={l.x} dy={l.lines.length ? (l.subFont * LABEL_LINE) / LABEL_FONT : 0} fontSize={l.subFont} fontWeight={500} fillOpacity={0.72}>
          {l.sub}
        </tspan>
      )}
    </text>
  );
}

export function NodeShape({ node, proj, idPrefix }: { node: DiagramNode; proj: Projector; idPrefix: string }) {
  let body: ReactNode;
  switch (node.kind) {
    case 'area':
    case 'circleArea': {
      const pts = footprint(node).map((q) => proj.project(q.x, q.y, node.z));
      body = (
        <polygon
          points={pointsAttr(pts)}
          fill={node.color}
          fillOpacity={node.opacity ?? 0.18}
          stroke={node.color}
          strokeWidth={1.5}
          strokeDasharray={node.dashed ? '6 4' : undefined}
          strokeLinejoin="round"
        />
      );
      break;
    }
    case 'text':
      body = <TextNode node={node} proj={proj} />;
      break;
    case 'note':
      body = <NoteNode node={node} proj={proj} />;
      break;
    case 'frame':
      body = <FrameNode node={node} proj={proj} />;
      break;
    case 'slide':
      body = <SlideOutline node={node} proj={proj} />;
      break;
    case 'sphere':
      body = <Sphere node={node} proj={proj} gradId={`${idPrefix}-sph-${node.id}`} />;
      break;
    case 'image':
      body = <ImageNode node={node} proj={proj} />;
      break;
    default:
      body = <SolidFaces node={node} proj={proj} />;
  }
  const isArea = node.kind === 'area' || node.kind === 'circleArea' || node.kind === 'frame' || node.kind === 'note' || node.kind === 'slide';
  return (
    <g data-node-id={node.id} opacity={isArea ? undefined : node.opacity ?? 1}>
      {body}
    </g>
  );
}

// ---------- edges ----------

export const midpoint = (pts: Pt[]): Pt => pointAlong(pts, 0.5);

/** Where a connection's label (and its doc badge) sits on its drawn line. */
export const labelPoint = (edge: DiagramEdge, screen: Pt[]): Pt => {
  const f = frameAlong(screen, edge.labelT ?? 0.5);
  const off = edge.labelOffset ?? 0;
  return { x: f.p.x + f.n.x * off, y: f.p.y + f.n.y * off };
};

/**
 * The point a fraction `t` of the way along a polyline (by length), and the
 * unit normal of the stretch it's on: to the right of the direction of travel
 * on screen (below a line drawn left to right).
 */
export function frameAlong(pts: Pt[], t: number): { p: Pt; n: Pt; length: number } {
  const lens = pts.slice(1).map((q, i) => Math.hypot(q.x - pts[i].x, q.y - pts[i].y));
  const length = lens.reduce((a, b) => a + b, 0);
  let left = length * Math.min(1, Math.max(0, t));
  for (let i = 0; i < lens.length; i++) {
    if (lens[i] > 0 && (left <= lens[i] || i === lens.length - 1)) {
      const a = pts[i];
      const b = pts[i + 1];
      const k = Math.min(1, left / lens[i]);
      const ux = (b.x - a.x) / lens[i];
      const uy = (b.y - a.y) / lens[i];
      return { p: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }, n: { x: -uy, y: ux }, length };
    }
    left -= lens[i];
  }
  return { p: pts[0] ?? { x: 0, y: 0 }, n: { x: 0, y: 1 }, length };
}

/** The nearest spot on a polyline to `p`: how far along it (0..1 by length) and how far off it, signed as `frameAlong`'s normal. */
export function nearestAlong(pts: Pt[], p: Pt): { t: number; off: number } {
  const lens = pts.slice(1).map((q, i) => Math.hypot(q.x - pts[i].x, q.y - pts[i].y));
  const total = lens.reduce((a, b) => a + b, 0) || 1;
  let best = { d: Infinity, t: 0.5, off: 0 };
  let walked = 0;
  for (let i = 0; i < lens.length; i++) {
    const a = pts[i];
    const len = lens[i];
    if (len > 0) {
      const ux = (pts[i + 1].x - a.x) / len;
      const uy = (pts[i + 1].y - a.y) / len;
      const k = Math.max(0, Math.min(len, (p.x - a.x) * ux + (p.y - a.y) * uy));
      const qx = a.x + ux * k;
      const qy = a.y + uy * k;
      const d = Math.hypot(p.x - qx, p.y - qy);
      if (d < best.d) best = { d, t: (walked + k) / total, off: (p.x - qx) * -uy + (p.y - qy) * ux };
    }
    walked += len;
  }
  return { t: best.t, off: best.off };
}

/** How text beside a line is anchored so it reads outward from `dir` (the side it's on). */
function besideText(dir: Pt): { textAnchor: 'start' | 'middle' | 'end'; dy: number } {
  if (dir.x > 0.5) return { textAnchor: 'start', dy: 0 };
  if (dir.x < -0.5) return { textAnchor: 'end', dy: 0 };
  return { textAnchor: 'middle', dy: dir.y > 0 ? 5 : -5 };
}

/** Scene-space geometry of an edge: path data, projected points and length. */
/** Convex hull of screen points (monotone chain), for outlining a solid. */
function hull(pts: Pt[]): Pt[] {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: Pt[]) => {
    const out: Pt[] = [];
    for (const q of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half([...p].reverse())];
}

/** An outline drawn over a node or connection, e.g. while a doc mention of it is hovered. */
export function TargetHighlight({ target, diagram, proj }: { target: DocTarget; diagram: Diagram; proj: Projector }) {
  const stroke = { stroke: '#2563eb', strokeLinejoin: 'round' as const, pointerEvents: 'none' as const, vectorEffect: 'non-scaling-stroke' as const };
  if (target.kind === 'node') {
    const n = diagram.nodes.find((x) => x.id === target.id);
    if (!n) return null;
    const flat = isFlat(n);
    const base = footprint(n).map((q) => proj.project(q.x, q.y, n.z));
    const stand = standingRect(n, proj);
    const pts = stand
      ? [{ x: stand.x, y: stand.y }, { x: stand.x + stand.w, y: stand.y }, { x: stand.x + stand.w, y: stand.y + stand.h }, { x: stand.x, y: stand.y + stand.h }]
      : flat ? base : hull([...base, ...footprint(n).map((q) => proj.project(q.x, q.y, n.z + n.h))]);
    return (
      <polygon
        className="isd-target-highlight"
        points={pointsAttr(pts)}
        fill="rgba(37,99,235,0.14)"
        strokeWidth={2.5}
        {...stroke}
      />
    );
  }
  if (target.kind === 'edge') {
    const e = diagram.edges.find((x) => x.id === target.id);
    const a = e && diagram.nodes.find((n) => n.id === e.from);
    const b = e && diagram.nodes.find((n) => n.id === e.to);
    if (!e || !a || !b) return null;
    const { d } = edgeGeometry(e, a, b, proj);
    return (
      <g className="isd-target-highlight">
        <path d={d} fill="none" strokeOpacity={0.3} strokeWidth={10} strokeLinecap="round" {...stroke} />
        <path d={d} fill="none" strokeWidth={2.5} strokeLinecap="round" {...stroke} />
      </g>
    );
  }
  return null;
}

export function edgeGeometry(edge: DiagramEdge, a: DiagramNode, b: DiagramNode, proj: Projector) {
  const r = resolveEdge(edge, a, b);
  const screen = r.pts.map((p, i) => proj.project(p.x, p.y, r.zs[i]));
  const d = edgePathD(r, edge.routing, edge.rounded ?? false, proj);
  return { r, screen, d, length: polylineLength(screen) };
}

function Marker({ id, kind, color, width = 2 }: { id: string; kind: MarkerKind; color: string; width?: number }) {
  if (kind === 'none') return null;
  // Heads grow with the line, but less than in step past normal widths, so a thick line doesn't get a huge arrow.
  const size = width <= 2.5 ? undefined : 12.5 + (width - 2.5) * 1.6;
  const common = size
    ? { id, viewBox: '0 0 10 10', markerWidth: size, markerHeight: size, markerUnits: 'userSpaceOnUse' as const, orient: 'auto-start-reverse' }
    : { id, viewBox: '0 0 10 10', markerWidth: 5, markerHeight: 5, orient: 'auto-start-reverse' };
  switch (kind) {
    case 'open':
      return (
        <marker {...common} refX="8.5" refY="5">
          <path d="M1.5,1.5 L8.5,5 L1.5,8.5" fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
        </marker>
      );
    case 'circle':
      return (
        <marker {...common} refX="5" refY="5">
          <circle cx="5" cy="5" r="3.6" fill={color} />
        </marker>
      );
    case 'diamond':
      return (
        <marker {...common} refX="9" refY="5">
          <path d="M1,5 L5,1.5 L9,5 L5,8.5 z" fill={color} />
        </marker>
      );
    default:
      return (
        <marker {...common} refX="8" refY="5">
          <path d="M0,0 L10,5 L0,10 z" fill={color} />
        </marker>
      );
  }
}

function dashFor(style: LineStyle, w: number): string | undefined {
  if (style === 'dashed') return `${w * 3} ${w * 2.5}`;
  if (style === 'dotted') return `0.01 ${w * 2.2}`;
  return undefined;
}

/**
 * Edge animations are CSS keyframes on paint-only properties (dash offset and
 * opacity). SMIL moved elements every frame, which made Chrome re-run hover
 * detection and flicker the cursor. The keyframes live in a <style> inside
 * the scene, so exported SVGs still animate.
 */
export const EDGE_KEYFRAMES = `
@keyframes isd-dash { from { stroke-dashoffset: var(--isd-from); } to { stroke-dashoffset: var(--isd-to); } }
@keyframes isd-glow { 0%, 100% { stroke-opacity: 0.04; } 50% { stroke-opacity: 0.35; } }
@media (prefers-reduced-motion: reduce) { .isd-anim { animation: none !important; } }
`;

/** Slide a dash pattern along its path from one offset to another, forever. */
function dashMotion(from: number, to: number, seconds: number): CSSProperties {
  return {
    animation: `isd-dash ${seconds.toFixed(2)}s linear infinite`,
    ['--isd-from' as string]: `${from.toFixed(2)}px`,
    ['--isd-to' as string]: `${to.toFixed(2)}px`,
  };
}

/** Animated overlays for an edge. */
function EdgeAnimationLayer({ edge, d, length }: { edge: DiagramEdge; d: string; length: number }) {
  const theme = useTheme();
  const anim = edge.animation ?? 'none';
  const w = edge.width;
  const speed = Math.max(0.1, edge.animationSpeed ?? 1);
  const pxPerSec = 80 * speed;
  const dir = edge.animationDirection ?? 'forward';
  const color = edge.animationColor ?? shade(edge.color, 1.55);
  const len = Math.max(1, length);

  if (anim === 'packets') {
    // Each packet is a zero-length dash with a round cap; the gap spaces them evenly.
    const n = Math.max(1, Math.min(6, Math.round(len / 130)));
    const gap = len / n;
    const dur = Math.max(0.6 / n, gap / pxPerSec);
    const r = w + 1.6;
    const lanes: ('forward' | 'reverse')[] = dir === 'both' ? ['forward', 'reverse'] : [dir === 'reverse' ? 'reverse' : 'forward'];
    return (
      <g pointerEvents="none">
        {lanes.map((lane) => {
          const phase = lane === 'reverse' && dir === 'both' ? gap / 2 : 0;
          const motion = lane === 'reverse' ? dashMotion(phase - gap, phase, dur) : dashMotion(phase, phase - gap, dur);
          const fill = lane === 'reverse' && dir === 'both' ? shade(edge.color, 0.7) : color;
          const dash = `0.01 ${(gap - 0.01).toFixed(2)}`;
          return (
            <g key={lane}>
              <path className="isd-anim" d={d} fill="none" stroke={INK[theme].halo} strokeWidth={2 * r + 2.4} strokeLinecap="round" strokeDasharray={dash} style={motion} />
              <path className="isd-anim" d={d} fill="none" stroke={fill} strokeWidth={2 * r} strokeLinecap="round" strokeDasharray={dash} style={motion} />
            </g>
          );
        })}
      </g>
    );
  }
  if (anim === 'pulse') {
    const seg = Math.min(70, Math.max(16, len * 0.25));
    const dur = Math.max(0.6, (len + seg) / pxPerSec);
    const sweeps: ('forward' | 'reverse')[] = dir === 'both' ? ['forward', 'reverse'] : [dir === 'reverse' ? 'reverse' : 'forward'];
    return (
      <g pointerEvents="none">
        {sweeps.map((sw) => (
          <path
            key={sw}
            className="isd-anim"
            d={d}
            fill="none"
            stroke={color}
            strokeWidth={w + 2.5}
            strokeLinecap="round"
            strokeDasharray={`${seg} ${len + seg}`}
            style={sw === 'forward' ? dashMotion(seg, -len, dur) : dashMotion(-len, seg, dur)}
          />
        ))}
      </g>
    );
  }
  if (anim === 'glow') {
    return (
      <path
        className="isd-anim"
        d={d}
        fill="none"
        stroke={edge.color}
        strokeOpacity={0.04}
        strokeWidth={w + 8}
        strokeLinecap="round"
        strokeLinejoin="round"
        pointerEvents="none"
        style={{ animation: `isd-glow ${(2 / speed).toFixed(2)}s ease-in-out infinite` }}
      />
    );
  }
  return null;
}

export function EdgeShape({
  edge,
  a,
  b,
  proj,
  idPrefix,
  selected,
  animate = true,
}: {
  edge: DiagramEdge;
  a: DiagramNode;
  b: DiagramNode;
  proj: Projector;
  idPrefix: string;
  selected?: boolean;
  animate?: boolean;
}) {
  const { d, length } = edgeGeometry(edge, a, b, proj);
  const startId = `${idPrefix}-ms-${edge.id}`;
  const endId = `${idPrefix}-me-${edge.id}`;
  const start = startMarkerOf(edge);
  const end = endMarkerOf(edge);
  const style = lineStyleOf(edge);
  const w = edge.width;
  const flowing = animate && edge.animation === 'flow';
  let dash = dashFor(style, w);
  if (edge.animation === 'flow' && !dash) dash = `${w * 3} ${w * 2.5}`;
  const period = dash ? dash.split(' ').reduce((acc, v) => acc + parseFloat(v), 0) : 0;
  const speed = Math.max(0.1, edge.animationSpeed ?? 1);
  const reverse = edge.animationDirection === 'reverse';
  return (
    <g data-edge-id={edge.id}>
      <defs>
        <Marker id={startId} kind={start} color={edge.color} width={edge.width} />
        <Marker id={endId} kind={end} color={edge.color} width={edge.width} />
      </defs>
      <path d={d} stroke="transparent" strokeWidth={14} fill="none" />
      {selected && (
        <path d={d} stroke="#2563eb" strokeOpacity={0.3} strokeWidth={w + 6} fill="none" strokeLinejoin="round" strokeLinecap="round" data-noexport="" />
      )}
      {edge.animation === 'flow' && style === 'solid' && (
        <path d={d} stroke={edge.color} strokeOpacity={0.25} strokeWidth={w} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      )}
      <path
        d={d}
        stroke={edge.color}
        strokeWidth={w}
        fill="none"
        strokeLinejoin="round"
        strokeLinecap="round"
        strokeDasharray={dash}
        markerEnd={end !== 'none' ? `url(#${endId})` : undefined}
        markerStart={start !== 'none' ? `url(#${startId})` : undefined}
        className={flowing ? 'isd-anim' : undefined}
        style={flowing ? (reverse ? dashMotion(0, period, Math.max(0.15, period / (40 * speed))) : dashMotion(period, 0, Math.max(0.15, period / (40 * speed)))) : undefined}
      />
      {animate && <EdgeAnimationLayer edge={edge} d={d} length={length} />}
    </g>
  );
}

export function EdgeLabel({ edge, a, b, proj }: { edge: DiagramEdge; a: DiagramNode; b: DiagramNode; proj: Projector }) {
  const theme = useTheme();
  if (!edge.label && !edge.startLabel && !edge.endLabel) return null;
  const screen = edgeGeometry(edge, a, b, proj).screen;
  const halo = { stroke: INK[theme].halo, strokeWidth: 3, strokeLinejoin: 'round' as const, paintOrder: 'stroke' };
  // Labels at the ends: a little way along the line, off to one side.
  const ends = ([['start', edge.startLabel], ['end', edge.endLabel]] as const).map(([which, text]) => {
    if (!text) return null;
    const total = frameAlong(screen, 0).length || 1;
    const along = Math.min(0.45, 22 / total);
    const f = frameAlong(screen, which === 'start' ? along : 1 - along);
    const t = besideText(f.n);
    const shown = truncate(text, END_LABEL_MAX_W, END_LABEL_FONT);
    return (
      <text
        key={which}
        data-end-label={`${edge.id}:${which}`}
        x={f.p.x + f.n.x * 9}
        y={f.p.y + f.n.y * 9 + t.dy}
        fontSize={END_LABEL_FONT}
        fontWeight={600}
        textAnchor={t.textAnchor}
        dominantBaseline="central"
        fill={INK[theme].text}
        {...halo}
      >
        {shown !== text && <title>{text}</title>}
        {shown}
      </text>
    );
  });
  let main: ReactNode = null;
  if (edge.label) {
    const shown = pillText(edge.label);
    const off = edge.labelOffset ?? 0;
    const title = shown !== edge.label && <title>{edge.label}</title>;
    if (Math.abs(off) >= 1) {
      // Beside the line: plain text with a halo, reading away from the line.
      const f = frameAlong(screen, edge.labelT ?? 0.5);
      const dir = off > 0 ? f.n : { x: -f.n.x, y: -f.n.y };
      const t = besideText(dir);
      main = (
        <text
          data-edge-label={edge.id}
          x={f.p.x + f.n.x * off}
          y={f.p.y + f.n.y * off + t.dy}
          fontSize={EDGE_LABEL_FONT}
          fontWeight={600}
          textAnchor={t.textAnchor}
          dominantBaseline="central"
          fill={INK[theme].text}
          {...halo}
        >
          {title}
          {shown}
        </text>
      );
    } else {
      const mid = labelPoint(edge, screen);
      const labelW = pillWidth(edge.label);
      main = (
        <g data-edge-label={edge.id}>
          <rect x={mid.x - labelW / 2} y={mid.y - 9} width={labelW} height={18} rx={9} fill={INK[theme].chip} stroke={edge.color} strokeWidth={1} />
          <text x={mid.x} y={mid.y} fontSize={EDGE_LABEL_FONT} fontWeight={600} textAnchor="middle" dominantBaseline="central" fill={INK[theme].text}>
            {title}
            {shown}
          </text>
        </g>
      );
    }
  }
  return (
    <g data-edge-id={edge.id}>
      {main}
      {ends}
    </g>
  );
}

// ---------- scene ----------

export function SceneContent({
  diagram: source,
  proj,
  idPrefix,
  selectedEdges,
  animate = true,
}: {
  diagram: Diagram;
  proj: Projector;
  idPrefix: string;
  selectedEdges?: ReadonlySet<string>;
  /** Play edge animations (default true). */
  animate?: boolean;
}) {
  // Author colors adapted to the theme (dark grays become light grays in dark mode).
  const theme = useTheme();
  const diagram = useMemo(() => themedDiagram(source, theme), [source, theme]);
  const ground: DiagramNode[] = [];
  const solids: DiagramNode[] = [];
  // Slides are drawn by the editor and the presenter on top, never as part of the picture.
  for (const n of diagram.nodes) if (!isSlide(n)) (isFlat(n) ? ground : solids).push(n);
  // Containers paint beneath what they contain.
  const depth = depthMap(diagram.nodes);
  const order = new Map(diagram.nodes.map((n, i) => [n.id, i]));
  ground.sort((a, b) => a.z - b.z || depth.get(a.id)! - depth.get(b.id)! || order.get(a.id)! - order.get(b.id)!);
  const byId = new Map(diagram.nodes.map((n) => [n.id, n]));
  const sorted = depthSort(solids, proj);
  const labels = useMemo(() => labelLayouts(diagram.nodes, proj), [diagram.nodes, proj]);
  const animated = animate && diagram.edges.some((e) => e.animation && e.animation !== 'none');
  const pictures = theme === 'dark' && diagram.nodes.some((n) => n.kind === 'image' && !isIsoIcon(n.src) && (n.imageStyle ?? 'tile') !== 'tile');
  return (
    <>
      {animated && <style>{EDGE_KEYFRAMES}</style>}
      {pictures && <DarkHaloFilter />}
      {ground.map((n) => (
        <Fragment key={n.id}>
          <NodeShape node={n} proj={proj} idPrefix={idPrefix} />
        </Fragment>
      ))}
      {/* Lifelines lie on the ground, under the messages that attach to them. */}
      {diagram.nodes.map((n) => (n.lifeline ? <Lifeline key={`life-${n.id}`} node={n} diagram={diagram} proj={proj} /> : null))}
      {diagram.edges.map((e) => {
        const a = byId.get(e.from);
        const b = byId.get(e.to);
        if (!a || !b) return null;
        return <EdgeShape key={e.id} edge={e} a={a} b={b} proj={proj} idPrefix={idPrefix} selected={selectedEdges?.has(e.id)} animate={animate} />;
      })}
      {sorted.map((n) => (
        <NodeShape key={n.id} node={n} proj={proj} idPrefix={idPrefix} />
      ))}
      {/* Labels on top so they stay readable. */}
      {diagram.nodes.map((n) => (isSlide(n) ? null : <Label key={`l-${n.id}`} node={n} proj={proj} layout={labels.get(n.id) ?? null} />))}
      {diagram.edges.map((e) => {
        const a = byId.get(e.from);
        const b = byId.get(e.to);
        return a && b ? <EdgeLabel key={`l-${e.id}`} edge={e} a={a} b={b} proj={proj} /> : null;
      })}
    </>
  );
}

const SPOT = '#2563eb';

/**
 * Picks one component out of a diagram, as on its docs page: the rest dims, and
 * the component and its connections are drawn again on top with a glow
 * beneath and a soft shadow. An area keeps its contents bright and gets a
 * glowing border instead.
 */
function Spotlight({ diagram: source, node: raw, proj, bounds, idPrefix }: { diagram: Diagram; node: DiagramNode; proj: Projector; bounds: { x: number; y: number; w: number; h: number }; idPrefix: string }) {
  const theme = useTheme();
  const diagram = useMemo(() => themedDiagram(source, theme), [source, theme]);
  const node = diagram.nodes.find((n) => n.id === raw.id) ?? raw;
  const base = footprint(node).map((q) => proj.project(q.x, q.y, node.z));
  const glow = `${idPrefix}-spot-glow`;
  const shadow = `${idPrefix}-spot-shadow`;
  const defs = (
    <defs>
      <filter id={glow} x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="9" />
      </filter>
      <filter id={shadow} x="-30%" y="-30%" width="160%" height="160%">
        <feDropShadow dx="0" dy="5" stdDeviation="5" floodColor={SPOT} floodOpacity={theme === 'dark' ? 0.55 : 0.35} />
      </filter>
    </defs>
  );
  if (isContainer(node)) {
    return (
      <g pointerEvents="none">
        {defs}
        <polygon points={pointsAttr(base)} fill="none" stroke={SPOT} strokeWidth={8} strokeOpacity={0.45} filter={`url(#${glow})`} />
        <polygon points={pointsAttr(base)} fill="none" stroke={SPOT} strokeWidth={2.5} strokeLinejoin="round" />
      </g>
    );
  }
  // A halo a little larger than the footprint, blurred into a glow on the ground.
  const c = proj.project(center(node).x, center(node).y, node.z);
  const halo = base.map((p) => ({ x: c.x + (p.x - c.x) * 1.35, y: c.y + (p.y - c.y) * 1.35 }));
  const byId = new Map(diagram.nodes.map((n) => [n.id, n]));
  const edges = diagram.edges.filter((e) => e.from === node.id || e.to === node.id);
  return (
    <>
      {defs}
      <rect x={bounds.x} y={bounds.y} width={bounds.w} height={bounds.h} fill={CANVAS_BG[theme]} opacity={0.62} pointerEvents="none" />
      <polygon points={pointsAttr(halo)} fill={SPOT} opacity={theme === 'dark' ? 0.6 : 0.45} filter={`url(#${glow})`} pointerEvents="none" />
      <polygon points={pointsAttr(base)} fill={SPOT} fillOpacity={0.12} stroke={SPOT} strokeWidth={2} strokeLinejoin="round" pointerEvents="none" />
      {edges.map((e) => {
        const a = byId.get(e.from);
        const b = byId.get(e.to);
        return a && b ? <EdgeShape key={e.id} edge={e} a={a} b={b} proj={proj} idPrefix={`${idPrefix}-spot`} animate={false} /> : null;
      })}
      <g filter={`url(#${shadow})`}>
        <NodeShape node={node} proj={proj} idPrefix={`${idPrefix}-spot`} />
      </g>
      <Label node={node} proj={proj} layout={labelLayouts(diagram.nodes, proj).get(node.id) ?? null} />
      {edges.map((e) => {
        const a = byId.get(e.from);
        const b = byId.get(e.to);
        return a && b ? <EdgeLabel key={`l-${e.id}`} edge={e} a={a} b={b} proj={proj} /> : null;
      })}
    </>
  );
}

/** Small preview used by the shape palette. */
export function ShapePreview({ node, size = 44 }: { node: DiagramNode; size?: number }) {
  const proj = new Projector('3d', 0);
  const pts = footprint(node).flatMap((q) => [proj.project(q.x, q.y, node.z), proj.project(q.x, q.y, node.z + node.h)]);
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const w = Math.max(...xs) - minX;
  const h = Math.max(...ys) - minY;
  const m = Math.max(w, h) * 0.12;
  return (
    <svg width={size} height={size} viewBox={`${minX - m} ${minY - m} ${w + 2 * m} ${h + 2 * m}`} aria-hidden>
      <NodeShape node={node} proj={proj} idPrefix="pv" />
    </svg>
  );
}

/** Scene-space bounds of everything drawn for a diagram, including labels. */
export function sceneBounds(d: Diagram, proj: Projector, pad = 28): { x: number; y: number; w: number; h: number } {
  const pts: Pt[] = [];
  const labels = labelLayouts(d.nodes, proj);
  for (const n of d.nodes) {
    if (isSlide(n)) continue;
    const top = n.z + (isFlat(n) ? 0 : n.kind === 'sphere' ? Math.min(n.w, n.d) : n.h);
    for (const q of footprint(n)) pts.push(proj.project(q.x, q.y, n.z), proj.project(q.x, q.y, top));
    const l = labels.get(n.id) ?? areaLabelLayout(n, proj);
    if (l && !('inside' in l && l.inside)) pts.push({ x: l.box.x, y: l.box.y }, { x: l.box.x + l.box.w, y: l.box.y + l.box.h + 2 });
    if (n.lifeline) {
      const t = lineTop(n);
      pts.push(proj.project(t.x, t.y + n.lifeline, n.z));
    }
    // An isometric icon's box is its drawing in 2.5D; in 2D its picture can reach past the footprint.
    const iso = n.kind === 'image' && isIsoIcon(n.src) ? isoIconRect(n, proj) : null;
    if (iso) {
      if (iso.viewBox) pts.push({ x: iso.x, y: iso.y }, { x: iso.x + iso.w, y: iso.y + iso.h });
    } else {
      const stand = standingRect(n, proj);
      if (stand) pts.push({ x: stand.x, y: stand.y });
    }
  }
  if (!pts.length) return { x: -100, y: -60, w: 200, h: 120 };
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x = Math.min(...xs) - pad;
  const y = Math.min(...ys) - pad;
  return { x, y, w: Math.max(...xs) + pad - x, h: Math.max(...ys) + pad - y };
}

/**
 * A non-interactive, responsive rendering of a diagram: it scales to the
 * width of its container. Used for published pages, component pictures and
 * diagrams embedded in docs.
 */
export function StaticDiagram({
  diagram,
  view,
  rotation = 0,
  highlight,
  focus,
  onNodeClick,
  animate = true,
  maxHeight,
  className,
  label,
}: {
  diagram: Diagram;
  /** Defaults to the diagram's own setting. */
  view?: '2d' | '3d';
  rotation?: 0 | 1 | 2 | 3;
  /** Outline this node. */
  highlight?: string;
  /** Emphasise this node or connection (e.g. while a mention of it is hovered). */
  focus?: DocTarget | null;
  onNodeClick?: (id: string) => void;
  animate?: boolean;
  maxHeight?: number | string;
  className?: string;
  /** Accessible description of the picture. */
  label?: string;
}) {
  const idPrefix = useId().replace(/:/g, '');
  const proj = new Projector(view ?? diagram.view ?? '3d', rotation);
  const b = sceneBounds(diagram, proj);
  const hl = highlight ? diagram.nodes.find((n) => n.id === highlight) : undefined;
  const onClick = (e: RMouseEvent) => {
    const id = (e.target as Element).closest('[data-node-id]')?.getAttribute('data-node-id');
    if (id && onNodeClick) onNodeClick(id);
  };
  return (
    <svg
      className={className}
      viewBox={`${b.x} ${b.y} ${b.w} ${b.h}`}
      width="100%"
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={label ?? 'Architecture diagram'}
      style={{ display: 'block', maxHeight, cursor: onNodeClick ? 'pointer' : undefined, fontFamily: 'inherit' }}
      onClick={onClick}
    >
      <SceneContent diagram={diagram} proj={proj} idPrefix={idPrefix} animate={animate} />
      {hl && <Spotlight diagram={diagram} node={hl} proj={proj} bounds={b} idPrefix={idPrefix} />}
      {focus && <TargetHighlight target={focus} diagram={diagram} proj={proj} />}
    </svg>
  );
}
