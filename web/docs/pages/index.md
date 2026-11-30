---
title: Introduction
nav: Introduction
description: IsoDraw is for drawing software architecture as diagrams that explain themselves, with docs on every part, in the browser or from your AI tools.
---

IsoDraw is a diagram editor built for software architecture. You draw your system in 2.5D or flat, with cloud icons, areas for accounts and networks, and connections. Every component and connection carries its own docs, so the diagram becomes the place your team goes to understand how things work.

![The IsoDraw editor with a three-tier web app](editor.webp "A three-tier web app in the editor: shapes and icons on the left, the diagram in the middle, properties and docs on the right.")

## What you can do

:::cards
- [Draw your system](/docs/drawing/) Shapes, isometric and cloud icons, areas, connections and notes, laid out for you with Tidy.
- [Go deeper with detail diagrams](/docs/detail-diagrams/) Open any component to draw what's inside it, as many levels deep as you need.
- [Document every part](/docs/writing-docs/) A Markdown doc on each component, connection and level, with tables, code and links to other parts.
- [Present it](/docs/presentations/) Slides drawn on the diagram. The camera flies between them while the docs walk alongside.
- [Import Terraform](/docs/terraform/) Turn `terraform show -json` into a documented diagram with the right icons.
- [Work from AI apps](/docs/mcp/) Connect Claude, ChatGPT or Cursor and draw, change and document diagrams in plain words.
:::

## How it fits together

- **Workspaces** hold your diagrams. Everyone gets a personal workspace, and teams share one. See [Workspaces and members](/docs/workspaces/).
- **Diagrams** have levels: the top level, plus a detail diagram inside any component.
- **Docs** live with the diagram, not in a separate wiki, and every diagram gets a [docs site](/docs/docs-site/) to read them.
- **Every save is a new version.** When two people edit at once, their changes are merged.
- **The same diagrams are available everywhere:** in the browser, through the [MCP server](/docs/mcp/) in AI apps, and from the [command line](/docs/cli/).

## Start here

:::cards
- [Quickstart](/docs/quickstart/) Make your first diagram from a template in two minutes.
- [Try the Playground](/docs/playground/) Use the editor with no account. Your diagram stays in your browser.
:::

> [!TIP]
> Press <kbd>⌘K</kbd> or <kbd>/</kbd> anywhere in these docs to search.
