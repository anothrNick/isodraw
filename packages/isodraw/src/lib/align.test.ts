import { describe, expect, it } from 'vitest';
import { alignMoves, distributeMoves, snapToGuides } from './align';
import { createShape } from './shapes';

const at = (x: number, y: number, w = 2, d = 2, extra = {}) => ({ ...createShape('block', 0, 0), x, y, w, d, ...extra });

describe('alignMoves', () => {
  it('lines items up on the leftmost edge', () => {
    const a = at(0, 0);
    const b = at(3, 4);
    const m = alignMoves([a, b], 'left');
    expect(m.has(a.id)).toBe(false);
    expect(m.get(b.id)).toEqual({ x: -3, y: 0 });
  });
  it('centers on the middle of the selection', () => {
    const a = at(0, 0, 2, 2);
    const b = at(0, 6, 4, 2);
    expect(alignMoves([a, b], 'hcenter').get(a.id)).toEqual({ x: 1, y: 0 });
  });
  it('lines up on locked items, which stay put', () => {
    const a = at(5, 0, 2, 2, { locked: true });
    const b = at(0, 3);
    const m = alignMoves([a, b], 'top');
    expect(m.has(a.id)).toBe(false);
    expect(m.get(b.id)).toEqual({ x: 0, y: -3 });
  });
});

describe('distributeMoves', () => {
  it('evens out the gaps, keeping the ends', () => {
    const a = at(0, 0);
    const b = at(3, 0);
    const c = at(10, 0);
    const m = distributeMoves([c, a, b], 'x');
    expect(m.get(b.id)).toEqual({ x: 2, y: 0 });
    expect(m.has(a.id) || m.has(c.id)).toBe(false);
  });
});

describe('snapToGuides', () => {
  it('snaps an edge that is close and reports a guide', () => {
    const r = snapToGuides({ id: 'm', x: 0.2, y: 5, w: 2, d: 2 }, [{ id: 'o', x: 0, y: 0, w: 2, d: 2 }], 0.3);
    expect(r.dx).toBeCloseTo(-0.2);
    expect(r.guides[0]).toMatchObject({ axis: 'x', at: 0 });
  });
  it('leaves boxes alone when nothing is near', () => {
    expect(snapToGuides({ id: 'm', x: 5.5, y: 5.5, w: 2, d: 2 }, [{ id: 'o', x: 0, y: 0, w: 2, d: 2 }], 0.3)).toEqual({ dx: 0, dy: 0, guides: [] });
  });
});
