/** Rendering mode: top-down 2D or isometric 2.5D. */
export type ViewMode = '2d' | '3d';

/** Isometric camera rotation in quarter turns (0..3). */
export type Rotation = 0 | 1 | 2 | 3;

export type ShapeKind =
  | 'block'
  | 'cylinder'
  | 'hexagon'
  | 'pyramid'
  | 'cone'
  | 'sphere'
  | 'area'
  | 'circleArea'
  | 'text'
  | 'image'
  /** A sticky note: a flat box of wrapped text, which can follow an item (`pin`). */
  | 'note'
  /** A frame: a thin titled outline around things, like an area without the fill (sequence fragments, steps). */
  | 'frame'
  /** A slide: a region of the diagram to present. Shown only in the editor and the presenter. */
  | 'slide';

/**
 * Where a label sits. Components: below, above, left, right, inside (on it) or
 * hidden. Areas and frames: top-left (inside, the default), top (inside,
 * centered), above (outside the top edge), floor (painted on the ground, as
 * a floor marking) or hidden.
 */
export type LabelPosition = 'below' | 'above' | 'left' | 'right' | 'inside' | 'hidden' | 'top-left' | 'top' | 'floor';
export type LabelSize = 's' | 'm' | 'l';

/** How an image node is drawn in the 2.5D view. */
export type ImageStyle = 'tile' | 'flat' | 'standing';

/**
 * A diagram node. Coordinates are in grid units on the ground plane:
 * x grows to the east, y to the south, z (elevation) upward.
 */
export interface DiagramNode {
  id: string;
  kind: ShapeKind;
  x: number;
  y: number;
  /** Footprint width (x extent). */
  w: number;
  /** Footprint depth (y extent). */
  d: number;
  /** Height above its base. Ignored for flat kinds. */
  h: number;
  /** Elevation of the node's base. */
  z: number;
  color: string;
  label?: string;
  labelColor?: string;
  /**
   * Where the label sits: below the item, above it, to its left or right, on
   * it, or not shown. Unset: on the face of a flat-view block when it fits,
   * otherwise below. Areas and frames take top-left, top, above, floor or
   * hidden, and stand their label upright facing you unless it's 'floor'.
   */
  labelPosition?: LabelPosition;
  /** Label size: small, medium (default) or large. */
  labelSize?: LabelSize;
  /** A second, quieter line under the label: a technology or version, like "PostgreSQL 16". */
  sublabel?: string;
  opacity?: number;
  /** For areas: draw a dashed border. */
  dashed?: boolean;
  /** For text nodes. */
  text?: string;
  fontSize?: number;
  /** For image nodes: the picture. For areas and frames: an icon beside the label. */
  src?: string;
  imageStyle?: ImageStyle;
  /** Locked nodes can be selected but not moved. */
  locked?: boolean;
  /** For notes: the id of the item it follows (moves and layout carry it along). */
  pin?: string;
  /**
   * A lifeline: a dashed line this long (world units) hanging below the node,
   * as in a sequence diagram. Connections attach anywhere along it.
   */
  lifeline?: number;
  /** How the lifeline is drawn (default dashed), its color (default a soft gray), and whether activation bars show (default yes). */
  lifelineStyle?: LineStyle;
  lifelineColor?: string;
  lifelineBars?: boolean;
  /**
   * Activation bars placed by hand, as distances down the lifeline; `depth`
   * nests one inside another (a self call). Without it, bars are worked out
   * from the messages; the first edit turns those into these.
   */
  activationBars?: ActivationBar[];
  /** Markdown documentation for this node. */
  doc?: string;
  /** The component's own diagram, opened by drilling into it. Its overview doc is this node's doc. */
  detail?: Diagram;
  /**
   * 'auto' when the platform placed it (an import, the CLI). Moving it by hand
   * clears this, and automatic layout never moves items a person placed.
   */
  placed?: 'auto';
  /**
   * For slides: the items it shows, by id (an area brings what's in it). Unset:
   * whatever sits under its outline.
   */
  shows?: string[];
  /** For slides: the docs to walk through, in order (unset: the docs of what's inside). */
  docs?: DocTarget[];
  /** For slides: talking points of its own, in Markdown, shown before the docs. */
  notes?: string;
  /** For slides: the view to present it in (unset: the diagram's). */
  slideView?: ViewMode;
  slideRotation?: Rotation;
}

