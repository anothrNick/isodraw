import { LABEL_FONT, LABEL_LINE, LABEL_LINES, SIDE_LABEL_W, labelFont, labelLines, labelWrapWidth, pillWidth, sublabelFont, textWidth, wrapText } from './text';
import { isContainer } from './containers';
import { TILE, type Pt } from './geometry';
import { anchorPoint, autoAnchors, interpolateZ, resolveEdge, SIDE_DIR, SIDES, simplifyPath, STUB, type ResolvedEdge } from './routing';
import type { Diagram, DiagramEdge, DiagramNode, EdgeAnchor, Side } from './types';

/**
 * Routing a level's orthogonal connections together, so they read cleanly
 * (Tidy and automatic layout do it; the routes are saved as each
 * connection's bends, so moving things afterwards doesn't re-route them):
 * each goes around the items in its way, on a grid path that costs a little
 * per bend and a lot per stretch run along a track another connection already
 * uses (two lines on top of each other can't be told apart; crossing at right
 * angles is fine). A connection takes the sides of its items that make the
 * best path, unless someone set them, and several leaving the same side are
 * spread along it. Connections with bends placed by hand keep them; ones the
 * router drew before (`routed: 'auto'`) are drawn again.
 */

/** Clearance kept around items. */
const CLEAR = 0.35;
/** Grid spacing: also how far apart lines that share a stretch end up. */
const STEP = 0.5;
/** Cost of a bend, in world units of length. */
const BEND = 1.5;
/** Cost per unit of running along a track another connection uses. */
const SHARED = 6;
/** Share of that cost for running close beside another connection (under a grid step), or a grid step away: bundles are hard to follow too. */
const CLOSE = 0.6;
const NEAR = 0.25;
/** Cost per unit of running through an item's label space, on top of the length. */
const LABEL_SPACE = 4;
/**
 * Cost of crossing another line at right angles: readable, but each one costs
 * the eye something. High enough that a line won't take a long way round a
 * label if that means crossing several others.
 */
const CROSS = 2;
/** Cost of leaving a side that isn't the one facing the other end. */
const SIDE_COST = { facing: 0, across: 1.5, away: 4 };
/** Cost of each line more than a side has room for, so they spill onto another side instead of bunching up. */
const CROWD = 2.5;
/** Cost per unit of attaching away from the middle of a side. */
const SLIDE = 0.6;
/** How far past the two ends the search looks for a way around, before trying the whole level. */
const MARGIN = 5;
/** How much the search favours heading straight for the finish over trying every equal way (1 is exact). */
const GREEDY = 1.15;

/**
 * Search steps a level gets in all: a few milliseconds' work. Typical
 * diagrams use a small part of it; on very large ones the shortest
 * connections are routed first and the rest drawn the simple way. Counted in
 * steps, not time, so every machine draws the same picture.
 */
const BUDGET = 60000;
type Budget = { steps: number };

const DIRS: Pt[] = [SIDE_DIR.e, SIDE_DIR.s, SIDE_DIR.w, SIDE_DIR.n];
const dirIndex = (d: Pt) => (d.x > 0 ? 0 : d.y > 0 ? 1 : d.x < 0 ? 2 : 3);
const opposite = (i: number) => (i + 2) % 4;
const key = (v: number) => Math.round(v * 100);

type Rect = { x0: number; y0: number; x1: number; y1: number; owner?: string };

/** Items to keep clear of, bucketed by area, so checking a point looks at a few nearby ones only. */
class Walls {
  private buckets = new Map<number, Rect[]>();
  private soft = new Map<number, Rect[]>();
  private static SIZE = 4;
  /** `rects` block; `softRects` (label space, each owned by its item) cost to pass through. */
  constructor(rects: Rect[], softRects: Rect[] = []) {
    const S = Walls.SIZE;
    for (const r of softRects) {
      for (let i = Math.floor(r.x0 / S); i <= Math.floor(r.x1 / S); i++) {
        for (let j = Math.floor(r.y0 / S); j <= Math.floor(r.y1 / S); j++) {
          const k = i * 100003 + j;
          this.soft.set(k, [...(this.soft.get(k) ?? []), r]);
        }
      }
    }
    for (const r of rects) {
      for (let i = Math.floor(r.x0 / S); i <= Math.floor(r.x1 / S); i++) {
        for (let j = Math.floor(r.y0 / S); j <= Math.floor(r.y1 / S); j++) {
          const k = i * 100003 + j;
          this.buckets.set(k, [...(this.buckets.get(k) ?? []), r]);
        }
      }
    }
  }
  blocks(x: number, y: number): boolean {
    const near = this.buckets.get(Math.floor(x / Walls.SIZE) * 100003 + Math.floor(y / Walls.SIZE));
    return !!near && near.some((r) => x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1);
  }
  /** Is the point in some item's label space, other than the items in `except` (a line's own ends)? */
  costly(x: number, y: number, except: ReadonlySet<string>): boolean {
    const near = this.soft.get(Math.floor(x / Walls.SIZE) * 100003 + Math.floor(y / Walls.SIZE));
    return !!near && near.some((r) => x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1 && !(r.owner && except.has(r.owner)));
  }
}
type End = { anchor: EdgeAnchor; at: Pt; out: number; cost: number };

