import { pillWidth, textWidth } from './text';
import { snapToGuides, type Guide } from './align';
import { BAR, lifelineBars, lifelineRoute, lineAnchor, linePoint, lineTop, onLifeline, sideToward, withBars } from './lifelines';
import { useEffect, useId, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type Ref } from 'react';
import { Projector, TILE, type Pt, center, footprint, isFlat, pointsAttr, rectPoly, snap } from './geometry';
import { containerOf, descendantsOf, isContainer } from './containers';
import { hasDoc } from './docs';
import { fitIsoIcon, isIsoIcon } from './isoIcons';
import { SceneContent, SlideOutline, TargetHighlight, edgeGeometry, isoIconRect, labelPoint, nearestAlong, standingRect } from './render';
import { isSlide, slideContents } from './slides';
import {
  SIDES,
  type InferredRoute,
  type ResolvedEdge,
  anchorPoint,
  edgePathD,
  inferRoute,
  moveSegment,
  nearestAnchor,
  previewRoute,
  resolveEdge,
} from './routing';
import type { Camera, Diagram, DiagramEdge, DiagramNode, DocTarget, Rotation, Side, ViewMode } from './types';

export interface Selection {
  nodes: string[];
  edges: string[];
}
export type Tool = 'select' | 'connect';

export interface IsoCanvasProps {
  diagram: Diagram;
  view: ViewMode;
  rotation: Rotation;
  camera: Camera;
  onCameraChange: (c: Camera) => void;
  selection: Selection;
  onSelectionChange: (s: Selection) => void;
  tool?: Tool;
  readOnly?: boolean;
  showGrid?: boolean;
  /** Play edge animations (default true). */
  animate?: boolean;
  /** Grid snapping step in world units (hold Alt while dragging to disable). */
  snapStep?: number;
  /** Style used to preview connections while they are drawn. */
  newEdgeStyle?: Partial<DiagramEdge>;
  /** Called once before a drag starts mutating the diagram (for undo history). */
  onBeginChange?: () => void;
  /** A drag that changed the diagram (a move, resize, reshaped line…) has ended. */
  onEndChange?: () => void;
  onChange?: (d: Diagram) => void;
  /** A connection was drawn; `route` holds the anchors and bends inferred from the drag. */
  onConnect?: (from: string, to: string, route: InferredRoute) => void;
  /** Payload dropped from the palette at the given world point. */
  onDropPayload?: (payload: string, world: Pt) => void;
  svgRef?: Ref<SVGSVGElement>;
  /**
   * When to show the small doc and detail-diagram markers on items: on hover
   * or selection (default), always, or never.
   */
  showDocBadges?: 'hover' | 'always' | 'never';
  /** A doc badge was clicked, or an item without a detail diagram was double-clicked. */
  onOpenDocs?: (target: DocTarget) => void;
  /** A component's detail badge was clicked, or the component was double-clicked. */
  onOpenDetail?: (id: string) => void;
  /** Emphasise this node or connection, e.g. while a doc mention of it is hovered. */
  focus?: DocTarget | null;
  /** Each slide's number in the presentation, for its badge. */
  slideNumbers?: ReadonlyMap<string, number>;
  /** Draw slides' outlines and badges (default true). Hidden slides can't be picked on the canvas. */
  showSlides?: boolean;
}

type Drag =
  | { type: 'pan'; sx: number; sy: number; cam: Camera; moved: boolean }
  | {
      type: 'move';
      start: Pt;
      /** Node under the pointer; its snapped position sets the offset for everything. */
      primary: string;
      origins: Map<string, Pt>;
      /** Bends of edges whose both ends move, so they travel along. */
      edgeOrigins: Map<string, Pt[]>;
      moved: boolean;
      /** Container the primary node will land in. */
      dropTarget?: string;
    }
  | { type: 'resize'; id: string; fixed: Pt; began: boolean }
  | { type: 'height'; id: string; sy: number; h0: number; began: boolean }
  | { type: 'lifeline'; id: string; began: boolean }
  /** An activation bar being moved, or one of its ends dragged (`start`: the pointer's distance down the line). */
  | { type: 'bar'; id: string; index: number; mode: 'move' | 'from' | 'to'; start: number; orig: { from: number; to: number }; began: boolean }
  /** `line`: started on a lifeline, at trail[0]: a message from that point; `bar`: on that activation bar. */
  | { type: 'connect'; from: string; fromSide?: Side; trail: Pt[]; cursor: Pt; target: string | null; line?: boolean; bar?: number }
  | { type: 'edgeEnd'; edgeId: string; end: 'from' | 'to'; cursor: Pt; target: string | null }
  | { type: 'segment'; edgeId: string; index: number; start: Pt; base: ResolvedEdge; began: boolean }
  | { type: 'waypoint'; edgeId: string; index: number; began: boolean }
  /** A connection's label slid along its line or off to one side; `grab` is where on the label the pointer took it. */
  | { type: 'label'; edgeId: string; start: Pt; grab: Pt; began: boolean }
  | { type: 'marquee'; start: Pt; cur: Pt; additive: string[] };

export const DRAG_MIME = 'application/x-isodraw';

function closestAttr(t: EventTarget | null, attr: string): string | null {
  const el = (t as Element | null)?.closest?.(`[${attr}]`);
  return el ? el.getAttribute(attr) : null;
}

const ACCENT = 'var(--isd-accent, #2563eb)';
/** Smart guides: how close (screen px) an edge must come to snap, and the line's color. */
const GUIDE_PX = 7;
const GUIDE_COLOR = '#f43f5e';
/** A dragged connection label: within this many px of its line it sits on the line; it goes no farther off than LABEL_REACH. */
const LABEL_SNAP = 12;
const LABEL_REACH = 60;

