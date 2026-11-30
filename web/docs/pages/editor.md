---
title: The editor
nav: Editor tour
description: A tour of the editor, from the top bar and toolbar to the palette, canvas and sidebar.
---

![The editor](editor.webp)

## Top bar

- **Title:** click to rename the diagram. Next to it, the save status shows "Saved" or "Unsaved changes". Saving is automatic.
- **Edit and View:** Edit shows the drawing tools. View hides them, so you can browse the diagram and read its docs without moving anything by accident.
- **Share:** copy a [picture link](/docs/sharing/) of the level you're on.
- **Present:** walk through the diagram's [slides](/docs/presentations/).
- **Docs:** read the diagram as a [docs site](/docs/docs-site/).
- **More (⋯):** copy the diagram to another workspace, or move it.

## Toolbar

From left to right:

| Group | What it does |
| --- | --- |
| Panel | Show or hide the shapes and icons panel |
| View | **2.5D** or **2D** (<kbd>Tab</kbd>), and rotate the 2.5D view (<kbd>R</kbd>, <kbd>⇧R</kbd>). See [Views and layout](/docs/views/). |
| Tools | **Select** (<kbd>V</kbd>) and **Connect** (<kbd>C</kbd>) |
| History | Undo and redo |
| Zoom | Zoom out and in, and fit the diagram to the screen |
| Tidy up | Lay out this level by flow, route its lines around things and place the labels |
| Display | Show the grid, show slide outlines, and play or pause connection animations |
| Open | Open a diagram JSON file, or import Terraform state or plan JSON |
| Help | Help and keyboard shortcuts (<kbd>?</kbd>) |
| Export | PNG, SVG, diagram JSON or the docs as Markdown. See [Export](/docs/export/). |
| Sidebar | Show or hide the sidebar on the right |

## Palette

The panel on the left holds everything you can add, in tabs:

- **Shapes:** block, cylinder, hexagon, pyramid, cone, sphere, area, circle area, text, note, frame, slide and lifeline.
- **Isometric:** IsoDraw's own isometric icons (users, laptop, database, server and more). They take the item's color.
- **AWS, GCP, Azure:** official cloud service icons, with search.
- **Lucide:** general-purpose line icons.
- **Images:** logos and pictures uploaded to the workspace. Use **Upload** or **From URL**, or drop image files anywhere on the editor.

Click an item to add it in the middle of the view, or drag it to where you want it.

![The AWS tab of the palette](palette.webp "Cloud icons are searchable. The 2D view is shown here.")

## Canvas

Drag empty space to pan, and scroll or pinch to zoom. Click to select, and <kbd>⇧</kbd>-drag to select a box of items. The status line at the bottom shows the view and counts the components, connections and slides on this level.

## Sidebar

- **Properties:** settings for what's selected: label, color, style, icon, size and position for a component; label, line, path and animation for a connection. With nothing selected, it shows the level and its slides.
- **Docs:** the doc of what's selected, or the level's overview. See [Writing docs](/docs/writing-docs/).

![A component selected, with its properties](inspector.webp "Selecting the load balancer shows its properties: the area it's in, label, tile color, style, icon, size and position.")
