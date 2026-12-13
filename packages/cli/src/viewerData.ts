/**
 * What IsoDraw's diagram viewer (the MCP App in viewer/app.ts) draws. Tools
 * that show a diagram put it in their result's `_meta` under VIEW_KEY: the
 * app reads it there, and models and text-only clients never see it.
 */

export const VIEW_KEY = 'isodraw/view';
export const VIEWER_URI = 'ui://isodraw/diagram-viewer';

export interface DiagramView {
  id: string;
  title: string;
  /** The picture's links (SVG for the viewer, PNG, the editor). */
  svg: string;
  png: string;
  url: string;
  expiresAt: string;
  /** The levels drilled into to reach this one, top first. */
  path: { id: string; label: string }[];
  /** Components on this level that have a detail diagram, to drill into. */
  inside: { id: string; label: string }[];
}
