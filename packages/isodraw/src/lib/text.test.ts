import { describe, expect, it } from 'vitest';
import { labelLines, pillText, pillWidth, textWidth, truncate, wrapText } from './text';

describe('textWidth', () => {
  it('measures wide letters wider than narrow ones', () => {
    expect(textWidth('WWWW', 12)).toBeGreaterThan(textWidth('iiii', 12) * 2.5);
  });
  it('gives CJK a full em per character', () => {
    expect(textWidth('数据库', 10)).toBeCloseTo(30);
  });
});

describe('wrapText', () => {
  it('keeps short text on one line', () => {
    expect(wrapText('Orders API', 120, 12)).toEqual(['Orders API']);
  });
  it('wraps at spaces within the width', () => {
    const lines = wrapText('Customer identity and access management service', 120, 12);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(textWidth(l, 12)).toBeLessThanOrEqual(120);
  });
  it('ends with an ellipsis past the last line', () => {
    const lines = wrapText('one two three four five six seven eight nine ten eleven twelve', 60, 12, 2);
    expect(lines).toHaveLength(2);
    expect(lines[1].endsWith('…')).toBe(true);
  });
  it('breaks long identifiers after separators', () => {
    const lines = wrapText('payments-service-primary-us-east-1', 110, 12);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join('')).toBe('payments-service-primary-us-east-1');
  });
  it('keeps explicit line breaks', () => {
    expect(wrapText('API\nGo 1.23', 200, 12)).toEqual(['API', 'Go 1.23']);
  });
});

describe('labels', () => {
  it('wraps a component label no wider than the cap', () => {
    for (const l of labelLines('A very long component name that keeps going and going and going', 60)) expect(textWidth(l, 12)).toBeLessThanOrEqual(220);
  });
  it('sizes a pill to its text and cuts very long ones', () => {
    expect(pillWidth('HTTPS')).toBeLessThan(pillWidth('publishes OrderPlaced'));
    expect(pillText('x'.repeat(200)).endsWith('…')).toBe(true);
    expect(truncate('short', 100, 11)).toBe('short');
  });
});
