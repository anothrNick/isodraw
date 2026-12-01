/**
 * Text measuring and wrapping for labels, the same everywhere a diagram is
 * drawn or laid out (the editor, server previews, the CLI): widths come from
 * Inter SemiBold's own glyph advances rather than the browser, so layout
 * doesn't depend on which fonts happen to be loaded.
 */

/** Inter SemiBold advance widths for ASCII 32–126, in thousandths of an em. */
const ASCII = [
  252, 321, 523, 644, 650, 1004, 663, 326, 373, 373, 540, 673, 319, 465, 319, 379, 660, 423, 623, 636, 666, 612, 640, 576, 640, 640, 319, 329, 673,
  673, 673, 543, 999, 728, 659, 737, 722, 605, 588, 749, 746, 277, 580, 703, 565, 922, 759, 769, 645, 773, 652, 650, 660, 736, 728, 1020, 720, 713,
  652, 373, 379, 373, 481, 469, 351, 574, 624, 583, 624, 591, 389, 625, 612, 262, 262, 569, 262, 900, 612, 609, 624, 624, 397, 549, 353, 612, 587,
  839, 569, 588, 566, 455, 359, 455, 673,
];

function charWidth(ch: string): number {
  const c = ch.codePointAt(0)!;
  if (c >= 32 && c < 127) return ASCII[c - 32];
  // CJK, Hangul and full-width forms are a full em; emoji a little more.
  if ((c >= 0x2e80 && c <= 0x9fff) || (c >= 0xac00 && c <= 0xd7af) || (c >= 0xff00 && c <= 0xffef)) return 1000;
  if (c > 0xffff) return 1100;
  // Accented Latin, Greek, Cyrillic and the rest: about an average letter.
  return 620;
}

/** Width in pixels of `text` at `size` px; bold is a little wider than semibold. */
export function textWidth(text: string, size: number, weight = 600): number {
  let units = 0;
  for (const ch of text) units += charWidth(ch);
  return (units / 1000) * size * (weight >= 700 ? 1.015 : weight <= 400 ? 0.97 : 1);
}

/** Cut `text` to fit `max` px, ending in an ellipsis. */
export function truncate(text: string, max: number, size: number, weight = 600): string {
  if (textWidth(text, size, weight) <= max) return text;
  const ell = textWidth('…', size, weight);
  let out = '';
  for (const ch of text) {
    if (textWidth(out + ch, size, weight) + ell > max) break;
    out += ch;
  }
  return out.trimEnd() + '…';
}

/**
 * Break `text` into lines no wider than `max` px, at spaces (and after `-`, `/`,
 * `_` and `.` in long identifiers), keeping at most `maxLines`; the last kept
 * line ends in an ellipsis when text is left over. Explicit newlines are kept.
 */
export function wrapText(text: string, max: number, size: number, maxLines = 3, weight = 600): string[] {
  const lines: string[] = [];
  const fits = (s: string) => textWidth(s, size, weight) <= max;
  for (const para of text.split('\n')) {
    // Words, with long identifiers broken after their separators.
    // `gap`: whether a space comes before the piece (pieces of one identifier join without one).
    const pieces = (para.match(/\S+/g) ?? []).flatMap((w) => (fits(w) ? [w] : w.split(/(?<=[-/_.])/)).map((t, i) => ({ t, gap: i === 0 })));
    let line = '';
    for (const { t, gap } of pieces) {
      const next = line ? line + (gap ? ' ' : '') + t : t;
      if (!line || fits(next)) line = next;
      else {
        lines.push(line);
        line = t;
      }
    }
    lines.push(line);
  }
  // Words longer than a whole line are cut.
  const cut = lines.map((l) => (fits(l) ? l : truncate(l, max, size, weight)));
  if (cut.length <= maxLines) return cut;
  const kept = cut.slice(0, maxLines);
  kept[maxLines - 1] = truncate(`${kept[maxLines - 1]} ${cut.slice(maxLines).join(' ')}`, max, size, weight);
  if (!kept[maxLines - 1].endsWith('…')) kept[maxLines - 1] = truncate(kept[maxLines - 1] + ' …', max, size, weight);
  return kept;
}

/** Component labels: their font, line height and how wide they may wrap. */
export const LABEL_FONT = 12;
export const LABEL_LINE = 14.5;
export const LABEL_LINES = 3;
/** A component's label wraps at its own drawn width plus a margin, within these limits (px). */
export const LABEL_MIN_W = 130;
export const LABEL_MAX_W = 220;

/** Font size for each label size; line height and wrap width scale with it. */
export const LABEL_SIZES = { s: 10.5, m: LABEL_FONT, l: 15 } as const;
export const labelFont = (size?: keyof typeof LABEL_SIZES) => LABEL_SIZES[size ?? 'm'];
/** A sublabel is a little smaller than its label. */
export const sublabelFont = (font: number) => Math.round(font * 0.86 * 10) / 10;

/** How wide a label may wrap beside an item (left or right of it), at the medium size. */
export const SIDE_LABEL_W = 160;

/** The lines a component label is drawn in, given how wide the component is on screen. */
export function labelLines(label: string, itemWidthPx: number, font = LABEL_FONT): string[] {
  return wrapText(label, labelWrapWidth(itemWidthPx, font), font, LABEL_LINES);
}

/** How wide a label under (or over) an item may wrap: the item's width plus a margin, within limits that grow with the font. */
export function labelWrapWidth(itemWidthPx: number, font = LABEL_FONT): number {
  const k = font / LABEL_FONT;
  return Math.min(LABEL_MAX_W * k, Math.max(LABEL_MIN_W * k, itemWidthPx + 30));
}

/** Connection labels: font, pill height and padding. */
export const EDGE_LABEL_FONT = 11;
export const EDGE_LABEL_MAX_W = 200;
export const pillWidth = (label: string) => Math.min(EDGE_LABEL_MAX_W, textWidth(label, EDGE_LABEL_FONT)) + 16;
/** The text a connection's pill shows: cut to the pill's widest. */
export const pillText = (label: string) => truncate(label, EDGE_LABEL_MAX_W, EDGE_LABEL_FONT);
/** Labels at a connection's ends ("1..*", ":443"): font and widest. */
export const END_LABEL_FONT = 10.5;
export const END_LABEL_MAX_W = 120;
