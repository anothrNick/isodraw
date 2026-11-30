---
title: Detail diagrams
description: Open a component to draw what's inside it, as many levels deep as you need.
---

A detail diagram shows the inside of one component: the functions in a Lambda, the services in a cluster, the tables in a database. It keeps the top level readable while the detail stays one click away.

![Inside the orders function](detail.webp "Inside the orders-api component of the serverless template. The breadcrumb at the top shows where you are.")

## Going in and out

- **Go in:** double-click a component that has a detail diagram, or select it and press <kbd>Enter</kbd>.
- **Go up:** press <kbd>Esc</kbd> or <kbd>⌥↑</kbd>, or click a level in the breadcrumb at the top left of the canvas.

Components with a detail diagram are marked on the canvas, and the status line counts what's on the level you're viewing.

## Adding one

Select the component, open the **Docs** tab, and add a detail diagram from the bar at the top of its doc. IsoDraw opens the new, empty level so you can start drawing. You can also type <kbd>/</kbd> in the component's doc and choose **Detail diagram** to show a picture of its inside in the doc.

## How levels work

- Each level has its own components, connections, areas, slides and overview doc. The overview of a detail diagram is the doc of the component it belongs to.
- Levels can nest as deep as you need: `orders` → `validate` → …
- The view (2.5D or 2D) is set on the top level, and every level follows it.
- The [docs site](/docs/docs-site/) shows detail diagrams nested under their component, and [slides](/docs/presentations/) can be drawn on any level. Presenting dives into the component on the way.
- In the [MCP server](/docs/mcp/) and the [CLI](/docs/cli/), a level is named by the path of components drilled into, like `orders/validate`.
