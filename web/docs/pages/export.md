---
title: Export and import
nav: Export and import
description: Save a diagram as PNG, SVG, JSON or Markdown, and open diagram files.
---

## Export

**Export** in the toolbar saves the level you're viewing as a file.

![The Export menu](export.webp)

| Format | What you get |
| --- | --- |
| **PNG image** | A high-resolution picture for slides, docs and chat |
| **PNG, high resolution** | Twice as sharp again (4×), for print and big screens |
| **PNG, transparent background** | No canvas behind it, to place on your own slides |
| **SVG vector** | A sharp picture at any size, for docs sites and print |
| **Copy as PNG** | The picture on your clipboard, ready to paste (<kbd>⇧⌘C</kbd>) |
| **Diagram JSON** | The whole diagram, with every level and doc, to back up or open again |
| **Docs (Markdown)** | Every doc in the diagram as one Markdown file, in reading order |

Pictures match what's on screen: the view, the rotation and the theme. Slide outlines and the grid are left out. With components selected, tick **Selection only** to export just those and the connections between them. Files are named after the diagram and the level, such as `Payments - Checkout service.png`.

## Open

**Open** in the toolbar loads a file into the editor:

- **Diagram JSON** exported from IsoDraw, from the Playground or another account
- **Terraform state or plan JSON**, which becomes a new diagram. See [Import from Terraform](/docs/terraform/).

You can also drop a JSON file onto the editor. Image files dropped on the editor are added to the workspace's Images.

## From the command line

The [CLI](/docs/cli/) exports and creates diagrams in scripts and CI:

```bash
isodraw export "Payments" --format json > payments.json
isodraw export "Payments" --format md > ARCHITECTURE.md
isodraw diagrams create --title "Payments (copy)" --file payments.json
```