export function IsoCanvas(props: IsoCanvasProps) {
  const {
    diagram,
    view,
    rotation,
    camera,
    onCameraChange,
    selection,
    onSelectionChange,
    tool = 'select',
    readOnly,
    showGrid = true,
    animate = true,
    snapStep = 0.5,
  } = props;
  const idPrefix = useId().replace(/:/g, '');
  const proj = useMemo(() => new Projector(view, rotation), [view, rotation]);
  const svgEl = useRef<SVGSVGElement | null>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [drag, setDrag] = useState<Drag | null>(null);
  // The activation bar picked on a selected lifeline (bars aren't items of their own).
  const [selBar, setSelBar] = useState<{ node: string; index: number } | null>(null);
  useEffect(() => {
    if (selBar && !(selection.nodes.length === 1 && selection.nodes[0] === selBar.node)) setSelBar(null);
  }, [selection.nodes.join(' ')]); // eslint-disable-line react-hooks/exhaustive-deps
  const [hover, setHover] = useState<string | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  /** Item under the pointer as `node:id` / `edge:id`, for hover-only doc markers. */
  const [hoverItem, setHoverItem] = useState<string | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const latest = useRef(props);
  latest.current = props;

  const setSvg = (el: SVGSVGElement | null) => {
    svgEl.current = el;
    const r = props.svgRef;
    if (typeof r === 'function') r(el);
    else if (r) (r as { current: SVGSVGElement | null }).current = el;
  };

  // Track viewport size.
  useEffect(() => {
    const el = svgEl.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize({ w: r.width, h: r.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Space-to-pan.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable="true"]')) {
        setSpaceDown(true);
        e.preventDefault();
      }
    };
    const up = (e: KeyboardEvent) => e.code === 'Space' && setSpaceDown(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // Wheel: pinch / mouse wheel zooms, trackpad scroll pans.
  useEffect(() => {
    const el = svgEl.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const cam = latest.current.camera;
      const isZoom = e.ctrlKey || e.metaKey || (e.deltaX === 0 && (e.deltaMode !== 0 || Math.abs(e.deltaY) >= 50));
      if (!isZoom) {
        latest.current.onCameraChange({ ...cam, x: cam.x - e.deltaX, y: cam.y - e.deltaY });
        return;
      }
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      const zoom = Math.min(4, Math.max(0.15, cam.zoom * factor));
      const k = zoom / cam.zoom;
      latest.current.onCameraChange({ zoom, x: px - (px - cam.x) * k, y: py - (py - cam.y) * k });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const toScene = (clientX: number, clientY: number): Pt => {
    const r = svgEl.current!.getBoundingClientRect();
    return { x: (clientX - r.left - camera.x) / camera.zoom, y: (clientY - r.top - camera.y) / camera.zoom };
  };
  const toWorld = (clientX: number, clientY: number, z = 0): Pt => {
    const s = toScene(clientX, clientY);
    return proj.unproject(s.x, s.y, z);
  };
  /** Node under the pointer, ignoring pointer capture. */
  const nodeAtPoint = (clientX: number, clientY: number) => {
    const id = closestAttr(document.elementFromPoint(clientX, clientY), 'data-node-id');
    // Slides are regions to present, not things to connect.
    return id && closestAttr(document.elementFromPoint(clientX, clientY), 'data-slide-id') ? null : id;
  };

  const nodeById = useMemo(() => new Map(diagram.nodes.map((n) => [n.id, n])), [diagram.nodes]);
  const edgeById = useMemo(() => new Map(diagram.edges.map((e) => [e.id, e])), [diagram.edges]);

  const updateNodes = (fn: (n: DiagramNode) => DiagramNode) => {
    props.onChange?.({ ...diagram, nodes: diagram.nodes.map(fn) });
  };
  const patchEdge = (id: string, patch: Partial<DiagramEdge>) => {
    props.onChange?.({ ...diagram, edges: diagram.edges.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
  };
  const edgeEnds = (e: DiagramEdge) => {
    const a = nodeById.get(e.from);
    const b = nodeById.get(e.to);
    return a && b ? ([a, b] as const) : null;
  };

  const startEdgeHandle = (handle: string, e: RPointerEvent<SVGSVGElement>): boolean => {
    const edge = edgeById.get(selection.edges[0]);
    const ends = edge && edgeEnds(edge);
    if (!edge || !ends) return false;
    const [kind, idx] = handle.split(':');
    const i = Number(idx);
    if (kind === 'edge-from' || kind === 'edge-to') {
      setDrag({ type: 'edgeEnd', edgeId: edge.id, end: kind === 'edge-from' ? 'from' : 'to', cursor: toScene(e.clientX, e.clientY), target: null });
    } else if (kind === 'seg') {
      const base = resolveEdge(edge, ends[0], ends[1]);
      setDrag({ type: 'segment', edgeId: edge.id, index: i, start: toWorld(e.clientX, e.clientY, base.zs[i]), base, began: false });
    } else if (kind === 'wp') {
      setDrag({ type: 'waypoint', edgeId: edge.id, index: i, began: false });
    } else if (kind === 'wpadd') {
      // Insert a bend between route points i and i+1, then drag it.
      const r = resolveEdge(edge, ends[0], ends[1]);
      const p = { x: (r.pts[i].x + r.pts[i + 1].x) / 2, y: (r.pts[i].y + r.pts[i + 1].y) / 2 };
      const wps = [...(edge.waypoints ?? [])];
      wps.splice(i, 0, p);
      props.onBeginChange?.();
      patchEdge(edge.id, { waypoints: wps });
      setDrag({ type: 'waypoint', edgeId: edge.id, index: i, began: true });
    } else {
      return false;
    }
    return true;
  };

  const onPointerDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.button === 2) return;
    try {
      svgEl.current?.setPointerCapture?.(e.pointerId);
    } catch {
      /* pointer already released (e.g. synthetic events) */
    }
    svgEl.current?.focus?.();
    if (e.button === 1 || spaceDown) {
      setDrag({ type: 'pan', sx: e.clientX, sy: e.clientY, cam: camera, moved: true });
      return;
    }
    const handle = closestAttr(e.target, 'data-handle');
    const nodeId = closestAttr(e.target, 'data-node-id');
    const edgeId = closestAttr(e.target, 'data-edge-id');
    const badge = closestAttr(e.target, 'data-doc-badge');
    const detailBadge = closestAttr(e.target, 'data-detail-badge');

    if (detailBadge) {
      props.onOpenDetail?.(detailBadge);
      return;
    }
    if (badge) {
      const [kind, id] = badge.split(':') as ['node' | 'edge', string];
      onSelectionChange(kind === 'node' ? { nodes: [id], edges: [] } : { nodes: [], edges: [id] });
      props.onOpenDocs?.({ kind, id });
      return;
    }

    if (handle && !readOnly) {
      if (startEdgeHandle(handle, e)) return;
      if (handle.startsWith('conn-')) {
        const [side, id] = handle.slice(5).split(':');
        const n = nodeById.get(id);
        if (!n) return;
        const w = toWorld(e.clientX, e.clientY, n.z);
        setDrag({ type: 'connect', from: n.id, fromSide: side as Side, trail: [w], cursor: w, target: null });
        return;
      }
      if ((handle === 'bar-from' || handle === 'bar-to') && selBar) {
        const ln = nodeById.get(selBar.node);
        const b = ln && lifelineBars(diagram, ln)[selBar.index];
        if (ln && b) setDrag({ type: 'bar', id: ln.id, index: selBar.index, mode: handle === 'bar-from' ? 'from' : 'to', start: 0, orig: b, began: false });
        return;
      }
      const n = nodeById.get(selection.nodes[0]);
      if (!n) return;
      if (handle === 'height') {
        setDrag({ type: 'height', id: n.id, sy: e.clientY, h0: n.h, began: false });
      } else if (handle === 'lifeline') {
        setDrag({ type: 'lifeline', id: n.id, began: false });
      } else {
        const corners = rectPoly(n);
        const fixed = corners[(Number(handle) + 2) % 4];
        setDrag({ type: 'resize', id: n.id, fixed, began: false });
      }
      return;
    }
    // Pressing on a lifeline draws a message from that point, whatever the tool; the shape itself still moves.
    const lifeline = closestAttr(e.target, 'data-lifeline');
    if (lifeline && !readOnly) {
      const n = nodeById.get(lifeline);
      const w = n && toWorld(e.clientX, e.clientY, n.z);
      const barAttr = closestAttr(e.target, 'data-bar');
      const bar = barAttr ? Number(barAttr.split(':')[1]) : undefined;
      if (n && w && bar !== undefined && selBar?.node === n.id && selBar.index === bar) {
        // The selected bar: drag it along the line.
        const b = lifelineBars(diagram, n)[bar];
        if (b) setDrag({ type: 'bar', id: n.id, index: bar, mode: 'move', start: snap(w.y - lineTop(n).y, 0.25), orig: b, began: false });
        return;
      }
      if (n && w && (bar !== undefined || onLifeline(n, w))) {
        setDrag({ type: 'connect', from: n.id, trail: [w], cursor: w, target: null, line: true, bar });
        return;
      }
    }
    if (nodeId && tool === 'connect' && !readOnly && !closestAttr(e.target, 'data-slide-id')) {
      const n = nodeById.get(nodeId)!;
      const w = toWorld(e.clientX, e.clientY, n.z);
      setDrag({ type: 'connect', from: nodeId, trail: [w], cursor: w, target: null });
      return;
    }
    if (nodeId) {
      let nodes = selection.nodes;
      if (e.shiftKey || e.metaKey) {
        nodes = nodes.includes(nodeId) ? nodes.filter((i) => i !== nodeId) : [...nodes, nodeId];
      } else if (!nodes.includes(nodeId)) {
        nodes = [nodeId];
      }
      onSelectionChange({ nodes, edges: [] });
      if (readOnly) return;
      // Containers carry everything inside them.
      const containers = nodes.filter((id) => {
        const n = nodeById.get(id);
        return n && isContainer(n) && !n.locked;
      });
      const moving = new Set([...nodes, ...descendantsOf(containers, diagram.nodes)]);
      // Notes pinned to anything moving come too.
      for (const n of diagram.nodes) if (n.kind === 'note' && n.pin && moving.has(n.pin)) moving.add(n.id);
      const origins = new Map<string, Pt>();
      for (const id of moving) {
        const n = nodeById.get(id);
        if (n && !n.locked) origins.set(id, { x: n.x, y: n.y });
      }
      const edgeOrigins = new Map<string, Pt[]>();
      for (const ed of diagram.edges) {
        if (ed.waypoints?.length && origins.has(ed.from) && origins.has(ed.to)) edgeOrigins.set(ed.id, ed.waypoints);
      }
      if (origins.has(nodeId)) {
        setDrag({ type: 'move', start: toWorld(e.clientX, e.clientY), primary: nodeId, origins, edgeOrigins, moved: false });
      }
      return;
    }
    const edgeLabel = closestAttr(e.target, 'data-edge-label');
    const labelled = edgeLabel ? edgeById.get(edgeLabel) : undefined;
    const labelEnds = labelled && edgeEnds(labelled);
    if (labelled && labelEnds && !readOnly && !e.shiftKey) {
      // Pressing a connection's label picks the connection and can slide the label.
      onSelectionChange({ nodes: [], edges: [labelled.id] });
      const s = toScene(e.clientX, e.clientY);
      const at = labelPoint(labelled, edgeGeometry(labelled, labelEnds[0], labelEnds[1], proj).screen);
      setDrag({ type: 'label', edgeId: labelled.id, start: s, grab: { x: s.x - at.x, y: s.y - at.y }, began: false });
      return;
    }
    if (edgeId) {
      onSelectionChange({ nodes: [], edges: e.shiftKey ? [...selection.edges, edgeId] : [edgeId] });
      return;
    }
    if (e.shiftKey) {
      const s = toScene(e.clientX, e.clientY);
      setDrag({ type: 'marquee', start: s, cur: s, additive: selection.nodes });
      return;
    }
    setDrag({ type: 'pan', sx: e.clientX, sy: e.clientY, cam: camera, moved: false });
  };

  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    if (!drag) {
      if (tool === 'connect' && !closestAttr(e.target, 'data-handle')?.startsWith('conn-')) {
        setHover(closestAttr(e.target, 'data-slide-id') ? null : closestAttr(e.target, 'data-node-id'));
      }
      const nodeId = closestAttr(e.target, 'data-node-id');
      const edgeId = closestAttr(e.target, 'data-edge-id');
      const detailBadge = closestAttr(e.target, 'data-detail-badge');
      // Keep the markers while the pointer moves onto one.
      setHoverItem(
        closestAttr(e.target, 'data-doc-badge') ??
          (detailBadge ? `node:${detailBadge}` : nodeId ? `node:${nodeId}` : edgeId ? `edge:${edgeId}` : null),
      );
      return;
    }
    const free = e.altKey;
    switch (drag.type) {
      case 'pan': {
        const dx = e.clientX - drag.sx;
        const dy = e.clientY - drag.sy;
        if (!drag.moved && Math.hypot(dx, dy) < 3) return;
        if (!drag.moved) setDrag({ ...drag, moved: true });
        onCameraChange({ ...drag.cam, x: drag.cam.x + dx, y: drag.cam.y + dy });
        break;
      }
      case 'move': {
        const w = toWorld(e.clientX, e.clientY);
        const dx = w.x - drag.start.x;
        const dy = w.y - drag.start.y;
        if (!drag.moved) {
          if (Math.hypot(dx, dy) < 0.15) return;
          props.onBeginChange?.();
        }
        // One offset for everything, so nested layouts keep their exact spacing.
        const p = drag.origins.get(drag.primary)!;
        let ox = free ? dx : snap(p.x + dx, snapStep) - p.x;
        let oy = free ? dy : snap(p.y + dy, snapStep) - p.y;
        // Smart guides: line up with the edges and centers of nearby items before the grid has its say.
        let shown: Guide[] = [];
        if (!free) {
          const moved = diagram.nodes.filter((n) => drag.origins.has(n.id) && !isSlide(n));
          if (moved.length) {
            const xs = moved.map((n) => drag.origins.get(n.id)!);
            const box = {
              id: '',
              x: Math.min(...xs.map((o) => o.x)) + dx,
              y: Math.min(...xs.map((o) => o.y)) + dy,
              w: Math.max(...moved.map((n, i) => xs[i].x + n.w)) - Math.min(...xs.map((o) => o.x)),
              d: Math.max(...moved.map((n, i) => xs[i].y + n.d)) - Math.min(...xs.map((o) => o.y)),
            };
            const others = diagram.nodes.filter((n) => !drag.origins.has(n.id) && !isSlide(n) && n.kind !== 'text');
            const g = snapToGuides(box, others, GUIDE_PX / (TILE * camera.zoom));
            if (g.guides.some((q) => q.axis === 'x')) ox = dx + g.dx;
            if (g.guides.some((q) => q.axis === 'y')) oy = dy + g.dy;
            shown = g.guides;
          }
        }
        setGuides(shown);
        const nodes = diagram.nodes.map((n) => {
          const o = drag.origins.get(n.id);
          return o ? { ...n, x: o.x + ox, y: o.y + oy } : n;
        });
        const edges = drag.edgeOrigins.size
          ? diagram.edges.map((ed) => {
              const wps = drag.edgeOrigins.get(ed.id);
              return wps ? { ...ed, waypoints: wps.map((w) => ({ x: w.x + ox, y: w.y + oy })) } : ed;
            })
          : diagram.edges;
        const primary = nodes.find((n) => n.id === drag.primary)!;
        const target = containerOf(primary, nodes, new Set(drag.origins.keys()))?.id;
        if (target !== drag.dropTarget || !drag.moved) setDrag({ ...drag, moved: true, dropTarget: target });
        props.onChange?.({ ...diagram, nodes, edges });
        break;
      }
      case 'resize': {
        const n = nodeById.get(drag.id);
        if (!n) return;
        const w = toWorld(e.clientX, e.clientY, n.z);
        const px = free ? w.x : snap(w.x, snapStep);
        const py = free ? w.y : snap(w.y, snapStep);
        const min = 0.5;
        const nw = Math.max(min, Math.abs(px - drag.fixed.x));
        const nd = Math.max(min, Math.abs(py - drag.fixed.y));
        if (!drag.began) {
          props.onBeginChange?.();
          setDrag({ ...drag, began: true });
        }
        updateNodes((m) => {
          if (m.id !== drag.id) return m;
          // An isometric icon keeps its shape: its box scales with the drag, from the fixed corner.
          const sized = fitIsoIcon({ ...m, w: nw, d: nd });
          return {
            ...sized,
            x: px < drag.fixed.x ? drag.fixed.x - sized.w : drag.fixed.x,
            y: py < drag.fixed.y ? drag.fixed.y - sized.d : drag.fixed.y,
          };
        });
        break;
      }
      case 'height': {
        const dh = (drag.sy - e.clientY) / (proj.heightScale * camera.zoom);
        const h = Math.max(0.1, free ? drag.h0 + dh : snap(drag.h0 + dh, 0.25));
        if (!drag.began) {
          props.onBeginChange?.();
          setDrag({ ...drag, began: true });
        }
        updateNodes((m) => (m.id === drag.id ? { ...m, h } : m));
        break;
      }
      case 'bar': {
        const n = nodeById.get(drag.id);
        if (!n) break;
        const w = toWorld(e.clientX, e.clientY, n.z);
        const dist = free ? w.y - lineTop(n).y : snap(w.y - lineTop(n).y, 0.25);
        if (!drag.began) {
          props.onBeginChange?.();
          setDrag({ ...drag, began: true });
        }
        const { index, mode, orig, start } = drag;
        updateNodes((m) =>
          m.id !== drag.id
            ? m
            : withBars(diagram, m, (bars) =>
                bars.map((b, i) =>
                  i !== index
                    ? b
                    : mode === 'move'
                      ? { ...b, from: orig.from + dist - start, to: orig.to + dist - start }
                      : mode === 'from'
                        ? { ...b, from: Math.min(dist, b.to - 0.25) }
                        : { ...b, to: Math.max(dist, b.from + 0.25) },
                ),
              ),
        );
        break;
      }
      case 'lifeline': {
        const n = nodeById.get(drag.id);
        if (!n) break;
        const w = toWorld(e.clientX, e.clientY, n.z);
        const len = Math.max(1, free ? w.y - lineTop(n).y : snap(w.y - lineTop(n).y, 0.5));
        if (!drag.began) {
          props.onBeginChange?.();
          setDrag({ ...drag, began: true });
        }
        updateNodes((m) => (m.id === drag.id ? { ...m, lifeline: len } : m));
        break;
      }
      case 'connect': {
        const from = nodeById.get(drag.from)!;
        const w = toWorld(e.clientX, e.clientY, from.z);
        const last = drag.trail[drag.trail.length - 1];
        const trail = Math.hypot(w.x - last.x, w.y - last.y) > 0.1 ? [...drag.trail, w] : drag.trail;
        setDrag({ ...drag, trail, cursor: w, target: nodeAtPoint(e.clientX, e.clientY) });
        break;
      }
      case 'edgeEnd':
        setDrag({ ...drag, cursor: toScene(e.clientX, e.clientY), target: nodeAtPoint(e.clientX, e.clientY) });
        break;
      case 'segment': {
        const { base } = drag;
        const a = base.pts[drag.index];
        const b = base.pts[drag.index + 1];
        const horizontal = Math.abs(a.y - b.y) < 1e-6;
        const w = toWorld(e.clientX, e.clientY, base.zs[drag.index]);
        const raw = horizontal ? a.y + (w.y - drag.start.y) : a.x + (w.x - drag.start.x);
        const level = free ? raw : snap(raw, 0.25);
        if (Math.abs(level - (horizontal ? a.y : a.x)) < 1e-6 && !drag.began) return;
        const edge = edgeById.get(drag.edgeId);
        const ends = edge && edgeEnds(edge);
        if (!ends) return;
        if (!drag.began) {
          props.onBeginChange?.();
          setDrag({ ...drag, began: true });
        }
        patchEdge(drag.edgeId, moveSegment(base, ends[0], ends[1], drag.index, level));
        break;
      }
      case 'waypoint': {
        const edge = edgeById.get(drag.edgeId);
        if (!edge?.waypoints) return;
        const z = nodeById.get(edge.from)?.z ?? 0;
        const w = toWorld(e.clientX, e.clientY, z);
        const p = free ? w : { x: snap(w.x, 0.25), y: snap(w.y, 0.25) };
        if (!drag.began) {
          props.onBeginChange?.();
          setDrag({ ...drag, began: true });
        }
        patchEdge(edge.id, { waypoints: edge.waypoints.map((q, i) => (i === drag.index ? p : q)) });
        break;
      }
      case 'label': {
        const edge = edgeById.get(drag.edgeId);
        const ends = edge && edgeEnds(edge);
        if (!edge || !ends) return;
        const s = toScene(e.clientX, e.clientY);
        if (!drag.began) {
          if (Math.hypot(s.x - drag.start.x, s.y - drag.start.y) * camera.zoom < 3) return;
          props.onBeginChange?.();
          setDrag({ ...drag, began: true });
        }
        const near = nearestAlong(edgeGeometry(edge, ends[0], ends[1], proj).screen, { x: s.x - drag.grab.x, y: s.y - drag.grab.y });
        // Close to the line it sits on it, and close to the middle it snaps there; never far off.
        const off = free || Math.abs(near.off) >= LABEL_SNAP ? Math.max(-LABEL_REACH, Math.min(LABEL_REACH, near.off)) : 0;
        const t = !free && Math.abs(near.t - 0.5) < 0.03 ? 0.5 : near.t;
        patchEdge(edge.id, { labelT: Math.round(Math.min(1, Math.max(0, t)) * 1000) / 1000, labelOffset: Math.round(off) });
        break;
      }
      case 'marquee': {
        const cur = toScene(e.clientX, e.clientY);
        setDrag({ ...drag, cur });
        const x0 = Math.min(drag.start.x, cur.x);
        const x1 = Math.max(drag.start.x, cur.x);
        const y0 = Math.min(drag.start.y, cur.y);
        const y1 = Math.max(drag.start.y, cur.y);
        const hit = diagram.nodes
          .filter((n) => {
            const c = center(n);
            const p = proj.project(c.x, c.y, n.z + (isFlat(n) ? 0 : n.h / 2));
            return p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
          })
          .map((n) => n.id);
        onSelectionChange({ nodes: [...new Set([...drag.additive, ...hit])], edges: [] });
        break;
      }
    }
  };

  const onPointerUp = (e: RPointerEvent<SVGSVGElement>) => {
    setGuides([]);
    if (drag?.type === 'pan' && !drag.moved) onSelectionChange({ nodes: [], edges: [] });
    if (drag?.type === 'connect' && drag.line && Math.hypot(drag.cursor.x - drag.trail[0].x, drag.cursor.y - drag.trail[0].y) < 0.35) {
      // A click on a lifeline, not a drag: select its participant (and the bar clicked, if any).
      onSelectionChange({ nodes: [drag.from], edges: [] });
      setSelBar(drag.bar !== undefined ? { node: drag.from, index: drag.bar } : null);
    } else if (drag?.type === 'connect') {
      const target = nodeAtPoint(e.clientX, e.clientY);
      const from = nodeById.get(drag.from);
      const to = target ? nodeById.get(target) : undefined;
      // On a lifeline: a level message, or a self call back to the same line.
      const line = from && to && drag.trail.length ? lifelineRoute(from, drag.trail[0], to, toWorld(e.clientX, e.clientY, to.z)) : null;
      if (from && to && line) props.onConnect?.(from.id, to.id, line);
      else if (from && to && to.id !== from.id) props.onConnect?.(from.id, to.id, inferRoute(drag.trail, from, drag.fromSide, to));
    }
    if (drag?.type === 'edgeEnd') {
      const edge = edgeById.get(drag.edgeId);
      const target = nodeAtPoint(e.clientX, e.clientY);
      const node = target ? nodeById.get(target) : undefined;
      const other = edge && (drag.end === 'from' ? edge.to : edge.from);
      if (edge && node && node.id !== other) {
        const at = toWorld(e.clientX, e.clientY, node.z);
        const otherNode = other ? nodeById.get(other) : undefined;
        // Dropped on a lifeline: attach at that height.
        const anchor = onLifeline(node, at) ? lineAnchor(node, at.y, otherNode ? sideToward(node, otherNode) : 'e') : nearestAnchor(node, at);
        const sameNode = node.id === (drag.end === 'from' ? edge.from : edge.to);
        props.onBeginChange?.();
        patchEdge(edge.id, {
          ...(drag.end === 'from' ? { from: node.id, fromAnchor: anchor } : { to: node.id, toAnchor: anchor }),
          // Bends drawn for the old node rarely suit a new one.
          ...(sameNode ? {} : { waypoints: undefined }),
        });
      }
    }
    if (drag && drag.type !== 'pan' && drag.type !== 'marquee' && drag.type !== 'connect') props.onEndChange?.();
    setDrag(null);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    // Pointer capture retargets the click to the canvas itself, so look at what is under the pointer.
    const hit = (e.target === e.currentTarget && document.elementFromPoint?.(e.clientX, e.clientY)) || e.target;
    // On a lifeline: add an activation bar there, or a nested one on a bar (a self call).
    const life = closestAttr(hit, 'data-lifeline');
    const ln = life ? nodeById.get(life) : undefined;
    if (ln && !readOnly) {
      const at = Math.max(0, snap(toWorld(e.clientX, e.clientY, ln.z).y - lineTop(ln).y, 0.25));
      const barAttr = closestAttr(hit, 'data-bar');
      const on = barAttr ? lifelineBars(diagram, ln)[Number(barAttr.split(':')[1])] : undefined;
      let index = 0;
      props.onBeginChange?.();
      updateNodes((m) =>
        m.id !== ln.id
          ? m
          : withBars(diagram, { ...m, lifelineBars: undefined }, (bars) => {
              index = bars.length;
              return [...bars, on ? { from: at, to: Math.min(at + 1, on.to), depth: on.depth + 1 } : { from: at, to: at + 2, depth: 0 }];
            }),
      );
      onSelectionChange({ nodes: [ln.id], edges: [] });
      setSelBar({ node: ln.id, index });
      return;
    }
    const handle = closestAttr(hit, 'data-handle');
    if (!handle) {
      const nodeId = closestAttr(hit, 'data-node-id');
      const edgeId = closestAttr(hit, 'data-edge-id');
      if (nodeId && closestAttr(hit, 'data-slide-id')) return;
      if (nodeId && nodeById.get(nodeId)?.detail && props.onOpenDetail) props.onOpenDetail(nodeId);
      else if (nodeId) props.onOpenDocs?.({ kind: 'node', id: nodeId });
      else if (edgeId) props.onOpenDocs?.({ kind: 'edge', id: edgeId });
      return;
    }
    const edge = edgeById.get(selection.edges[0]);
    if (!handle.startsWith('wp:') || !edge?.waypoints || readOnly) return;
    const i = Number(handle.split(':')[1]);
    props.onBeginChange?.();
    patchEdge(edge.id, { waypoints: edge.waypoints.filter((_, k) => k !== i) });
  };

  // ----- grid -----
  const grid = useMemo(() => {
    if (!showGrid) return null;
    const corners = [
      [0, 0],
      [size.w, 0],
      [0, size.h],
      [size.w, size.h],
    ].map(([sx, sy]) => proj.unproject((sx - camera.x) / camera.zoom, (sy - camera.y) / camera.zoom));
    const minX = Math.floor(Math.min(...corners.map((c) => c.x))) - 1;
    const maxX = Math.ceil(Math.max(...corners.map((c) => c.x))) + 1;
    const minY = Math.floor(Math.min(...corners.map((c) => c.y))) - 1;
    const maxY = Math.ceil(Math.max(...corners.map((c) => c.y))) + 1;
    const span = Math.max(maxX - minX, maxY - minY);
    const step = span > 400 ? 10 : span > 160 ? 5 : 1;
    let minor = '';
    let major = '';
    const seg = (ax: number, ay: number, bx: number, by: number) => {
      const p = proj.project(ax, ay);
      const q = proj.project(bx, by);
      return `M${p.x.toFixed(1)},${p.y.toFixed(1)}L${q.x.toFixed(1)},${q.y.toFixed(1)}`;
    };
    for (let x = Math.floor(minX / step) * step; x <= maxX; x += step) {
      const s = seg(x, minY, x, maxY);
      if (x % (step * 5) === 0) major += s;
      else minor += s;
    }
    for (let y = Math.floor(minY / step) * step; y <= maxY; y += step) {
      const s = seg(minX, y, maxX, y);
      if (y % (step * 5) === 0) major += s;
      else minor += s;
    }
    return (
      <g data-noexport="" pointerEvents="none">
        <path d={minor} stroke="var(--isd-grid, #dde3ec)" strokeWidth={1} vectorEffect="non-scaling-stroke" fill="none" />
        <path d={major} stroke="var(--isd-grid-major, #c8d1de)" strokeWidth={1} vectorEffect="non-scaling-stroke" fill="none" />
      </g>
    );
  }, [showGrid, size, camera, proj]);

  // ----- selection overlay -----
  const selectedSet = useMemo(() => new Set(selection.edges), [selection.edges]);
  const r = 5 / camera.zoom;
  const overlay = selection.nodes.map((id) => {
    const n = nodeById.get(id);
    if (!n) return null;
    // In 2D an isometric icon's picture is bigger than its footprint seen from above: outline the picture.
    // A standing picture: outline the picture, not the box it used to stand on.
    const pic = proj.mode === '2d' && n.kind === 'image' && isIsoIcon(n.src) ? isoIconRect(n, proj) : standingRect(n, proj);
    const base = pic
      ? [{ x: pic.x, y: pic.y }, { x: pic.x + pic.w, y: pic.y }, { x: pic.x + pic.w, y: pic.y + pic.h }, { x: pic.x, y: pic.y + pic.h }]
      : footprint(n).map((q) => proj.project(q.x, q.y, n.z));
    const solid = !pic && !isFlat(n) && proj.mode === '3d' && n.kind !== 'sphere';
    const top = solid ? footprint(n).map((q) => proj.project(q.x, q.y, n.z + n.h)) : null;
    return (
      <g key={id}>
        <polygon points={pointsAttr(base)} fill="none" stroke={ACCENT} strokeWidth={1.5} strokeDasharray="5 3" vectorEffect="non-scaling-stroke" />
        {top && n.kind !== 'pyramid' && n.kind !== 'cone' && (
          <polygon points={pointsAttr(top)} fill="none" stroke={ACCENT} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        )}
      </g>
    );
  });

  /** Small connection dots on each side of a node; drag one to connect from that side. */
  const sideHandles = (n: DiagramNode) =>
    SIDES.map((side) => {
      const p = anchorPoint(n, { side, t: 0.5 }, 0.45);
      const s = proj.project(p.x, p.y, n.z);
      return (
        <circle
          key={side}
          data-handle={`conn-${side}:${n.id}`}
          cx={s.x}
          cy={s.y}
          r={r * 0.9}
          fill="#fff"
          stroke={ACCENT}
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
          style={{ cursor: 'crosshair' }}
        >
          <title>Drag to connect</title>
        </circle>
      );
    });

  let handles = null;
  const single = selection.nodes.length === 1 ? nodeById.get(selection.nodes[0]) : undefined;
  if (single && !readOnly && tool === 'select' && !drag) {
    const corners = rectPoly(single).map((q) => proj.project(q.x, q.y, single.z));
    // Front-most corner is the most convenient to grab.
    let ci = 0;
    corners.forEach((p, i) => {
      if (p.y > corners[ci].y + 0.01 || (Math.abs(p.y - corners[ci].y) < 0.01 && p.x > corners[ci].x)) ci = i;
    });
    const c = center(single);
    const showHeight = proj.mode === '3d' && !isFlat(single) && single.kind !== 'sphere' && single.kind !== 'image';
    const hp = proj.project(c.x, c.y, single.z + single.h);
    handles = (
      <g>
        {sideHandles(single)}
        {!single.locked && (
          <rect
            data-handle={String(ci)}
            x={corners[ci].x - r}
            y={corners[ci].y - r}
            width={r * 2}
            height={r * 2}
            fill="#fff"
            stroke={ACCENT}
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
            style={{ cursor: 'nwse-resize' }}
          />
        )}
        {single.lifeline && !single.locked && (() => {
          const t = lineTop(single);
          const b = proj.project(t.x, t.y + single.lifeline, single.z);
          return (
            <circle
              data-handle="lifeline"
              cx={b.x}
              cy={b.y}
              r={r}
              fill="#fff"
              stroke={ACCENT}
              strokeWidth={1.5}
              vectorEffect="non-scaling-stroke"
              style={{ cursor: 'ns-resize' }}
            >
              <title>Drag to change the lifeline's length</title>
            </circle>
          );
        })()}
        {showHeight && !single.locked && (
          <circle
            data-handle="height"
            cx={hp.x}
            cy={hp.y - 14 / camera.zoom}
            r={r}
            fill={ACCENT}
            stroke="#fff"
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
            style={{ cursor: 'ns-resize' }}
          >
            <title>Drag to change height</title>
          </circle>
        )}
      </g>
    );
  }

  // ----- edge editing handles -----
  let edgeHandles = null;
  const selEdge = selection.edges.length === 1 && !selection.nodes.length ? edgeById.get(selection.edges[0]) : undefined;
  const selEnds = selEdge && edgeEnds(selEdge);
  if (selEdge && selEnds && !readOnly && tool === 'select' && drag?.type !== 'edgeEnd') {
    const { r: route, screen } = edgeGeometry(selEdge, selEnds[0], selEnds[1], proj);
    const items: React.ReactElement[] = [];
    if (selEdge.routing === 'orthogonal') {
      route.pts.slice(0, -1).forEach((p, i) => {
        const q = route.pts[i + 1];
        if (Math.hypot(q.x - p.x, q.y - p.y) < 0.6) return;
        const m = { x: (screen[i].x + screen[i + 1].x) / 2, y: (screen[i].y + screen[i + 1].y) / 2 };
        const horizontal = Math.abs(p.y - q.y) < 1e-6;
        items.push(
          <rect
            key={`seg${i}`}
            data-handle={`seg:${i}`}
            x={m.x - r * 1.1}
            y={m.y - r * 1.1}
            width={r * 2.2}
            height={r * 2.2}
            rx={r * 0.6}
            fill="#fff"
            stroke={ACCENT}
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
            style={{ cursor: 'move' }}
          >
            <title>{`Drag to move this ${horizontal ? 'east-west' : 'north-south'} segment`}</title>
          </rect>,
        );
      });
    } else {
      const wpCount = selEdge.waypoints?.length ?? 0;
      for (let i = 0; i < screen.length - 1; i++) {
        const m = { x: (screen[i].x + screen[i + 1].x) / 2, y: (screen[i].y + screen[i + 1].y) / 2 };
        items.push(
          <circle key={`add${i}`} data-handle={`wpadd:${i}`} cx={m.x} cy={m.y} r={r * 0.75} fill={ACCENT} fillOpacity={0.35} stroke="#fff" strokeWidth={1} vectorEffect="non-scaling-stroke" style={{ cursor: 'copy' }}>
            <title>Drag to add a bend</title>
          </circle>,
        );
      }
      for (let i = 0; i < wpCount; i++) {
        const s = screen[i + 1];
        items.push(
          <circle key={`wp${i}`} data-handle={`wp:${i}`} cx={s.x} cy={s.y} r={r} fill="#fff" stroke={ACCENT} strokeWidth={1.5} vectorEffect="non-scaling-stroke" style={{ cursor: 'move' }}>
            <title>Drag to move, double-click to remove</title>
          </circle>,
        );
      }
    }
    const endHandle = (key: 'edge-from' | 'edge-to', s: Pt) => (
      <circle key={key} data-handle={key} cx={s.x} cy={s.y} r={r} fill={ACCENT} stroke="#fff" strokeWidth={1.5} vectorEffect="non-scaling-stroke" style={{ cursor: 'grab' }}>
        <title>Drag onto a node side to re-attach</title>
      </circle>
    );
    items.push(endHandle('edge-from', screen[0]), endHandle('edge-to', screen[screen.length - 1]));
    edgeHandles = <g>{items}</g>;
  }

  // ----- the selected activation bar -----
  let barOverlay = null;
  const barNode = selBar ? nodeById.get(selBar.node) : undefined;
  const selected = barNode && lifelineBars(diagram, barNode)[selBar!.index];
  if (barNode && selected) {
    const t = lineTop(barNode);
    const x0 = t.x - BAR / 2 + selected.depth * (BAR / 2);
    const y0 = t.y + selected.from - 0.3;
    const y1 = t.y + selected.to + 0.3;
    const corner = (x: number, y: number) => proj.project(x, y, barNode.z);
    const top = corner(x0 + BAR / 2, y0);
    const bottom = corner(x0 + BAR / 2, y1);
    const r = 5 / camera.zoom;
    barOverlay = (
      <g>
        <polygon
          points={pointsAttr([corner(x0, y0), corner(x0 + BAR, y0), corner(x0 + BAR, y1), corner(x0, y1)])}
          fill="none"
          stroke={ACCENT}
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />
        {!readOnly &&
          ([
            ['bar-from', top],
            ['bar-to', bottom],
          ] as const).map(([h, p]) => (
            <circle key={h} data-handle={h} cx={p.x} cy={p.y} r={r} fill="#fff" stroke={ACCENT} strokeWidth={1.5} vectorEffect="non-scaling-stroke" style={{ cursor: 'ns-resize' }} />
          ))}
      </g>
    );
  }

  // ----- drag previews -----
  let preview = null;
  if (drag?.type === 'connect' && drag.line) {
    // A message from a lifeline: level from where it started, onto the target's line (or a loop back onto its own).
    const from = nodeById.get(drag.from);
    const target = drag.target ? nodeById.get(drag.target) : undefined;
    const start = drag.trail[0];
    const route = from && target ? lifelineRoute(from, start, target, drag.cursor) : null;
    let d = '';
    if (from && target && route) {
      d = edgeGeometry({ id: '_preview', from: from.id, to: target.id, color: '', width: 2, ...route }, from, target, proj).d;
    } else if (from) {
      const a = linePoint(from, lineAnchor(from, start.y, drag.cursor.x >= start.x ? 'e' : 'w'));
      const p = proj.project(a.x, a.y, from.z);
      const q = proj.project(drag.cursor.x, a.y, from.z);
      d = `M${p.x},${p.y}L${q.x},${q.y}`;
    }
    if (d)
      preview = (
        <g pointerEvents="none">
          <path d={d} fill="none" stroke={ACCENT} strokeWidth={2.5} strokeDasharray="7 5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" markerEnd={`url(#${idPrefix}-preview-arrow)`} />
        </g>
      );
  } else if (drag?.type === 'connect') {
    const from = nodeById.get(drag.from);
    const target = drag.target && drag.target !== drag.from ? nodeById.get(drag.target) : undefined;
    if (from) {
      const inferred = inferRoute(drag.trail, from, drag.fromSide, target ?? null);
      const style = props.newEdgeStyle ?? {};
      const routing = style.routing ?? 'orthogonal';
      let d: string;
      if (target) {
        d = edgeGeometry({ id: '_preview', from: from.id, to: target.id, color: '', width: 2, routing, rounded: style.rounded, ...inferred }, from, target, proj).d;
      } else {
        const pts = previewRoute(from, inferred, drag.cursor);
        const dir = { x: 0, y: 0 };
        d = edgePathD({ pts, zs: pts.map(() => from.z), from: { side: 'n', t: 0 }, to: { side: 'n', t: 0 }, aDir: dir, bDir: dir }, 'orthogonal', style.rounded ?? true, proj);
      }
      preview = (
        <g pointerEvents="none">
          {target && (
            <polygon
              points={pointsAttr(footprint(target).map((q) => proj.project(q.x, q.y, target.z)))}
              fill="rgba(37,99,235,0.12)"
              stroke={ACCENT}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          )}
          <path d={d} fill="none" stroke={ACCENT} strokeWidth={2.5} strokeDasharray="7 5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" markerEnd={`url(#${idPrefix}-preview-arrow)`} />
        </g>
      );
    }
  } else if (drag?.type === 'edgeEnd') {
    const edge = edgeById.get(drag.edgeId);
    const ends = edge && edgeEnds(edge);
    if (edge && ends) {
      const { screen } = edgeGeometry(edge, ends[0], ends[1], proj);
      const fixed = drag.end === 'from' ? screen[screen.length - 1] : screen[0];
      const target = drag.target ? nodeById.get(drag.target) : undefined;
      preview = (
        <g pointerEvents="none">
          {target && (
            <polygon points={pointsAttr(footprint(target).map((q) => proj.project(q.x, q.y, target.z)))} fill="rgba(37,99,235,0.12)" stroke={ACCENT} strokeWidth={2} vectorEffect="non-scaling-stroke" />
          )}
          <line x1={fixed.x} y1={fixed.y} x2={drag.cursor.x} y2={drag.cursor.y} stroke={ACCENT} strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
        </g>
      );
    }
  } else if (drag?.type === 'marquee') {
    preview = (
      <rect
        x={Math.min(drag.start.x, drag.cur.x)}
        y={Math.min(drag.start.y, drag.cur.y)}
        width={Math.abs(drag.cur.x - drag.start.x)}
        height={Math.abs(drag.cur.y - drag.start.y)}
        fill="rgba(37,99,235,0.08)"
        stroke={ACCENT}
        strokeWidth={1}
        vectorEffect="non-scaling-stroke"
        pointerEvents="none"
      />
    );
  }

  // ----- doc badges -----
  const badgeSize = 14 / camera.zoom;
  const badgeMode = props.showDocBadges ?? 'hover';
  const shownBadges = new Set([
    ...(hoverItem ? [hoverItem] : []),
    ...selection.nodes.map((id) => `node:${id}`),
    ...selection.edges.map((id) => `edge:${id}`),
  ]);
  const badgeVisible = (key: string) => badgeMode === 'always' || (badgeMode === 'hover' && shownBadges.has(key));
  const badge = (key: string, p: Pt, title: string) =>
    badgeVisible(key) ? (
      <g key={key} className="isd-doc-badge" data-doc-badge={key} transform={`translate(${p.x} ${p.y}) scale(${1 / camera.zoom})`}>
        <title>{`Open docs: ${title}`}</title>
        <rect x={-7} y={-7} width={14} height={14} rx={3.5} />
        <path d="M-3.5,-3 H3.5 M-3.5,0 H3.5 M-3.5,3 H1" />
      </g>
    ) : null;
  const docBadges =
    badgeMode === 'never'
      ? null
      : [
          ...diagram.nodes
            .filter((n) => hasDoc(n.doc))
            .map((n) => {
              const flat = isFlat(n) || n.kind === 'sphere';
              const top = flat ? n.z : n.z + n.h;
              const pts = footprint(n).map((q) => proj.project(q.x, q.y, top));
              // Solids: beside the right corner of the top face. Areas: just inside their back corner.
              let p: Pt;
              if (flat) {
                const c = proj.project(center(n).x, center(n).y, top);
                const back = pts.reduce((a, b) => (b.y < a.y ? b : a));
                p = { x: back.x + (c.x - back.x) * 0.12, y: back.y + (c.y - back.y) * 0.12 + badgeSize };
              } else {
                const right = pts.reduce((a, b) => (b.x > a.x ? b : a));
                p = { x: right.x + badgeSize * 0.2, y: right.y - badgeSize * 0.9 };
              }
              return badge(`node:${n.id}`, p, n.label || n.kind);
            }),
          ...diagram.edges
            .filter((ed) => hasDoc(ed.doc))
            .map((ed) => {
              const ends = edgeEnds(ed);
              if (!ends) return null;
              const m = labelPoint(ed, edgeGeometry(ed, ends[0], ends[1], proj).screen);
              // Sit beside the edge label pill when there is one.
              const dx = ed.label ? pillWidth(ed.label) / 2 + 12 : 0;
              return badge(`edge:${ed.id}`, { x: m.x + dx, y: m.y - (ed.label ? 0 : badgeSize * 0.9) }, ed.label || 'connection');
            }),
        ];

  // Detail badges follow the same rule as doc badges: on hover or selection by default.
  const detailBadges = diagram.nodes
    .filter((n) => n.detail && badgeVisible(`node:${n.id}`))
    .map((n) => {
      const flat = isFlat(n) || n.kind === 'sphere';
      const top = flat ? n.z : n.z + n.h;
      const pts = footprint(n).map((q) => proj.project(q.x, q.y, top));
      // Solids: beside the left corner of the top face (the doc badge takes the right). Areas: beside the doc badge.
      let p: Pt;
      if (flat) {
        const c = proj.project(center(n).x, center(n).y, top);
        const back = pts.reduce((a, b) => (b.y < a.y ? b : a));
        p = { x: back.x + (c.x - back.x) * 0.12 + badgeSize * 1.3, y: back.y + (c.y - back.y) * 0.12 + badgeSize };
      } else {
        const left = pts.reduce((a, b) => (b.x < a.x ? b : a));
        p = { x: left.x - badgeSize * 0.2, y: left.y - badgeSize * 0.9 };
      }
      const items = n.detail!.nodes.filter((x) => x.kind !== 'text').length;
      return (
        <g key={`detail:${n.id}`} className="isd-detail-badge" data-detail-badge={n.id} transform={`translate(${p.x} ${p.y}) scale(${1 / camera.zoom})`}>
          <title>{`Open the detail diagram of ${n.label || n.kind} (${items} item${items === 1 ? '' : 's'})`}</title>
          <rect x={-7} y={-7} width={14} height={14} rx={3.5} />
          <path d="M0,-4.2 L4.2,-2 L0,0.2 L-4.2,-2 Z M-4.2,0.6 L0,2.8 L4.2,0.6 M-4.2,3.2 L0,5.4 L4.2,3.2" />
        </g>
      );
    });

  const hoverNode = hover && tool === 'connect' && !drag ? nodeById.get(hover) : undefined;

  // ----- slides: outlines on top of the picture, picked by their border or badge only -----
  // A selected slide lights up exactly what it shows, so it's clear what's on it.
  const selectedSlide = props.showSlides === false || selection.nodes.length !== 1 ? undefined : diagram.nodes.find((n) => n.id === selection.nodes[0] && isSlide(n));
  const slideMembers = selectedSlide
    ? slideContents(selectedSlide, diagram).nodes.map((m) => (
        <polygon
          key={`member-${m.id}`}
          points={pointsAttr(footprint(m).map((q) => proj.project(q.x, q.y, m.z)))}
          fill={selectedSlide.color}
          fillOpacity={isContainer(m) ? 0.06 : 0.22}
          stroke={selectedSlide.color}
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
      ))
    : null;
  const slideLayer = (props.showSlides === false ? [] : diagram.nodes.filter(isSlide)).map((n) => {
    const pts = footprint(n).map((q) => proj.project(q.x, q.y, n.z));
    const top = Math.min(...pts.map((p) => p.y));
    const corner = pts.filter((p) => p.y - top < 0.5).reduce((a, b) => (b.x < a.x ? b : a));
    const num = props.slideNumbers?.get(n.id);
    const title = `${num ? `${num}  ` : ''}${n.label?.trim() || 'Slide'}`;
    const width = textWidth(title, 11, 600) + 16;
    const selected = selection.nodes.includes(n.id);
    return (
      <g key={n.id} data-node-id={n.id} data-slide-id={n.id}>
        <SlideOutline node={n} proj={proj} selected={selected} />
        {/* A wide invisible border, so the outline is easy to grab. */}
        <polygon points={pointsAttr(pts)} fill="none" stroke="transparent" strokeWidth={12} vectorEffect="non-scaling-stroke" pointerEvents="stroke" />
        <g className="isd-slide-badge" transform={`translate(${corner.x} ${corner.y}) scale(${1 / camera.zoom})`} pointerEvents="all">
          <rect x={0} y={-26} width={width} height={20} rx={5} fill={n.color} opacity={selected ? 1 : 0.85} />
          <text x={8} y={-16} fontSize={11.5} fontWeight={600} dominantBaseline="central" fill="#fff">
            {title}
          </text>
        </g>
      </g>
    );
  });

  // Items keep the plain arrow on hover (a cursor per item flickers as the
  // pointer crosses areas and connections); the drag itself sets the cursor.
  const dragCursor =
    drag?.type === 'pan' ? (drag.moved ? 'grabbing' : undefined)
    : drag?.type === 'move' ? (drag.moved ? 'move' : undefined)
    : drag?.type === 'connect' || drag?.type === 'edgeEnd' ? 'crosshair'
    : drag?.type === 'segment' || drag?.type === 'waypoint' ? 'move'
    : undefined;
  const cursor = dragCursor ?? (spaceDown ? 'grab' : tool === 'connect' ? 'crosshair' : 'default');

  return (
    <svg
      ref={setSvg}
      className={`isd-canvas${dragCursor ? ' isd-canvas-dragging' : ''}${readOnly ? ' is-readonly' : ''}`}
      tabIndex={0}
      style={{ cursor, touchAction: 'none' }}
      onPointerDown={onPointerDown}
      onKeyDown={(e) => {
        // A selected activation bar: Delete removes just the bar, Escape lets it go.
        if (!selBar || readOnly) return;
        if (e.key === 'Escape') setSelBar(null);
        if (e.key !== 'Delete' && e.key !== 'Backspace') return;
        e.preventDefault();
        e.stopPropagation();
        const { node: id, index } = selBar;
        props.onBeginChange?.();
        updateNodes((m) => (m.id === id ? withBars(diagram, m, (bars) => bars.filter((_, i) => i !== index)) : m));
        setSelBar(null);
      }}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => setDrag(null)}
      onPointerLeave={() => setHoverItem(null)}
      onDoubleClick={onDoubleClick}
      onContextMenu={(e) => e.preventDefault()}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(DRAG_MIME)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }
      }}
      onDrop={(e) => {
        const payload = e.dataTransfer.getData(DRAG_MIME);
        if (!payload) return;
        e.preventDefault();
        props.onDropPayload?.(payload, toWorld(e.clientX, e.clientY));
      }}
    >
      <defs data-noexport="">
        <marker id={`${idPrefix}-preview-arrow`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="#2563eb" />
        </marker>
      </defs>
      <g data-camera="" transform={`translate(${camera.x} ${camera.y}) scale(${camera.zoom})`}>
        {grid}
        <g data-scene="">
          <SceneContent diagram={diagram} proj={proj} idPrefix={idPrefix} selectedEdges={selectedSet} animate={animate} />
        </g>
        <g data-noexport="" pointerEvents="none" className="isd-slides">
          {slideMembers}
          {slideLayer}
        </g>
        <g data-noexport="">
          {props.focus && <TargetHighlight target={props.focus} diagram={diagram} proj={proj} />}
          {hoverNode && (
            <g>
              <polygon
                points={pointsAttr(footprint(hoverNode).map((q) => proj.project(q.x, q.y, hoverNode.z)))}
                fill="rgba(37,99,235,0.12)"
                stroke={ACCENT}
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
              {sideHandles(hoverNode)}
            </g>
          )}
          {drag?.type === 'move' && drag.dropTarget && nodeById.get(drag.dropTarget) && (
            <polygon
              points={pointsAttr(footprint(nodeById.get(drag.dropTarget)!).map((q) => proj.project(q.x, q.y, nodeById.get(drag.dropTarget!)!.z)))}
              fill="rgba(37,99,235,0.08)"
              stroke={ACCENT}
              strokeWidth={2.5}
              strokeDasharray="8 5"
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
          )}
          <g pointerEvents="none">{overlay}</g>
          {guides.length > 0 && (
            <g pointerEvents="none" data-guides>
              {guides.map((g, i) => {
                const a = g.axis === 'x' ? proj.project(g.at, g.from - 0.4) : proj.project(g.from - 0.4, g.at);
                const b = g.axis === 'x' ? proj.project(g.at, g.to + 0.4) : proj.project(g.to + 0.4, g.at);
                return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={GUIDE_COLOR} strokeWidth={1} vectorEffect="non-scaling-stroke" />;
              })}
            </g>
          )}
          {docBadges}
          {detailBadges}
          {handles}
          {barOverlay}
          {edgeHandles}
          {preview}
        </g>
      </g>
    </svg>
  );
}
