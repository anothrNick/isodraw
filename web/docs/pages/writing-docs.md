---
title: Writing docs
description: A Markdown doc on every component, connection and level, written right next to the diagram.
---

Docs are what make an IsoDraw diagram explain itself. Each component, each connection and each level has its own doc, so the answer to "what is this and why is it here?" lives on the thing itself.

![The Docs tab for a component](docs-panel.webp "The orders-api component's doc: a summary, a settings table and an example request.")

## Opening a doc

Select something and open the **Docs** tab in the sidebar, or press <kbd>D</kbd>. With nothing selected, the tab shows the level's **overview**: the doc for the diagram as a whole, or for the component whose detail diagram you're in.

A doc's breadcrumb shows where it sits, and the bar at the top shows the component's detail diagram, if it has one.

## Writing

The editor formats as you type, and Markdown shortcuts work: `#` for a heading, `-` for a list, `>` for a quote, and three backticks for a code block. Select text for bold, italic, strikethrough, inline code and links.

Type <kbd>/</kbd> for blocks:

| Block | What it inserts |
| --- | --- |
| Heading 1–3 | Section headings |
| Bullet, numbered and task lists | Lists, including checkboxes |
| Quote and code block | A quotation, or code with monospace formatting |
| Table | A 3×3 table. Add and remove rows and columns from its menu. |
| Divider | A horizontal rule |
| Diagram | A small IsoDraw diagram drawn inside the doc |
| Mermaid diagram | A Mermaid flowchart, sequence or other diagram from text |
| Detail diagram | A picture of this component's detail diagram |
| Link a component | The same as typing <kbd>@</kbd> |

## Linking components

Type <kbd>@</kbd> and start typing a name to link to another component or connection. In the docs site, the link goes to that item's page. In the editor, clicking it selects the item, centers it and shows its doc.

## What to write

A good doc answers what a new teammate would ask:

- **What it is:** one or two sentences, such as "The Lambda function behind every `/orders` route."
- **Settings:** a table of the runtime, size, limits and permissions.
- **How it's used:** example requests, the events it publishes, and who calls it.
- **Why:** the decisions behind it, and what was tried before.
- **Where to look:** links to the repo, dashboards and runbooks.

> [!TIP]
> AI apps connected through the [MCP server](/docs/mcp/) can write docs for you. Try "write a doc for every connection in this diagram that doesn't have one".

## Downloading docs

**Export → Docs (Markdown)** saves every doc in the diagram as one Markdown file, in reading order. See [Export](/docs/export/).
