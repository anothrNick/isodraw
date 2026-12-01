# Editor polish review

**Status:** review · **Priority:** next
**Summary:** What to polish in the diagram editor so it looks and feels professional enough for large companies to adopt, ranked by impact for enterprise buyers and split into quick wins and larger projects.

Reviewed on 2026-12-01 by reading `packages/isodraw/src/lib` and `web/src`, and by using the playground (`/draw`) on the local dev server in light and dark mode, at 1000, 1440 and 800 px wide, with the three-tier sample and a generated 400-component, 600-connection diagram. Screenshots are in [`editor-polish-review/`](editor-polish-review/).

The polish bar is what people already use at work: Lucidchart, draw.io and Miro for boxes and lines, Figma for selection and alignment, Excalidraw for speed, and cloud architecture tools for provider groups and icons. IsoDraw doesn't need to copy any of them. It needs to stop showing the rough edges a buyer notices in the first ten minutes.

## Progress (2026-12-01)

Done, in the editor package and tested (unit and end-to-end):

- **Q1** Component labels wrap to about the item's width (three lines at most, then an ellipsis, full name on hover); 2D faces keep the label only when it fits. Area labels and frame titles are cut to fit.
- **Q2** Dark-mode fixes: dark line-art pictures (AWS resource icons, logos) get a light outline on the canvas and in the palette, isometric icons get a lighter rim and lifted dark parts, and the Text tile is readable. Correction to the original finding: "Users" in the sample is an AWS resource icon, not an isometric one.
- **Q3** AWS icon names: product names stay whole (FSx, NetApp, PostgreSQL, Route 53, IoT SiteWise…), glued "for/and/with/of/on" are split, repeated service prefixes collapse ("AWS Lambda Function"), "(alternate)" variants are marked.
- **Q4** The toolbar drops button words and then folds the display toggles, Open and Help into a "⋯" menu as it narrows, so Export and the sidebar button stay visible. Toolbar menus close on an outside click or Escape.
- **Q5** The view keeps fitting the diagram as it loads and the stage settles, until the user pans or zooms; a newly loaded diagram is framed.
- **Q6** Export names files from the diagram title and level, adds 4× PNG, transparent PNG, Copy as PNG (⇧⌘C) and "Selection only".
- **Q7** "Clear diagram" and removing an image are undoable from a toast instead of a browser `confirm()`. (Native tooltips remain.)
- **Q8** Shortcuts: ⌘+ ⌘− ⌘0, ⇧1 fit, ⇧2 zoom to selection, ⌘A selects connections too, Enter edits the label, ⌥⌘C/⌥⌘V copy and paste style, ⌘]/⌘[ front and back, ⇧⌘L lock. (Tab still switches views.)
- **Q9** Text is measured from Inter's real glyph widths (`text.ts`), the same in the editor, previews and the CLI; connection pills hug their text and very long labels are cut.
- **Q11** The multi-selection inspector shows shared fields with "Mixed", edits several connections at once, and says "components" and "connections" (also in the status line, now pluralized).
- **Q12** Icon search ranks results and knows synonyms (postgres, k8s, kafka, redis, cdn, idp…), and shows the best matches from the other libraries below.
- **Q13** Note text contrasts with its color; arrowheads stop growing in step with very thick lines; clicked palette items land in the nearest free spot instead of on top of something.
- **L1** Align (left, center, right, top, middle, bottom) and space evenly, in the inspector and with ⌥ shortcuts; smart guides snap a dragged item to other items' edges and centers.
- **L2** Live routing (`liveRoute` in `autoRoute.ts`): connections the router may redraw (no hand-placed bends, or bends it drew) go around obstacles when they're drawn and when things move. While dragging, only the moving items' own lines are re-routed with a small search (about 9 ms a frame on a dense 400-component, 600-line test); when the drag ends, lines the moved item now sits on are re-routed too. It's all one undo step, hand-shaped lines are never touched, and a toolbar toggle turns it off.

- **L3** (most of it) Labels: components get a label position (below, above, left, right, on the item, hidden), a size (small, medium, large) and a quieter second line (`labelPosition`, `labelSize`, `sublabel`). Connection labels can be dragged along the line and off to one side, or set to start, middle or end and "beside the line"; a label placed by hand keeps its spot through Tidy and live routing (`labelOffset`). Connections get small labels at each end (`startLabel`, `endLabel`). All of it is in the CLI, the MCP server and the docs.
- **L3** (the rest) Area and frame titles stand upright, in the first spot from the top of the outline where they fit: top left (default), top center, above the outline, or painted on the floor as before, with an optional icon beside the title (`src` on the area; the inspector searches every icon set). Component labels never draw over each other: an automatic label that would land on an earlier one moves above, beside or below its item, whichever covers least, and positioned labels stay put. The CLI and MCP take the area positions and `icon` on areas and frames. Provider group icons (a VPC or subnet icon) come with L5's area styles.

Also found while doing this: the web app names Inter as its font but never loads it, so the UI and exported pictures use the system font.

![The three-tier sample in dark mode after the fixes](editor-polish-review/dark-iso-after.png)

## How to read this

Each item says what's wrong, where it is in the code, and what good looks like. Items are ranked by how much they matter to someone deciding whether their company should adopt the tool: first what makes diagrams look wrong, then what makes editing feel slow, then what's missing.

- **Quick win:** a day or two, contained to one or two files.
- **Larger project:** a week or more, or a design decision first.

## At a glance

| # | Item | Size | Area |
| --- | --- | --- | --- |
| Q1 | Long labels run across other items | Quick win | Labels |
| Q2 | Dark parts of isometric icons disappear in dark mode | Quick win | Icons |
| Q3 | Garbled AWS icon names | Quick win | Icons |
| Q4 | Toolbar hides Export, Help and Docs below 1257 px | Quick win | Chrome |
| Q5 | Diagrams don't open centered | Quick win | Canvas |
| Q6 | Export: file name, scale, transparency, fonts | Quick win | Export |
| Q7 | Native `confirm()` dialogs and `title` tooltips | Quick win | Chrome |
| Q8 | Zoom and selection keyboard shortcuts | Quick win | Keyboard |
| Q9 | Text measured by character count | Quick win | Labels |
| Q10 | Shape defaults look like a toy box | Quick win | Palette |
| Q11 | Multi-select inspector is thin | Quick win | Inspector |
| Q12 | Icon search: synonyms, all libraries at once | Quick win | Icons |
| Q13 | Small fixes | Quick win | Various |
| L1 | Alignment, distribution and smart guides | Larger | Arranging |
| L2 | Connections route through things until Tidy | Larger | Edges |
| L3 | Label position and wrapping for components, areas and edges | Larger | Labels |
| L4 | Isometric icon set: one style, more coverage | Larger | Icons |
| L5 | Provider-styled areas (account, VPC, subnet, region) | Larger | Areas |
| L6 | Performance on large diagrams | Larger | Performance |
| L7 | Self-hosted icon sets (no runtime CDN) | Larger | Enterprise |
| L8 | Keyboard and screen reader access to the canvas | Larger | Accessibility |
| L9 | Edge crossings, parallel lines and arrowheads | Larger | Edges |
| L10 | Context menu, style copy and a reusable component library | Larger | Editing |
| L11 | Sequence diagram fragments and numbering | Larger | Sequences |
| L12 | One design system for the editor and the app | Larger | Consistency |

---

## Quick wins

### Q1. Long labels run across other items

**What's wrong.** A component label is one line of 12 px text with no wrapping, no maximum width and no truncation. "Customer identity and access management service" on a 2×2 block runs about four blocks wide, across CloudFront's icon and through the VPC's border. In 2D, block, cylinder and hexagon labels are drawn *on the face*, so a long label also spills past the shape in white on the canvas. Real architecture diagrams have long names; this is the first thing that looks broken.

![A long label in 2D runs out of its block and into the VPC](editor-polish-review/long-label-2d.jpg)
![The same label in 2.5D covers CloudFront](editor-polish-review/long-label-iso.jpg)

**Where.** `Label` in `render.tsx:351` (one `<text>`, no wrapping); `INSIDE_LABEL_2D` at `render.tsx:29`; `labelAnchor` at `render.tsx:337`.

**What good looks like.** Wrap labels to a maximum width (about the component's width plus a margin, never less than ~120 px), up to two or three lines, then truncate with an ellipsis and show the full name on hover and in the inspector. In 2D, put the label under the shape when it doesn't fit on the face. `notes.ts` already wraps note text, so the wrapping can be shared. The full fix (position options) is L3; this item is just "never overflow".

### Q2. Dark parts of isometric icons disappear in dark mode

**What's wrong.** The isometric icons are said to "take the item's color", but about a dozen draw large parts in fixed near-black navy (Server, Server rack, Switch, Chip, GPU, Code, Terminal, Dashboard, Cell tower) and another group in fixed white and gray (Printer, Router, Wi-Fi, Sensor, Data center, Browser, Office building). On the dark canvas the navy parts vanish: in the three-tier sample, "Users" is almost invisible. The Text tile in the Shapes palette has the same problem (dark "Aa" on a dark tile).

![The three-tier sample in dark mode: Users is barely visible at top left](editor-polish-review/dark-iso-overview.png)

**Where.** The fixed colors inside the icon makers in `isoIcons.ts` (from `ICONS` at line 378); `themedDiagram` in `theme.ts` adapts text and edge colors but not icons; the palette preview for Text in `ShapePreview` (`render.tsx`).

**What good looks like.** Every icon is drawn from the component color plus derived tints and shades (`shade()` already exists), with one shared "ink" for screens and details that `inkFor` flips in dark mode. Check each icon on both canvases. A buyer who runs the app in dark mode should never see a hole where an icon should be.

### Q3. Garbled AWS icon names

**What's wrong.** `humanizeIconName` splits file names on case changes, so 36 AWS names come out wrong, for example "Amazon Managed Streamingfor Apache Kafka", "Amazon F Sxfor Lustre", "Amazon Lookoutfor Vision", "Amazon ElastiCache Elasti Cachefor Redis", "Amazon Aurora Amazon Aurora Instancealternate" and "Amazon Augmented AIA2I". These names become the component's label when the icon is dropped, so they end up on customers' diagrams.

**Where.** `humanizeIconName` in `icons.ts:13`.

**What good looks like.** Split "for", "and", "on" and "with" off the word before them, fix FSx, A2I and the doubled prefixes, and drop "alternate". Better still, keep a checked-in name map for the AWS set (as `GCP_CORE_NAMES` does for Google) and a unit test that every name matches `^[A-Z][\w &./()-]+$` with no glued words. AWS's own names are the target: "Amazon Managed Streaming for Apache Kafka (MSK)".

### Q4. The toolbar hides Export, Help and Docs below 1257 px

**What's wrong.** The toolbar is 1257 px wide and scrolls sideways with its scrollbar hidden. At 1000 px wide the right end (Docs, Help, Export, Hide sidebar) is simply off screen, with no sign that there's more. A 13" laptop with a docked browser sidebar or split screen hits this. At the same width the palette (260 px) and the sidebar (360 px) leave the canvas only 380 px.

![At 1000 px the toolbar ends at Present](editor-polish-review/toolbar-1000px.jpg)

**Where.** `.isd-toolbar` in `styles.css:77`; the toolbar markup at `IsoDiagramEditor.tsx:1050`; `PANEL_MIN` at `IsoDiagramEditor.tsx:113`.

**What good looks like.** Put Export first in priority (it's how diagrams leave the tool), and move low-use buttons (grid, slide outlines, animations, Open, Help) into an overflow "⋯" menu as space runs out. Let the sidebar shrink to ~300 px and auto-collapse the palette under ~1100 px, as it already does under 860 px.

### Q5. Diagrams don't open centered

**What's wrong.** Opening the playground shows the diagram small and in the top-left corner at 39%, with most of the canvas empty. The same happens after opening a JSON file and after switching between 2D and 2.5D. Pressing Fit fixes it, so the fit runs before the stage has its final size (the panels change it), or doesn't run for the first level at all.

**Where.** The camera effect at `IsoDiagramEditor.tsx:390` returns early for the first level; `fitTo` at `IsoDiagramEditor.tsx:523` reads `stageSize()` once.

**What good looks like.** Fit on first open and after loading a file, once the stage has its size (a `ResizeObserver` on the stage), and keep the center when switching views. Every diagram should open framed, like a Figma file or Lucidchart document does.

### Q6. Export: file name, scale, transparency and fonts

**What's wrong.** Exports are always called `diagram.png`, `diagram.svg` or `architecture.md`, whatever the diagram's title. PNG is always 2× with a solid background; there's no 1×/3×/4×, no transparent background for slides, and no "selection only". The SVG names `Inter` as its font but doesn't embed it, so it renders in whatever font the viewer has. Only the level on screen is exported, which is right, but it isn't said in the menu.

**Where.** `doExport` at `IsoDiagramEditor.tsx:790`; `exportSvg` and `exportPng` in `export.ts`.

**What good looks like.** File names from the title and level ("Payments – Checkout service.png"). A small export dialog with scale (1×, 2×, 4×), background (canvas, white, transparent), "selection only" and "include the title". SVG text converted to paths, or Inter embedded as a subset `@font-face`, so it looks the same in Confluence, Google Slides and print. Copy as PNG to the clipboard (⇧⌘C) is the most-used export in Figma and Miro.

### Q7. Native `confirm()` dialogs and `title` tooltips

**What's wrong.** "Clear the whole diagram?" and "Remove from Images?" use the browser's `window.confirm`, and every toolbar button uses a native `title` tooltip that appears after a delay in the system style. The app around the editor already has Radix dialogs and tooltips (`web/src/components/ui`), so the editor looks like a different product.

**Where.** `window.confirm` at `IsoDiagramEditor.tsx:1295` and `:1532`; `ToolButton` in `ui.tsx`.

**What good looks like.** An editor-owned confirm dialog and tooltip in the `isd-` styles (the package can't depend on the app's shadcn components), with the shortcut shown in the tooltip in a `<kbd>`, as Figma and Linear do. Prefer undo with a toast ("Diagram cleared · Undo") over a confirmation for anything undoable.

### Q8. Zoom and selection keyboard shortcuts

**What's wrong.** There are no keyboard shortcuts for zoom in, zoom out, fit, 100% or zoom to selection, which every diagram tool has (⌘+, ⌘−, ⇧1, ⇧0, ⇧2). ⌘A selects components only, not connections. Arrow keys nudge components but not waypoints or a selected connection's label. Tab is taken by the 2D/2.5D switch, which traps keyboard focus on the canvas (see L8).

**Where.** `onKeyDown` at `IsoDiagramEditor.tsx:715`.

**What good looks like.** The standard zoom set, ⌘A selecting everything on the level, ⌥⌘C/⌥⌘V to copy and paste style, ⌘L to lock, ⌘] and ⌘[ for front and back, and Enter to start editing the selected item's label. Move the view switch off Tab (⇧V or a plain `2`/`3`), and list every shortcut in the `?` dialog and in `docs/pages/shortcuts.md`.

### Q9. Text is measured by counting characters

**What's wrong.** Connection label chips are `label.length × 6.6 + 12` px wide and frame title tabs are `label.length × 7 + 16`. Wide letters (W, M, capitals) overflow the chip and narrow ones (i, l, 1) leave gaps; CJK and emoji labels break entirely. Tidy's label placement uses the same estimate (`labelBox`), so it avoids the wrong boxes.

**Where.** `EdgeLabel` at `render.tsx:717`; `FrameNode` at `render.tsx:212`; `labelBox` at `autoRoute.ts:420`.

**What good looks like.** One `measureText` helper (a cached canvas 2D context with the real font) used by rendering, hit testing and Tidy, so chips hug their text with even padding in every language.

### Q10. Shape defaults look like a toy box

**What's wrong.** Each palette shape has its own saturated color (blue block, green cylinder, orange hexagon, red pyramid, purple cone, cyan sphere), and new components have no label. Dropping a few shapes gives a rainbow of unnamed solids. The 14 swatches are the same bright set plus AWS's brand colors, with no neutrals between slate and white and no way to set a company palette.

**Where.** `SHAPES` and `SWATCHES` in `shapes.ts:11` and `:31`.

**What good looks like.** One calm default (a neutral slate or the brand blue) for every solid, so color carries meaning only when the author adds it. A swatch set built as tints of a few hues plus three grays, laid out in rows. New components get a selected, editable placeholder label ("Service", "Database") so the next keystroke names them. Later, a workspace palette (see L10).

### Q11. The multi-select inspector is thin

**What's wrong.** With several components selected, the inspector offers only color and elevation (and shows the first item's elevation as if it were everyone's). Selecting several connections shows the empty "Diagram" panel, so there's no way to restyle twenty connections at once. A mixed selection of components and connections also shows the empty panel. The heading says "3 nodes selected", while the docs and UI elsewhere say "components".

**Where.** `IsoDiagramEditor.tsx:1496`; `selEdge` at `:1023`.

**What good looks like.** Show every field the selection shares, with "Mixed" where values differ: label color, size, style, icon style for components; color, width, line, path, arrowheads and animation for connections. Add the align and distribute buttons from L1 here. Use "components" and "connections" everywhere, including the status line ("15 nodes · 9 connections").

### Q12. Icon search: synonyms and all libraries at once

**What's wrong.** Search is a substring match on name and category inside the open tab only. "kafka" finds MSK only thanks to the long name, "postgres" finds nothing in AWS, "redis" finds only the garbled ElastiCache name, and there's no way to search AWS, Azure, GCP and the isometric set together. Palette labels are cut off ("Load balanc…") with no tooltip.

**Where.** `visibleIcons` at `IsoDiagramEditor.tsx:886`; the search box at `:1251`.

**What good looks like.** A search across every library, grouped by library, with a small synonym table (postgres → RDS, Aurora, Cloud SQL, Azure Database for PostgreSQL; k8s → EKS, GKE, AKS; redis, kafka, cdn, dns, queue, secrets, IdP), ranked by name prefix, then word match, then category. Full names on hover. A "Recently used" row at the top of each tab.

### Q13. Small fixes

- **Note text is always `#1f2937`.** Pick a dark note color and the text disappears. Use `contrastText(node.color)` as frames do. `render.tsx:186`.
- **Edges disappear behind solids in 2.5D.** Connections are drawn before the solids, so a line to a web server vanishes under the block in front of it. Draw the part of an edge that's in front of a solid on top, or at least outline hidden segments faintly. `SceneContent`, `render.tsx:734`.
- **Area labels are 13 px and painted on the floor.** At normal zoom "Public subnet" is hard to read, and nothing stops it running past a narrow area. See L3 and L5.
- **Palette tabs overflow.** "Azure", "Lucide" and "Images" are cut off at the default palette width with no visible scroll affordance. Use a library dropdown or two rows. `PaletteTabs`, `IsoDiagramEditor.tsx:146`.
- **Opening a file replaces the playground** without an undoable notice. It is undoable, which is good; say so in a toast.
- **Arrowheads scale with line width,** so a width-6 line gets a huge arrow. Cap the marker size (`markerUnits="userSpaceOnUse"` with a size from the width). `Marker`, `render.tsx:522`.
- **No context menu.** Right-click is swallowed (`onContextMenu={(e) => e.preventDefault()}` at `IsoCanvas.tsx:1135`). Until L10, at least don't block the browser's own menu outside items.

---

## Larger projects

### L1. Alignment, distribution and smart guides

**What's wrong.** Snapping is to a half-unit grid only. There are no alignment guides while dragging, no equal-spacing hints, and no align or distribute commands. Lining up a row of services by eye is what makes a hand-drawn diagram look amateur, and every tool buyers compare against (Figma, Lucidchart, draw.io, Miro) has guides.

**Where.** The move drag at `IsoCanvas.tsx:416` (`snap(p.x + dx, snapStep)`); no align code exists.

**What good looks like.** While dragging, snap to other items' edges and centers on the ground plane, with thin guide lines and equal-spacing markers, in both 2D and 2.5D (guides run along the iso axes in 2.5D). Align left/center/right/top/middle/bottom and distribute horizontally/vertically in the multi-select inspector and with shortcuts (⌥A, ⌥D, …). "Make same size" for a selection. Keep ⌥-drag as the way to move freely.

### L2. Connections route through things until Tidy

**What's wrong.** Drawing or moving a connection uses a simple three-segment orthogonal route that ignores what's in the way, so new lines cross components, area labels and other lines. The good router (A* with walls and tracks in `autoRoute.ts`) only runs when the user presses Tidy, which also moves everything. Moving one component leaves its lines cutting through neighbors.

**Where.** `resolveEdge` and `autoOrtho` in `routing.ts:152` and `:223`; `routeLevel` in `autoRoute.ts:379`.

**What good looks like.** Connections the user hasn't shaped by hand (`routed: 'auto'` or no waypoints) re-route around obstacles live as things move, incrementally for the edges touching what moved, with the full Tidy kept for layout. A per-connection "Route around things" toggle, on by default. Draw.io and Lucidchart both do this, and it's the main reason their diagrams look clean without effort.

### L3. Label position and wrapping for components, areas and edges

**What's wrong.** There are no label position options anywhere. Component labels always sit centered below (or on the face in 2D); area labels always sit in the top-left corner on the floor; connection labels sit at `labelT` along the line, which only Tidy can change: there's no drag handle and no inspector field. Labels are always single-line, can't have their size changed, and nothing at render time resolves collisions between component labels.

**Where.** `Label` and `labelAnchor` in `render.tsx:337–400`; `EdgeLabel` at `render.tsx:717`; `placeLabels` at `autoRoute.ts:458`; `DiagramNode`/`DiagramEdge` in `types.ts` have no label position fields.

**What good looks like.**
- **Components:** position (below, above, left, right, on the face, hidden), wrapping width, size (S/M/L) and an optional second line (a technology or a note, like "PostgreSQL 16"). Drawn with the existing halo.
- **Areas and frames:** position (top-left, top-center, outside above), and an optional icon (see L5). Upright, not painted on the floor, at a size that stays readable when zoomed out.
- **Connections:** drag the chip along the line (and a little off it), "Start, middle, end" in the inspector, an optional second label at each end (for "1..*" or port numbers), and the option to put the label beside the line instead of on it.
- **Collisions:** when labels overlap after an edit, nudge the newer one, as Tidy does for connections, and never draw a label over another label.

New fields: `labelPosition`, `labelSize`, `sublabel` on nodes; `labelOffset`, `startLabel`, `endLabel` on edges, carried through the MCP server, CLI and docs.

### L4. Isometric icon set: one style, more coverage

**What's wrong.** The 52 icons are IsoDraw's signature, but they read as three sets: blue solids, dark navy hardware and white appliances. Sizes vary a lot at the same footprint (Phone, Memory, Sensor, Key and Event are tiny next to Server rack, Office building and Cell tower), some have a ground shadow and others don't, and detail density ranges from a plain cloud to a detailed data center. Coverage leaves out the parts every architecture diagram needs.

![All 52 isometric icons at the same size](editor-polish-review/iso-icon-set.jpg)

**Where.** `ICONS` in `isoIcons.ts:378`; `isoIconMetrics` and `fitIsoIcon` for sizing.

**What good looks like.**
- **One style guide:** a fixed bounding volume per category (devices sit within a 1×1×0.8 box, buildings 2×2×2, and so on) so the visual weight matches; the same three tones derived from the component color; the same corner radius and detail level; shadows on all or none.
- **Coverage, in rough order of demand:** API gateway, CDN, cache, DNS, identity provider and SSO, secrets vault, monitoring, logs, tracing, data warehouse, data lake, stream or topic, scheduler or cron, notification or push, search, CI/CD pipeline, Git repository, container registry, backup, VPN, mobile app, third-party SaaS, partner or external system, payment gateway, warehouse and truck, IoT gateway, satellite, ML model, LLM, vector database, email server.
- **Names and keywords** on each icon (`keywords: ['k8s', 'kubernetes']`) for search (Q12).
- **A visual test:** a Playwright snapshot of the whole set in light and dark, like the grid above, to catch drift.

### L5. Provider-styled areas (account, VPC, subnet, region)

**What's wrong.** Areas are a colored rectangle or circle with a label. Cloud teams expect the groupings AWS, Azure and GCP use in their own reference diagrams: an AWS account with its icon in the corner, a region, a VPC, public and private subnets, an availability zone, an Azure resource group, a GCP project, a Kubernetes cluster and namespace. Without them, an imported Terraform diagram doesn't look like the architecture slides the company already has. Areas also have no corner radius, border width or label options.

**Where.** `area` and `circleArea` in `NodeShape`, `render.tsx:404`; `SHAPES` in `shapes.ts`; `terraformCatalog.ts` decides what imports become.

**What good looks like.** An "Area style" in the inspector with presets for each provider group (border color and dash, corner icon, label position following the provider's guidelines), applied automatically by Terraform import. Custom areas get corner radius, border width, fill opacity and an optional icon. Drawn well in both 2D and 2.5D, where the corner icon stands upright.

### L6. Performance on large diagrams

**What's wrong.** With 400 components and 600 connections (9,100 SVG elements), each zoom step costs about 60 ms of script time and selecting an item about 57 ms, so zooming and dragging run around 15 frames a second. Enterprise diagrams reach this size: a Terraform import of one production account is easily hundreds of resources. The whole scene re-renders on every camera change and every drag frame.

**Where.** `IsoCanvas.tsx` (camera and drag state in the same component as the scene); `SceneContent` in `render.tsx:734`; `depthSort` in `geometry.ts:330` runs on every render.

**What good looks like.** Pan and zoom as a CSS transform on the scene group with the scene memoized, so camera changes cost nothing. Memoized `NodeShape` and `EdgeShape` keyed on their own data, so dragging one item re-renders only it and its lines. Depth sort cached per view and rotation. Off-screen culling past ~1,000 items. Drop labels and animation below a zoom threshold. A benchmark test (there's already `layoutBench.test.ts`) that fails if a 1,000-item scene takes more than 16 ms per frame to pan.

### L7. Self-hosted icon sets (no runtime CDN)

**What's wrong.** The AWS, GCP, Azure and Lucide icons are fetched at runtime from jsDelivr, and the AWS list from `data.jsdelivr.com`. Many company networks block public CDNs, and security reviews ask why a diagram tool loads third-party code and images. The GCP products come from a third-party npm package (`@f5-sales-demo/icons-gcp`) and Azure from `@squinch/pack-azure`, which a procurement review will question. Exports inline images, but a diagram that references a CDN URL breaks if the CDN is unavailable.

**Where.** `loadAwsIconLibrary`, `loadAzureIconLibrary`, `loadGcpIconLibrary`, `loadLucideIconLibrary` and `GCP_PRODUCTS` in `icons.ts`.

**What good looks like.** Icon sets served from IsoDraw's own origin (or bundled as a versioned asset pack), pinned, with a license file and provenance for each set in the docs. Icons referenced by stable IDs (`aws:…`) rather than URLs in saved diagrams. A host option to point at an internal mirror, for self-hosted installs.

### L8. Keyboard and screen reader access to the canvas

**What's wrong.** The canvas is an `<svg tabIndex=0>` with no role or label, components can't be focused, and there's no way to select, move or connect items without a mouse. Tab is captured by the 2D/2.5D switch, so keyboard users can't tab out of the canvas: a WCAG 2.1 failure ("No keyboard trap") that large companies' accessibility reviews (VPAT, Section 508) check. Toolbar buttons are labeled, which is good.

**Where.** `IsoCanvas.tsx:1115`; `onKeyDown` in `IsoDiagramEditor.tsx:715`.

**What good looks like.** Tab moves in and out of the canvas; inside, arrow keys or Tab move between components in reading order, Enter edits, arrows (with a modifier) move, and a "connect to…" command picks a target from a list. A live region announces the selection ("ALB, load balancer, 3 connections, in Public subnet"). The canvas has `role="application"` and a label, and the docs panel already gives a text view of the diagram, which can be the screen reader's main route. Then publish a VPAT.

### L9. Edge crossings, parallel lines and arrowheads

**What's wrong.** Crossing lines have no jumps or gaps, so it's hard to tell which line goes where in dense diagrams. Several connections between the same pair, or along the same corridor, are drawn on top of each other unless Tidy separates them. There are four arrowheads (filled, open, circle, diamond) with no hollow triangle (inheritance), hollow diamond (aggregation), crow's foot or bar (data models), and dashes are fixed ratios of the width.

**Where.** `edgePathD` at `routing.ts:249`; `Marker` at `render.tsx:522`; `dashFor` at `render.tsx:553`.

**What good looks like.** Optional line jumps (a small arc or gap where a later line crosses an earlier one), the default for 2D. Parallel lines between the same pair offset automatically. An arrowhead set with hollow and filled variants, crow's foot, bar and "none", previewed in the inspector. These are what make a draw.io or Lucidchart user feel at home.

### L10. Context menu, style copy and a reusable component library

**What's wrong.** There's no right-click menu, no copy and paste of style, no "make default style", and no way to save a styled component (say, "our Postgres": a cylinder with an icon, a color and a doc template) for the team. New connections already inherit the last-edited edge's style, which is good and should extend to components. Companies want diagrams across teams to look like one house style.

**Where.** `onContextMenu` at `IsoCanvas.tsx:1135`; `EDGE_STYLE_KEYS` in `shapes.ts`; `features/org-templates.md` covers whole diagrams, not components.

**What good looks like.** A context menu with the actions that matter (edit label, connect, bring to front, group, lock, copy and paste style, add detail diagram, delete) and their shortcuts. A workspace library of saved components and a workspace palette of colors, shown as their own palette tab and available to the MCP server. This is the step that turns IsoDraw from a personal tool into a company standard.

### L11. Sequence diagram fragments and numbering

**What's wrong.** Sequence diagrams use plain frames for `loop`, `alt` and `opt`, with no operator tag, no guard text and no dividers between `alt` branches. Messages have no automatic numbering, and there's no quick way to add a return message or to space messages evenly after an insert.

**Where.** `FrameNode` at `render.tsx:212`; `sequenceLayout.ts`; `lifelines.ts`.

**What good looks like.** A "Fragment" kind (or frame preset) with the operator in the corner tab, a guard like `[token valid]`, and dividers you can drag; optional message numbers; "Add return" on a selected message; and spacing that reflows below an inserted message. These match what PlantUML and Mermaid users expect.

### L12. One design system for the editor and the app

**What's wrong.** The editor package has its own CSS (`isd-` classes, its own radii, buttons, menus, tabs and tooltips) and the app uses Tailwind and shadcn components. They share the accent blue but differ in radius (6–10 px vs 8 px), button height, menu style, focus rings and tooltips, so moving from the diagram list into the editor feels like switching products. The inspector is a long scrolling column of fields with all-caps headings and no grouping or collapsing.

**Where.** `packages/isodraw/src/lib/styles.css` (662 lines); `web/src/index.css`; `web/src/components/ui`.

**What good looks like.** One set of tokens (color, radius, spacing, type scale, focus ring) defined once and used by both, with the editor exposing them as CSS variables a host can override for its brand. An inspector with collapsible sections (Label, Appearance, Size and position, Connection, Animation, Lifeline) that remember their state, and the most-used fields first.

---

## What's already good

Worth keeping, and worth showing buyers:

- **Undo** is reliable, coalesces typing and nudges, and returns to the level where the change happened.
- **Connections** inherit the last-edited style, can be reshaped by dragging segments, waypoints and ends, and have tasteful animations that respect reduced motion.
- **Tidy up** routes lines around things and places connection labels in clear spots; it's a strong feature that should run more often (L2).
- **2D and 2.5D** from one model, rotation, detail diagrams and the docs on every item are things the comparison tools don't have.
- **Dark mode** is handled carefully for text and connection colors (`inkFor`), apart from the icons (Q2).
- **Toolbar buttons have accessible names,** and the palette collapses on narrow screens.

## Suggested order

1. Q1–Q5 together: the first-ten-minutes fixes (labels, dark icons, AWS names, toolbar, framing).
2. L1 and L2: alignment guides and live routing, the two biggest "feels professional" gaps.
3. Q6–Q13, as one or two polish passes.
4. L3, L4 and L5: labels, the icon set and provider areas, which together make diagrams look like a cloud team's own.
5. L6, L7 and L8 before an enterprise pilot: performance at Terraform scale, no runtime CDN, and an accessibility statement.
6. L9–L12 as the product grows into a company standard.