/** Which connections the router draws: orthogonal and curved ones between two items, without hand-placed bends or lifeline ends. */
export const routed = (e: DiagramEdge) =>
  (e.routing === 'orthogonal' || e.routing === 'curved') && !e.waypoints?.length && e.from !== e.to && e.fromAnchor?.line === undefined && e.toAnchor?.line === undefined;

/** Tracks already taken: for each horizontal (h) or vertical (v) line, the stretches used along it. */
class Tracks {
  private lines = { h: new Map<number, [number, number][]>(), v: new Map<number, [number, number][]>() };
  /** Each orientation's line positions (keys), sorted, for finding the ones nearby. */
  private sorted = { h: [] as number[], v: [] as number[] };
  add(pts: Pt[]) {
    for (let i = 1; i < pts.length; i++) {
      const [p, q] = [pts[i - 1], pts[i]];
      if (Math.abs(p.y - q.y) < 1e-6) this.put('h', p.y, p.x, q.x);
      else if (Math.abs(p.x - q.x) < 1e-6) this.put('v', p.x, p.y, q.y);
    }
  }
  private put(o: 'h' | 'v', at: number, a: number, b: number) {
    const k = key(at);
    const m = this.lines[o];
    if (!m.has(k)) {
      const list = this.sorted[o];
      list.splice(lowerBound(list, k), 0, k);
    }
    m.set(k, [...(m.get(k) ?? []), [Math.min(a, b), Math.max(a, b)]]);
  }
  /**
   * How much of a stretch is already taken, weighted: in full on its own
   * track, and by closeness on tracks less than a grid step and a bit away.
   */
  /** How many existing tracks a stretch crosses at right angles. */
  crosses(p: Pt, q: Pt): number {
    const horizontal = Math.abs(p.y - q.y) < 1e-6;
    const other = horizontal ? 'v' : 'h';
    const level = horizontal ? p.y : p.x;
    const [a, b] = horizontal ? [Math.min(p.x, q.x), Math.max(p.x, q.x)] : [Math.min(p.y, q.y), Math.max(p.y, q.y)];
    const list = this.sorted[other];
    let n = 0;
    for (let i = lowerBound(list, key(a) + 1); i < list.length && list[i] < key(b); i++) {
      for (const [lo, hi] of this.lines[other].get(list[i])!) if (level > lo + 1e-6 && level < hi - 1e-6) n++;
    }
    return n;
  }
  shared(p: Pt, q: Pt): number {
    const o = Math.abs(p.y - q.y) < 1e-6 ? 'h' : 'v';
    const line = key(o === 'h' ? p.y : p.x);
    const [a, b] = o === 'h' ? [Math.min(p.x, q.x), Math.max(p.x, q.x)] : [Math.min(p.y, q.y), Math.max(p.y, q.y)];
    const reach = key(STEP * 1.1);
    const list = this.sorted[o];
    let total = 0;
    for (let i = lowerBound(list, line - reach); i < list.length && list[i] <= line + reach; i++) {
      const gap = Math.abs(list[i] - line);
      const weight = gap < key(0.05) ? 1 : gap < key(STEP * 0.9) ? CLOSE : NEAR;
      for (const [lo, hi] of this.lines[o].get(list[i])!) total += weight * Math.max(0, Math.min(b, hi) - Math.max(a, lo));
    }
    return total;
  }
}

