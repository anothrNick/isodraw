/**
 * Aligning and spacing items, and the guides that snap a dragged item to the
 * edges and centers of the others. Everything works on the ground plane in
 * world units: x grows to the east (right in 2D), y to the south (down in 2D).
 */
import type { DiagramNode, Point } from './types';

export type AlignMode = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom';
export type Axis = 'x' | 'y';

interface Box {
  id: string;
  x: number;
  y: number;
  w: number;
  d: number;
}

/**
 * How far to move each item to line them up: on the selection's left, right
 * or center (x), or its top, bottom or middle (y). Locked items stay put, and
 * when any are selected the others line up on them.
 */
export function alignMoves(items: DiagramNode[], mode: AlignMode): Map<string, Point> {
  const moves = new Map<string, Point>();
  if (items.length < 2) return moves;
  const anchors = items.some((n) => n.locked) ? items.filter((n) => n.locked) : items;
  const x0 = Math.min(...anchors.map((n) => n.x));
  const x1 = Math.max(...anchors.map((n) => n.x + n.w));
  const y0 = Math.min(...anchors.map((n) => n.y));
  const y1 = Math.max(...anchors.map((n) => n.y + n.d));
  for (const n of items) {
    if (n.locked) continue;
    let dx = 0;
    let dy = 0;
    if (mode === 'left') dx = x0 - n.x;
    if (mode === 'right') dx = x1 - (n.x + n.w);
    if (mode === 'hcenter') dx = (x0 + x1) / 2 - (n.x + n.w / 2);
    if (mode === 'top') dy = y0 - n.y;
    if (mode === 'bottom') dy = y1 - (n.y + n.d);
    if (mode === 'vcenter') dy = (y0 + y1) / 2 - (n.y + n.d / 2);
    if (Math.abs(dx) > 1e-9 || Math.abs(dy) > 1e-9) moves.set(n.id, { x: round(dx), y: round(dy) });
  }
  return moves;
}

/**
 * Even gaps between items along an axis: the first and last stay where they
 * are, and the ones between move so the space between neighbors is the same.
 */
export function distributeMoves(items: DiagramNode[], axis: Axis): Map<string, Point> {
  const moves = new Map<string, Point>();
  if (items.length < 3) return moves;
  const pos = (n: Box) => (axis === 'x' ? n.x : n.y);
  const size = (n: Box) => (axis === 'x' ? n.w : n.d);
  const sorted = [...items].sort((a, b) => pos(a) + size(a) / 2 - (pos(b) + size(b) / 2));
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const span = pos(last) + size(last) - pos(first);
  const used = sorted.reduce((t, n) => t + size(n), 0);
  const gap = (span - used) / (sorted.length - 1);
  let at = pos(first) + size(first) + gap;
  for (const n of sorted.slice(1, -1)) {
    const d = round(at - pos(n));
    if (!n.locked && Math.abs(d) > 1e-9) moves.set(n.id, axis === 'x' ? { x: d, y: 0 } : { x: 0, y: d });
    at += size(n) + gap;
  }
  return moves;
}

const round = (v: number) => Math.round(v * 1000) / 1000;

/** A guide line shown while dragging: an x (vertical in 2D) or y line, and the stretch it spans. */
export interface Guide {
  axis: Axis;
  at: number;
  from: number;
  to: number;
}

/**
 * Snap a moving box to the edges and centers of the others, when one is
 * within `tolerance` world units. Returns how far to shift the box (on each
 * axis separately) and the guides to draw.
 */
export function snapToGuides(moving: Box, others: Box[], tolerance: number): { dx: number; dy: number; guides: Guide[] } {
  const lines = (b: Box, axis: Axis) => (axis === 'x' ? [b.x, b.x + b.w / 2, b.x + b.w] : [b.y, b.y + b.d / 2, b.y + b.d]);
  const result = { dx: 0, dy: 0, guides: [] as Guide[] };
  for (const axis of ['x', 'y'] as Axis[]) {
    const mine = lines(moving, axis);
    let best: { delta: number; at: number } | null = null;
    for (const o of others) {
      for (const theirs of lines(o, axis)) {
        for (const m of mine) {
          const delta = theirs - m;
          if (Math.abs(delta) <= tolerance && (!best || Math.abs(delta) < Math.abs(best.delta) - 1e-9)) best = { delta, at: theirs };
        }
      }
    }
    if (!best) continue;
    if (axis === 'x') result.dx = best.delta;
    else result.dy = best.delta;
    // Draw the guide across every item that shares the line, the moved box included.
    const snapped = { ...moving, x: moving.x + (axis === 'x' ? best.delta : 0), y: moving.y + (axis === 'y' ? best.delta : 0) };
    const on = [snapped, ...others].filter((b) => lines(b, axis).some((v) => Math.abs(v - best!.at) < 1e-6));
    const cross = (b: Box): [number, number] => (axis === 'x' ? [b.y, b.y + b.d] : [b.x, b.x + b.w]);
    result.guides.push({ axis, at: best.at, from: Math.min(...on.map((b) => cross(b)[0])), to: Math.max(...on.map((b) => cross(b)[1])) });
  }
  return result;
}