export type EdgeRouting = 'straight' | 'orthogonal' | 'curved';

/** Side of a node's footprint, in world directions (n = -y, e = +x). */
export type Side = 'n' | 'e' | 's' | 'w';

/** Where an edge attaches: a side, and a position along it (0..1, west→east or north→south). */
export interface ActivationBar {
  from: number;
  to: number;
  depth?: number;
}

export interface EdgeAnchor {
  side: Side;
  t: number;
  /**
   * On a lifeline: how far down the line (world units from the node's front
   * edge) the connection attaches; `side` says which way it leaves (e or w).
   */
  line?: number;
}

export interface Point {
  x: number;
  y: number;
}

export type LineStyle = 'solid' | 'dashed' | 'dotted';
export type MarkerKind = 'none' | 'arrow' | 'open' | 'circle' | 'diamond';
export type EdgeAnimation = 'none' | 'flow' | 'packets' | 'pulse' | 'glow';
export type AnimationDirection = 'forward' | 'reverse' | 'both';

export interface DiagramEdge {
  id: string;
  from: string;
  to: string;
  color: string;
  width: number;
  routing: EdgeRouting;
  /** Fixed attachment points; omitted ends are chosen automatically. */
  fromAnchor?: EdgeAnchor;
  toAnchor?: EdgeAnchor;
  /** Bend points in world units, between the two ends. */
  waypoints?: Point[];
  /**
   * 'auto' when the router drew the anchors and bends (Tidy, automatic
   * layout): the next Tidy may draw them again. Reshaping it by hand clears
   * this, and the router leaves it alone after that.
   */
  routed?: 'auto';
  /** Round the corners of orthogonal routes. */
  rounded?: boolean;
  lineStyle?: LineStyle;
  startMarker?: MarkerKind;
  endMarker?: MarkerKind;
  animation?: EdgeAnimation;
  animationDirection?: AnimationDirection;
  /** Speed multiplier (1 = normal). */
  animationSpeed?: number;
  /** Color of packets / pulses; defaults to a lighter edge color. */
  animationColor?: string;
  label?: string;
  /** Where along the line the label sits (0..1 by length; default the middle). Tidy picks the clearest spot. */
  labelT?: number;
  /**
   * How far the label sits off the line, in px at normal zoom (to one side or,
   * negative, the other); 0 is on the line. Set when a person places the label,
   * and from then on Tidy and live routing leave its spot alone.
   */
  labelOffset?: number;
  /** Small labels at the line's ends, like "1..*" or a port number. */
  startLabel?: string;
  endLabel?: string;
  /** Markdown documentation for this connection. */
  doc?: string;
  /** @deprecated use lineStyle */
  dashed?: boolean;
  /** @deprecated use startMarker */
  arrowStart?: boolean;
  /** @deprecated use endMarker */
  arrowEnd?: boolean;
}

export interface Diagram {
  version: 1;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  /** Markdown documentation for the diagram as a whole. */
  doc?: string;
  /** How the diagram is drawn everywhere it appears: 2.5D (default) or flat. */
  view?: ViewMode;
  /** On the top diagram: the slides in presenting order, across every level (slide node ids). */
  presentation?: { order: string[] };
}

/** What a documentation page is about. */
export type DocTarget = { kind: 'diagram' } | { kind: 'node'; id: string } | { kind: 'edge'; id: string };

export interface IconDef {
  id: string;
  name: string;
  /** Image URL or data URL. */
  src: string;
  category?: string;
}

export interface IconLibrary {
  id: string;
  name: string;
  icons: IconDef[];
}

export interface Camera {
  /** Screen-space pan offset in px. */
  x: number;
  y: number;
  zoom: number;
}
