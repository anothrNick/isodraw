import { describe, expect, it } from 'vitest';
import { Projector } from './geometry';
import { createEdge, createShape } from './shapes';
import { frameAlong, itemScreenBox, labelPoint, nearestAlong, nodeLabelLayout } from './render';
import { itemLabelBox, placeLabels } from './autoRoute';
import type { Diagram } from './types';

const flat = new Projector('2d', 0);
const iso = new Projector('3d', 0);
const block = (extra = {}) => ({ ...createShape('block', 0, 0), id: 'b', x: 0, y: 0, w: 2, d: 2, label: 'Orders service', ...extra });

describe('nodeLabelLayout', () => {
  it('puts a short label on a flat block and a long one below it', () => {
    expect(nodeLabelLayout(block(), flat)!.inside).toBe(true);
    const long = nodeLabelLayout(block({ label: 'Customer identity and access management service' }), flat)!;
    expect(long.inside).toBe(false);
    expect(long.box.y).toBeGreaterThan(itemScreenBox(block(), flat).y1);
  });
  it('sits above, left of or right of the item when asked', () => {
    for (const proj of [flat, iso]) {
      const box = itemScreenBox(block(), proj);
      const above = nodeLabelLayout(block({ labelPosition: 'above' }), proj)!;
      expect(above.box.y + above.box.h).toBeLessThan(box.y0);
      const left = nodeLabelLayout(block({ labelPosition: 'left' }), proj)!;
      expect(left.anchor).toBe('end');
      expect(left.box.x + left.box.w).toBeLessThan(box.x0);
      const right = nodeLabelLayout(block({ labelPosition: 'right' }), proj)!;
      expect(right.box.x).toBeGreaterThan(box.x1);
    }
  });
  it('draws nothing for a hidden label', () => {
    expect(nodeLabelLayout(block({ labelPosition: 'hidden' }), flat)).toBeNull();
  });
  it('grows with the label size and adds the sublabel as a smaller line', () => {
    const m = nodeLabelLayout(block({ labelPosition: 'below' }), iso)!;
    const l = nodeLabelLayout(block({ labelPosition: 'below', labelSize: 'l' }), iso)!;
    expect(l.font).toBeGreaterThan(m.font);
    expect(l.box.h).toBeGreaterThan(m.box.h);
    const sub = nodeLabelLayout(block({ labelPosition: 'below', sublabel: 'PostgreSQL 16' }), iso)!;
    expect(sub.sub).toBe('PostgreSQL 16');
    expect(sub.subFont).toBeLessThan(sub.font);
    expect(sub.box.h).toBeGreaterThan(m.box.h);
  });
  it('keeps the medium label exactly where it was', () => {
    const l = nodeLabelLayout(block({ label: 'A very long label for the iso view', labelPosition: undefined }), iso)!;
    const box = itemScreenBox(block(), iso);
    expect(l.y).toBeCloseTo(box.y1 + 15, 0);
  });
});

describe('connection labels', () => {
  const line = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
  it('finds a point and its normal along a line', () => {
    const f = frameAlong(line, 0.25);
    expect(f.p).toEqual({ x: 50, y: 0 });
    expect(f.n.y).toBeCloseTo(1);
  });
  it('finds the nearest spot on the line, and how far off it is', () => {
    const near = nearestAlong(line, { x: 50, y: 20 });
    expect(near.t).toBeCloseTo(0.25);
    expect(near.off).toBeCloseTo(20);
    expect(nearestAlong(line, { x: 120, y: 50 }).off).toBeCloseTo(-20);
  });
  it('places the label off the line by its offset', () => {
    const e = { ...createEdge('a', 'b'), labelT: 0.25, labelOffset: -16 };
    expect(labelPoint(e, line)).toEqual({ x: 50, y: -16 });
  });
});

describe('labels and the router', () => {
  it('knows where a placed item label sits', () => {
    const n = block({ x: 4, y: 4, labelPosition: 'right' });
    expect(itemLabelBox(n).x0).toBeGreaterThan(6);
    expect(itemLabelBox(block({ x: 4, y: 4, labelPosition: 'above' })).y1).toBeLessThanOrEqual(4);
    const hidden = itemLabelBox(block({ labelPosition: 'hidden' }));
    expect(hidden.x1 - hidden.x0).toBe(0);
  });
  it('leaves a connection label a person placed where it is', () => {
    const a = { ...createShape('block', 0, 0), id: 'a', x: 0, y: 0, w: 2, d: 2 };
    const b = { ...createShape('block', 0, 0), id: 'b', x: 12, y: 0, w: 2, d: 2 };
    const d: Diagram = {
      version: 1,
      nodes: [a, b],
      edges: [
        { ...createEdge('a', 'b'), id: 'placed', label: 'HTTPS', labelT: 0.9, labelOffset: 0 },
        { ...createEdge('b', 'a'), id: 'free', label: 'events', labelT: 0.9 },
      ],
    };
    const out = placeLabels(d);
    expect(out.edges[0].labelT).toBe(0.9);
    expect(out.edges[1].labelT).not.toBe(0.9);
  });
});
