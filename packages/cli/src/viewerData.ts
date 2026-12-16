/**
 * What IsoDraw's diagram viewer (the MCP App in viewer/app.tsx) shows. Tools
 * that show a diagram put it in their result's `_meta` under VIEW_KEY: the
 * app reads it there, and models and text-only clients never see it.
 */
import type { Diagram } from './lib';

export const VIEW_KEY = 'isodraw/view';
export const VIEWER_URI = 'ui://isodraw/diagram-viewer';

export interface DiagramView {
  id: string;
  title: string;
  /** The editor, on the top level. Its site also serves the viewer's Mermaid. */
  url: string;
  /** The level to open on: ids of the components drilled into. */
  level: string[];
  /** The whole diagram, with its docs and detail levels. */
  diagram: Diagram;
  /** The docs didn't fit, so the diagram comes without them. */
  docsLeftOut?: boolean;
}
