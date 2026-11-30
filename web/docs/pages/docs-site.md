---
title: The docs site
description: Every diagram is also a docs site, with a page for each documented part and a picture showing where it sits.
---

Click **Docs** in the editor's top bar to read the diagram as a docs site. It's the best way to hand a system to someone new: they read page by page, and each page shows where that part sits in the bigger picture.

![The docs site for the serverless example](docs-site.webp "The orders-api page: the navigation on the left, and the page with a picture of the diagram, the component highlighted.")

## What's on it

- **Navigation** on the left lists the diagram's components in reading order, grouped by area, with detail diagrams nested under their component.
- **The overview page** is the diagram's own doc, with a picture of the whole diagram.
- **Each component and connection page** shows its doc, with a picture of the level it's on and the item highlighted.
- **Detail diagrams** appear under their component. A page can show the inside of its component, too.
- **Links** you made with <kbd>@</kbd> go to the linked item's page.

The docs site is read-only. Click **Edit** in the top bar to go back to the editor.

## Who can see it

Anyone in the workspace can read the docs site, including viewers. It isn't public: [picture links](/docs/sharing/) share a picture of a diagram outside the workspace, but not its docs.

## Taking docs elsewhere

To put the docs in a repo or wiki, use **Export → Docs (Markdown)** in the editor, or `isodraw export <diagram> --format md` from the [CLI](/docs/cli/).