function lowerBound(list: number[], v: number): number {
  let [lo, hi] = [0, list.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Grid lines that cross a side, away from its corners: where lines can leave it on the grid, one each. */
function gridSlots(n: DiagramNode, side: Side): number[] {
  const [lo, hi] = side === 'n' || side === 's' ? [n.x, n.x + n.w] : [n.y, n.y + n.d];
  const out: number[] = [];
  for (let v = Math.ceil((lo + 0.2) / STEP) * STEP; v <= hi - 0.2 + 1e-9; v += STEP) out.push(Math.round(v * 1000) / 1000);
  return out;
}

/**
 * Where a connection can leave a node: the given anchor, or each side's
 * middle, costed by how it faces the other end and by how full the side
 * already is (`load`: how many lines leave it so far).
 */
function ends(n: DiagramNode, given: EdgeAnchor | undefined, other: DiagramNode, load: (side: Side) => number = () => 0): End[] {
  const sides: Side[] = given ? [given.side] : SIDES;
  const dx = other.x + other.w / 2 - (n.x + n.w / 2);
  const dy = other.y + other.d / 2 - (n.y + n.d / 2);
  return sides.map((side) => {
    const anchor = given ?? { side, t: 0.5 };
    const dir = SIDE_DIR[side];
    const toward = dir.x * dx + dir.y * dy;
    const facing = Math.abs(dir.x) ? Math.abs(dx) >= Math.abs(dy) && toward > 0 : Math.abs(dy) > Math.abs(dx) && toward > 0;
    const full = Math.max(0, load(side) + 1 - Math.max(1, gridSlots(n, side).length));
    const cost = given ? 0 : (facing ? SIDE_COST.facing : toward >= 0 ? SIDE_COST.across : SIDE_COST.away) + CROWD * full;
    return { anchor, at: anchorPoint(n, anchor), out: dirIndex(dir), cost };
  });
}

/** Working arrays for a search, reused between searches (reset to unvisited before each). */
let pool = { cost: new Float64Array(0), prev: new Int32Array(0) };
function buffers(n: number) {
  if (pool.cost.length < n) pool = { cost: new Float64Array(n), prev: new Int32Array(n) };
  pool.cost.fill(Infinity, 0, n);
  pool.prev.fill(-1, 0, n);
  return pool;
}

class Heap {
  private items: [number, number][] = [];
  get size() {
    return this.items.length;
  }
  push(cost: number, state: number) {
    const a = this.items;
    a.push([cost, state]);
    for (let i = a.length - 1; i > 0; ) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): [number, number] {
    const a = this.items;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      for (let i = 0; ; ) {
        const [l, r] = [2 * i + 1, 2 * i + 2];
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

/** Coordinates along one axis: the grid in a range, plus the exact ones the ends need. */
function axis(lo: number, hi: number, exact: number[]): number[] {
  const out = new Set<number>();
  for (let v = Math.floor(lo / STEP) * STEP; v <= hi + 1e-9; v += STEP) out.add(Math.round(v * 1000) / 1000);
  for (const v of exact) out.add(Math.round(v * 1000) / 1000);
  return [...out].sort((a, b) => a - b);
}

/** The cheapest grid path from any start to any finish, as world points from start to finish (excluding the anchors). */
function search(starts: End[], finishes: End[], walls: Walls, tracks: Tracks, window: Rect, budget: Budget, except: ReadonlySet<string>) {
  const lead = (e: End) => ({ x: e.at.x + DIRS[e.out].x * STUB, y: e.at.y + DIRS[e.out].y * STUB });
  const S = starts.map(lead);
  const F = finishes.map(lead);
  const xs = axis(window.x0, window.x1, [...S, ...F].map((p) => p.x));
  const ys = axis(window.y0, window.y1, [...S, ...F].map((p) => p.y));
  const nx = xs.length;
  const ny = ys.length;
  // Whether each grid point is clear, worked out only for the points the search reaches (0 unknown, 1 clear, 2 blocked).
  const seen = new Uint8Array(nx * ny);
  const clear = (cell: number) => {
    if (!seen[cell]) seen[cell] = walls.blocks(xs[cell % nx], ys[Math.floor(cell / nx)]) ? 2 : 1;
    return seen[cell] === 1;
  };
  // A* estimate: the grid distance to the nearest finish, weighted a little (GREEDY) so the search
  // heads for it rather than trying every equally short way; paths come out at most a few percent longer.
  const estimate = (i: number, j: number) => {
    let m = Infinity;
    for (const f of F) m = Math.min(m, Math.abs(f.x - xs[i]) + Math.abs(f.y - ys[j]));
    return m * GREEDY;
  };
  const ix = new Map(xs.map((v, i) => [Math.round(v * 1000), i]));
  const iy = new Map(ys.map((v, i) => [Math.round(v * 1000), i]));
  const at = (p: Pt) => (iy.get(Math.round(p.y * 1000))! * nx + ix.get(Math.round(p.x * 1000))!);

  const { cost, prev } = buffers(nx * ny * 4);
  const heap = new Heap();
  starts.forEach((s, k) => {
    const cell = at(S[k]);
    if (!clear(cell)) return;
    const st = cell * 4 + s.out;
    if (s.cost < cost[st]) {
      cost[st] = s.cost;
      heap.push(s.cost + estimate(cell % nx, Math.floor(cell / nx)), st);
    }
  });
  const goals = new Map<number, number[]>();
  finishes.forEach((_, k) => {
    const cell = at(F[k]);
    if (clear(cell)) goals.set(cell, [...(goals.get(cell) ?? []), k]);
  });

  let best = Infinity;
  let bestState = -1;
  let bestFinish = -1;
  while (heap.size) {
    if (budget.steps-- <= 0) return null;
    const [f, st] = heap.pop();
    if (f >= best) break;
    const c = cost[st];
    const cell = st >> 2;
    if (f > c + estimate(cell % nx, Math.floor(cell / nx)) + 1e-6) continue;
    const dir = st & 3;
    for (const k of goals.get(cell) ?? []) {
      // Arrive heading into the node (against its side's outward direction).
      const into = opposite(finishes[k].out);
      if (dir === finishes[k].out) continue;
      const total = c + (dir === into ? 0 : BEND) + finishes[k].cost;
      if (total < best) [best, bestState, bestFinish] = [total, st, k];
    }
    const [i, j] = [cell % nx, Math.floor(cell / nx)];
    for (let nd = 0; nd < 4; nd++) {
      if (nd === opposite(dir)) continue;
      const [ni, nj] = [i + (nd === 0 ? 1 : nd === 2 ? -1 : 0), j + (nd === 1 ? 1 : nd === 3 ? -1 : 0)];
      if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue;
      const next = nj * nx + ni;
      if (!clear(next)) continue;
      const p = { x: xs[i], y: ys[j] };
      const q = { x: xs[ni], y: ys[nj] };
      const len = Math.abs(q.x - p.x) + Math.abs(q.y - p.y);
      const label = walls.costly((p.x + q.x) / 2, (p.y + q.y) / 2, except) ? LABEL_SPACE * len : 0;
      const step = len + (nd === dir ? 0 : BEND) + SHARED * tracks.shared(p, q) + label + CROSS * tracks.crosses(p, q);
      const ns = next * 4 + nd;
      if (c + step < cost[ns]) {
        cost[ns] = c + step;
        prev[ns] = st;
        heap.push(c + step + estimate(ni, nj) - (c + step) * 1e-6, ns);
      }
    }
  }
  if (bestState < 0) return null;
  const path: Pt[] = [];
  let first = bestState;
  for (let st = bestState; st >= 0; st = prev[st]) {
    const cell = st >> 2;
    path.push({ x: xs[cell % nx], y: ys[Math.floor(cell / nx)] });
    first = st;
  }
  path.reverse();
  const start = starts.findIndex((s, k) => at(S[k]) * 4 + s.out === first);
  return { path, start: starts[Math.max(0, start)], finish: finishes[bestFinish] };
}

const bounds = (pts: Pt[], pad: number): Rect => ({
  x0: Math.min(...pts.map((p) => p.x)) - pad,
  y0: Math.min(...pts.map((p) => p.y)) - pad,
  x1: Math.max(...pts.map((p) => p.x)) + pad,
  y1: Math.max(...pts.map((p) => p.y)) + pad,
});

function route(a: DiagramNode, b: DiagramNode, from: End[], to: End[], walls: Walls, tracks: Tracks, level: Rect, budget: Budget, wide = true) {
  const pts = [...from, ...to].map((e) => e.at);
  const own = new Set([a.id, b.id]);
  const near = search(from, to, walls, tracks, bounds(pts, MARGIN), budget, own);
  const found =
    near ??
    (wide
      ? search(from, to, walls, tracks, { x0: Math.min(level.x0, ...pts.map((p) => p.x)) - MARGIN, y0: Math.min(level.y0, ...pts.map((p) => p.y)) - MARGIN, x1: Math.max(level.x1, ...pts.map((p) => p.x)) + MARGIN, y1: Math.max(level.y1, ...pts.map((p) => p.y)) + MARGIN }, budget, own)
      : null);
  if (!found) return null;
  const { path, start, finish } = found;
  const pts2 = simplifyPath([start.at, ...path, finish.at]);
  return {
    pts: pts2,
    zs: interpolateZ(pts2, a.z, b.z),
    from: start.anchor,
    to: finish.anchor,
    aDir: DIRS[start.out],
    bDir: DIRS[finish.out],
  } satisfies ResolvedEdge;
}

/**
 * Route a level's orthogonal connections and save each route on its
 * connection: the anchors and bends, marked `routed: 'auto'`. Connections a
 * person shaped (bends without the mark), curves, straight lines and
 * lifeline messages are left as they are.
 */
export function routeLevel(d: Diagram): Diagram {
  // What the router drew last time is its to redo.
  const fresh = d.edges.map((e) => {
    if (e.routed !== 'auto') return e;
    const { waypoints: _w, fromAnchor: _f, toAnchor: _t, routed: _r, ...rest } = e;
    return rest;
  });
  const routes = computeRoutes({ nodes: d.nodes, edges: fresh });
  const edges = fresh.map((e, i) => {
    const r = routes.get(e.id);
    // The old route, if this one couldn't be routed (the level ran out of search budget).
    if (!r) return d.edges[i].routed === 'auto' && e !== d.edges[i] ? d.edges[i] : e;
    return { ...e, fromAnchor: r.from, toAnchor: r.to, waypoints: r.pts.slice(1, -1).map((p) => ({ x: round(p.x), y: round(p.y) })), routed: 'auto' as const };
  });
  return placeLabels({ ...d, edges });
}

/** How many search steps live routing gets per change (less than Tidy), and per frame while dragging. */
const LIVE_BUDGET = 25000;
const QUICK_BUDGET = 6000;

/** Can the router redraw this connection: it isn't shaped by hand (no bends, or bends the router drew). */
export const autoRouted = (e: DiagramEdge) =>
  (e.routing === 'orthogonal' || e.routing === 'curved') && (e.routed === 'auto' || !e.waypoints?.length) && e.from !== e.to && e.fromAnchor?.line === undefined && e.toAnchor?.line === undefined;

const sameBox = (a: DiagramNode, b: DiagramNode) => a.x === b.x && a.y === b.y && a.w === b.w && a.d === b.d && a.z === b.z && a.kind === b.kind;
const stripRoute = (e: DiagramEdge): DiagramEdge => {
  if (e.routed !== 'auto') return e;
  const { waypoints: _w, fromAnchor: _f, toAnchor: _t, routed: _r, ...rest } = e;
  return rest;
};

/**
 * Keep connections clear of things as the diagram changes: after an edit
 * from `prev` to `next` (one level), the connections the router may redraw
 * are routed again around what's in their way when they're new, when an item
 * at either end moved or resized, or when an item that moved now sits on
 * their line. Connections shaped by hand, straight lines and sequence
 * messages are left alone, as is everything else, so lines don't jump about.
 * `quick` (each frame of a drag): only the moving items' own lines, with a
 * smaller search; the full pass runs when the drag ends.
 */
export function liveRoute(prev: Diagram, next: Diagram, opts: { quick?: boolean } = {}): Diagram {
  if (prev === next) return next;
  const before = new Map(prev.nodes.map((n) => [n.id, n]));
  const moved = next.nodes.filter((n) => {
    const b = before.get(n.id);
    return !b || !sameBox(b, n);
  });
  const oldEdges = new Map(prev.edges.map((e) => [e.id, e]));
  const changedEdge = (e: DiagramEdge) => {
    const o = oldEdges.get(e.id);
    return !o || o.from !== e.from || o.to !== e.to || o.routing !== e.routing || (o.waypoints?.length && !e.waypoints?.length && !e.routed);
  };
  if (!moved.length && !next.edges.some(changedEdge) && prev.nodes.length === next.nodes.length) return next;
  const movedIds = new Set(moved.map((n) => n.id));
  const byId = new Map(next.nodes.map((n) => [n.id, n]));
  const solidMoved = moved.filter((n) => !isContainer(n) && n.kind !== 'text' && n.kind !== 'slide');
  const boxes = solidMoved.map((n) => ({ x0: n.x - CLEAR, y0: n.y - CLEAR, x1: n.x + n.w + CLEAR, y1: n.y + n.d + CLEAR }));
  const segs = (pts: Pt[]) => pts.slice(1).map((p, i) => [pts[i], p] as [Pt, Pt]);
  const only = new Set<string>();
  for (const e of next.edges) {
    if (!autoRouted(e) || !byId.has(e.from) || !byId.has(e.to)) continue;
    if (changedEdge(e) || movedIds.has(e.from) || movedIds.has(e.to)) {
      only.add(e.id);
      continue;
    }
    // Something moved onto this line (checked when a change is done, not on every frame of a drag).
    if (boxes.length && !opts.quick) {
      const pts = resolveEdge(e, byId.get(e.from)!, byId.get(e.to)!).pts;
      if (segs(pts).some((sg) => boxes.some((b) => segmentHits(sg, b)))) only.add(e.id);
    }
  }
  if (!only.size) return next;
  const fresh = next.edges.map((e) => (only.has(e.id) ? stripRoute(e) : e));
  const routes = computeRoutes({ nodes: next.nodes, edges: fresh }, only, opts.quick ? QUICK_BUDGET : LIVE_BUDGET, opts.quick);
  const edges = fresh.map((e, i) => {
    const r = routes.get(e.id);
    if (!only.has(e.id)) return e;
    // Couldn't route it (out of budget): keep what it had.
    if (!r) return next.edges[i];
    return { ...e, fromAnchor: r.from, toAnchor: r.to, waypoints: r.pts.slice(1, -1).map((p) => ({ x: round(p.x), y: round(p.y) })), routed: 'auto' as const };
  });
  return placeLabels({ ...next, edges }, only);
}

// ---------- labels ----------

/**
 * Where an item's label sits, in world units, as it's drawn in the flat view:
 * under its footprint (centred) unless `labelPosition` puts it above, beside
 * or on the item. A label on the item, or hidden, takes no room of its own.
 */
export function itemLabelBox(n: DiagramNode): Rect {
  const cx = n.x + n.w / 2;
  const cy = n.y + n.d / 2;
  const pos = n.labelPosition;
  if (pos === 'hidden' || pos === 'inside') return { x0: cx, y0: cy, x1: cx, y1: cy };
  const font = labelFont(n.labelSize);
  const side = pos === 'left' || pos === 'right';
  // Wrapped as it's drawn: to about the item's width (a footprint unit is ~TILE px across in 2D).
  const lines = side ? wrapText(n.label!, (SIDE_LABEL_W * font) / LABEL_FONT, font, LABEL_LINES) : labelLines(n.label!, n.w * TILE, font);
  const subFont = sublabelFont(font);
  const sub = n.sublabel?.trim();
  const widest = Math.max(...lines.map((l) => textWidth(l, font)), sub ? Math.min(textWidth(sub, subFont, 500), labelWrapWidth(n.w * TILE, font)) : 0);
  const h = (lines.length * font + (sub ? subFont : 0)) * (LABEL_LINE / LABEL_FONT) / TILE;
  const w = Math.max(1, widest / TILE) / 2 + 0.2;
  if (pos === 'left') return { x0: n.x - 0.25 - 2 * w, y0: cy - h / 2, x1: n.x - 0.05, y1: cy + h / 2 };
  if (pos === 'right') return { x0: n.x + n.w + 0.05, y0: cy - h / 2, x1: n.x + n.w + 0.25 + 2 * w, y1: cy + h / 2 };
  if (pos === 'above') return { x0: cx - w, y0: n.y - 0.4 - h, x1: cx + w, y1: n.y };
  return { x0: cx - w, y0: n.y + n.d, x1: cx + w, y1: n.y + n.d + 0.4 + h };
}

/** A connection label a person put in place: Tidy and live routing leave it where it is. */
export const labelPlaced = (e: DiagramEdge) => e.labelOffset !== undefined;

/** The point a fraction `t` of the way along a polyline, by length. */
export function pointAlong(pts: Pt[], t: number): Pt {
  const lens = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y));
  let left = lens.reduce((a, b) => a + b, 0) * Math.min(1, Math.max(0, t));
  for (let i = 0; i < lens.length; i++) {
    if (left <= lens[i] && lens[i] > 0) {
      const k = left / lens[i];
      return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * k, y: pts[i].y + (pts[i + 1].y - pts[i].y) * k };
    }
    left -= lens[i];
  }
  return pts[pts.length - 1] ?? pts[0];
}

/** A connection label's pill around a point, in world units (the pill is drawn in screen pixels). */
export function labelBox(label: string, at: Pt): Rect {
  const w = pillWidth(label) / TILE / 2;
  const h = 18 / TILE / 2;
  return { x0: at.x - w, y0: at.y - h, x1: at.x + w, y1: at.y + h };
}

const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
/** Does a segment pass through a box? */
function segmentHits([p, q]: [Pt, Pt], b: Rect): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  for (const [pp, qq] of [[-dx, p.x - b.x0], [dx, b.x1 - p.x], [-dy, p.y - b.y0], [dy, b.y1 - p.y]] as const) {
    if (pp === 0) {
      if (qq < 0) return false;
      continue;
    }
    const t = qq / pp;
    if (pp < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return true;
}

/** What a label sitting somewhere costs: on an item, across a line, on another label. */
const ON_ITEM = 10;
const ON_LINE = 4;
const ON_LABEL = 6;
/** Per unit of distance along the line from its middle, so labels stay near the middle when they can. */
const OFF_MIDDLE = 0.6;

/**
 * Put each connection's label at the clearest spot along its line, from a
 * fifth of the way along to four fifths: off items (and their labels), off
 * other lines, and off labels already placed. Saved as `labelT`.
 */
export function placeLabels(d: Diagram, only?: ReadonlySet<string>): Diagram {
  const byId = new Map(d.nodes.map((n) => [n.id, n]));
  const solid = d.nodes.filter((n) => !isContainer(n) && n.kind !== 'text' && n.kind !== 'slide');
  const boxes: Rect[] = [...solid.map((n) => ({ x0: n.x, y0: n.y, x1: n.x + n.w, y1: n.y + n.d })), ...solid.filter((n) => n.label).map(itemLabelBox)];
  const lines = d.edges
    .filter((e) => e.from !== e.to && byId.has(e.from) && byId.has(e.to))
    .map((e) => ({ e, pts: resolveEdge(e, byId.get(e.from)!, byId.get(e.to)!).pts }));
  const segs = (pts: Pt[]) => pts.slice(1).map((p, i) => [pts[i], p] as [Pt, Pt]);
  const placed: Rect[] = [];
  const at = new Map<string, number>();
  // Longest lines first: they have the most room to give.
  const length = (pts: Pt[]) => segs(pts).reduce((t, [p, q]) => t + Math.hypot(q.x - p.x, q.y - p.y), 0);
  // Labels that stay put are in the way of the ones being placed.
  // So are labels a person put in place.
  const moves = (e: DiagramEdge) => !!e.label && !labelPlaced(e) && (!only || only.has(e.id));
  for (const l of lines) if (l.e.label && !moves(l.e)) placed.push(labelBox(l.e.label, pointAlong(l.pts, l.e.labelT ?? 0.5)));
  for (const { e, pts } of [...lines].filter((l) => moves(l.e)).sort((p, q) => length(q.pts) - length(p.pts))) {
    let best = { t: 0.5, cost: Infinity };
    for (let t = 0.2; t <= 0.8 + 1e-9; t += 0.05) {
      const box = labelBox(e.label!, pointAlong(pts, t));
      let cost = OFF_MIDDLE * Math.abs(t - 0.5) * length(pts);
      for (const b of boxes) if (overlaps(box, b)) cost += ON_ITEM;
      for (const l of lines) if (l.e !== e && segs(l.pts).some((sg) => segmentHits(sg, box))) cost += ON_LINE;
      for (const b of placed) if (overlaps(box, b)) cost += ON_LABEL;
      if (cost < best.cost - 1e-9) best = { t: Math.round(t * 100) / 100, cost };
    }
    placed.push(labelBox(e.label!, pointAlong(pts, best.t)));
    at.set(e.id, best.t);
  }
  return { ...d, edges: d.edges.map((e) => (at.has(e.id) ? { ...e, labelT: at.get(e.id) } : e)) };
}

const round = (v: number) => Math.round(v * 1000) / 1000;

/**
 * Routes for a level's routable connections, or only for those in `only`
 * (the others are left as drawn, and the routed ones keep off their tracks).
 */
function computeRoutes(d: Pick<Diagram, 'nodes' | 'edges'>, only?: ReadonlySet<string>, steps = BUDGET, quick = false): Map<string, ResolvedEdge> {
  const byId = new Map(d.nodes.map((n) => [n.id, n]));
  const solid = d.nodes.filter((n) => !isContainer(n) && n.kind !== 'text' && n.kind !== 'slide');
  const walls = new Walls(
    solid.map((n) => ({ x0: n.x - CLEAR, y0: n.y - CLEAR, x1: n.x + n.w + CLEAR, y1: n.y + n.d + CLEAR })),
    // The label under each item: dear to run through (an item's own lines may leave through its own).
    solid.filter((n) => n.label).map((n) => ({ ...itemLabelBox(n), owner: n.id })),
  );
  const level = solid.length ? bounds(solid.flatMap((n) => [{ x: n.x, y: n.y }, { x: n.x + n.w, y: n.y + n.d }]), 0) : { x0: 0, y0: 0, x1: 0, y1: 0 };
  const edges = d.edges.filter((e) => routed(e) && byId.has(e.from) && byId.has(e.to) && (!only || only.has(e.id)));
  const out = new Map<string, ResolvedEdge>();
  const budget = { steps };
  // Lines that stay as they are: their stretches count as taken, and their ends as using their sides.
  const kept = only ? d.edges.filter((e) => !only.has(e.id) && byId.has(e.from) && byId.has(e.to) && e.from !== e.to) : [];
  const keptPaths = kept.map((e) => ({ e, r: resolveEdge(e, byId.get(e.from)!, byId.get(e.to)!) }));

  // First pass: the best sides for each connection, routed on its own, avoiding sides that are full.
  const load = new Map<string, number>();
  const loadOf = (n: DiagramNode) => (side: Side) => load.get(`${n.id}:${side}`) ?? 0;
  for (const { e, r } of keptPaths) {
    load.set(`${e.from}:${r.from.side}`, (load.get(`${e.from}:${r.from.side}`) ?? 0) + 1);
    load.set(`${e.to}:${r.to.side}`, (load.get(`${e.to}:${r.to.side}`) ?? 0) + 1);
  }
  const sides = new Map<string, [EdgeAnchor, EdgeAnchor]>();
  for (const e of edges) {
    const [a, b] = [byId.get(e.from)!, byId.get(e.to)!];
    // Quick (mid-drag): take the sides that face each other rather than searching for the best.
    if (quick) {
      const [f, t] = autoAnchors(a, b);
      sides.set(e.id, [e.fromAnchor ?? f, e.toAnchor ?? t]);
      continue;
    }
    // Choosing sides only needs a look nearby; without one, take the sides that face each other.
    const r = route(a, b, ends(a, e.fromAnchor, b, loadOf(a)), ends(b, e.toAnchor, a, loadOf(b)), walls, new Tracks(), level, budget, false);
    if (!r) {
      const [f, t] = autoAnchors(a, b);
      sides.set(e.id, [e.fromAnchor ?? f, e.toAnchor ?? t]);
      continue;
    }
    sides.set(e.id, [r.from, r.to]);
    if (!e.fromAnchor) load.set(`${a.id}:${r.from.side}`, loadOf(a)(r.from.side) + 1);
    if (!e.toAnchor) load.set(`${b.id}:${r.to.side}`, loadOf(b)(r.to.side) + 1);
  }

  // Spread connections that leave the same side along it, in the order of where they're going:
  // on grid lines where there's room, so lines leave at least a grid step apart.
  const slots = new Map<string, { id: string; end: 0 | 1; along: number }[]>();
  for (const e of edges) {
    const s = sides.get(e.id);
    if (!s) continue;
    ([0, 1] as const).forEach((end) => {
      if ((end === 0 ? e.fromAnchor : e.toAnchor) !== undefined) return;
      const [self, other] = end === 0 ? [byId.get(e.from)!, byId.get(e.to)!] : [byId.get(e.to)!, byId.get(e.from)!];
      const side = s[end].side;
      const along = side === 'n' || side === 's' ? other.x + other.w / 2 : other.y + other.d / 2;
      const k = `${self.id}:${side}`;
      slots.set(k, [...(slots.get(k) ?? []), { id: e.id, end, along }]);
    });
  }
  const t = new Map<string, number>();
  for (const [k, list] of slots) {
    list.sort((p, q) => p.along - q.along);
    const [id, side] = k.split(':') as [string, Side];
    const n = byId.get(id)!;
    const grid = gridSlots(n, side);
    const [lo, span] = side === 'n' || side === 's' ? [n.x, n.w] : [n.y, n.d];
    const mid = lo + span / 2;
    list.forEach((s, i) => {
      let at: number;
      if (!grid.length || list.length > grid.length) at = lo + (span * (i + 1)) / (list.length + 1);
      else if (list.length === 1) at = grid.reduce((best, v) => (Math.abs(v - mid) < Math.abs(best - mid) ? v : best));
      else at = grid[Math.floor(((i + 0.5) * grid.length) / list.length)];
      t.set(`${s.id}:${s.end}`, (at - lo) / span);
    });
  }

  // Second pass: route for real, shortest first, each keeping off the tracks the others took.
  const tracks = new Tracks();
  for (const { e, r } of keptPaths) if (e.routing !== 'straight') tracks.add(r.pts);
  const length = (e: DiagramEdge) => {
    const [a, b] = [byId.get(e.from)!, byId.get(e.to)!];
    return Math.abs(a.x + a.w / 2 - b.x - b.w / 2) + Math.abs(a.y + a.d / 2 - b.y - b.d / 2);
  };
  for (const e of [...edges].sort((p, q) => length(p) - length(q))) {
    const [a, b] = [byId.get(e.from)!, byId.get(e.to)!];
    const s = sides.get(e.id);
    // An end whose side it has to itself can attach anywhere along it on the grid (a little dearer away
    // from the middle), so it can dodge a line coming the other way; shared sides keep their slots.
    const options = (end: 0 | 1, n: DiagramNode, other: DiagramNode, given: EdgeAnchor | undefined): End[] => {
      if (given || !s) return ends(n, given, other);
      const side = s[end].side;
      const own = (slots.get(`${n.id}:${side}`)?.length ?? 0) <= 1;
      const grid = gridSlots(n, side);
      const [lo, span] = side === 'n' || side === 's' ? [n.x, n.w] : [n.y, n.d];
      if (!own || grid.length < 2) return ends(n, { side, t: t.get(`${e.id}:${end}`) ?? 0.5 }, other);
      return grid.map((v) => ({ ...ends(n, { side, t: (v - lo) / span }, other)[0], cost: SLIDE * Math.abs(v - (lo + span / 2)) }));
    };
    const r = route(a, b, options(0, a, b, e.fromAnchor), options(1, b, a, e.toAnchor), walls, tracks, level, budget, !quick);
    if (!r) continue;
    tracks.add(r.pts);
    out.set(e.id, r);
  }

  return out;
}
