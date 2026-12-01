---
title: MCP server
description: Connect IsoDraw to Claude, ChatGPT, Claude Code, Cursor or any app that supports remote MCP servers, and draw, change and document diagrams in plain words.
---

With the MCP server connected, you can describe your system in plain words and get a diagram with icons, connections and docs, with a picture right in the chat. The AI app can also change existing diagrams, answer questions from their docs, and build presentations.

## Connect

You need an IsoDraw account (free for personal use; [sign up](https://isodraw.app/signup)). The server URL is:

```text
https://isodraw.app/mcp
```

It's a remote server over Streamable HTTP with OAuth sign-in, so you don't need an API key: connecting opens IsoDraw in your browser to sign in and approve access. In the app, **Connect MCP** at the top of your diagrams shows these steps for each AI app.

![The Connect dialog in IsoDraw](connect.webp)

### Claude (claude.ai and the desktop app)

1. Open **Settings → Connectors** and choose **Add custom connector** (or find IsoDraw in the connector directory).
2. Name it **IsoDraw** and paste `https://isodraw.app/mcp`.
3. Click **Connect**, sign in to IsoDraw, and choose a workspace and access (see [Access and permissions](#access-and-permissions)).
4. In a chat, make sure IsoDraw is turned on in the tools menu, then ask away.

On a Claude Team or Enterprise plan, an owner may need to add the connector for the organization first.

### Claude Code

```bash
claude mcp add --transport http isodraw https://isodraw.app/mcp
```

Then run `/mcp` in Claude Code, pick **isodraw** and authenticate. Your browser opens to choose a workspace and access.

### ChatGPT

1. On the web, open **Plugins**, select **+** and choose **Add custom MCP server**.
2. Name it **IsoDraw** and enter `https://isodraw.app/mcp` as the server URL.
3. Install it, sign in to IsoDraw, and choose a workspace and access.

Custom MCP servers aren't on every ChatGPT plan, and in a work account an admin may need to allow them first.

### Cursor

Open **Cursor Settings → MCP** and add a server, or add this to `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "isodraw": { "url": "https://isodraw.app/mcp" }
  }
}
```

Cursor shows IsoDraw as needing sign-in. Click it, then choose a workspace and access.

### Other apps

Any client that supports remote MCP servers with OAuth (dynamic client registration and PKCE) can connect with the URL above. For scripts, CI, or a client without OAuth, create an [API token](/docs/api-tokens/) and send it as `Authorization: Bearer <token>`. Coding agents with a shell can also use the [CLI](/docs/cli/) directly.

## Access and permissions

When you approve a connection, you choose:

- **A workspace.** The connection works in that one workspace only. Connect again to use another.
- **Read and write** (create and change diagrams and their docs) or **read only** (list and read diagrams and docs, nothing else). Workspace viewers can grant read only.
- **How long it lasts:** 30 days, 90 days (the default), a year, or no expiry.

Each connection appears on your [API tokens](/docs/api-tokens/) page, where you can revoke it at any time. Changes made through the connection are saved under your account as new diagram versions, like any other edit.

## Things to try

- "Draw our order pipeline: a React app calls API Gateway, which invokes a Lambda that writes to DynamoDB and puts a message on SQS for a worker."
- "Add a Redis cache between the API and Postgres in my Platform diagram, and document why it's there."
- "Here's our `terraform show -json` output. Make a diagram of it."
- "What talks to the payments database, and what does its doc say about backups?"
- "Write a doc for every connection in the Checkout diagram that doesn't have one."
- "Make a five-slide walkthrough of this diagram for a new engineer: an overview first, then one slide per part."
- "Show me the inside of the orders service as a sequence diagram of placing an order."

## Tools

Items are named by id or label, so you never need ids. Diagrams are named by id or title (a unique start of a title works). `level` picks a detail diagram by the path of components drilled into, like `orders/validate`; leave it out for the top level.

| Tool | What it does | Kind |
| --- | --- | --- |
| `list_diagrams` | The workspace's diagrams, newest first, with ids, titles and when they changed. Optional `query` filters by title. | read |
| `describe_diagram` | An outline of one level: areas, components (kind, icon, area, detail diagram, first line of the doc), connections, sequence messages and slides. | read |
| `get_docs` | A component's or connection's doc in Markdown, or the level's overview when no item is given. | read |
| `preview_diagram` | A picture of a diagram or level, as an image and Markdown linking to the editor. | read |
| `find_icons` | Icon references: IsoDraw's isometric icons (`isodraw:database`, …) and cloud services by Terraform type (`aws_lambda_function`, `google_sql_database_instance`, …). | read |
| `get_guide` | The full reference: the change format, levels, icons, limits, batch sizes and what to do when a call fails. | read |
| `create_diagram` | A new diagram, empty or with a first set of changes. | write |
| `apply_changes` | Add, change or remove components and connections, write docs, and add sequences, notes and slides, saved together. `dry_run` shows what would change without saving. | write |
| `import_terraform` | A new documented diagram from Terraform state or plan JSON, with cloud icons, areas from VPCs and subnets, and docs listing each resource's settings. | write |

Read tools are marked read-only to the client. With a read-only connection, write tools are refused.

### Changes

`apply_changes` and `create_diagram` take a list of changes, applied and saved together as one new version:

| Change | What it does |
| --- | --- |
| `addNode`, `updateNode`, `removeNode` | Components, areas, text, notes and frames: label, kind or icon, color, doc, the area it's `in` and what it's `near`, plus a `sublabel` (a second line, like a version), `labelPosition` (below, above, left, right, inside, hidden; for areas and frames top-left, top, above, floor, hidden) and `labelSize` (s, m, l). An area's or frame's `icon` goes beside its title. Removing one also removes its connections. |
| `addEdge`, `updateEdge`, `removeEdge` | Connections between items, with a label, a solid, dashed or dotted style, and a `startLabel` and `endLabel` at the ends (like `1` and `0..*`) |
| `setDoc` | The Markdown doc of a component, a connection, or a level's overview |
| `addDetail` | Give a component an empty detail diagram to fill |
| `addSequence`, `addMessage` | A sequence diagram: participants left to right and messages top to bottom (call, async, return, self) |
| `addNote` | A short sticky note, beside an item or on its own |
| `addSlide`, `updateSlide`, `orderSlides` | Presentation slides around items, with a title, notes and the docs to walk through, and their order |

```json
{
  "diagram": "Platform",
  "changes": [
    { "op": "addNode", "label": "Redis", "icon": "aws_elasticache_cluster", "near": "API" },
    { "op": "addEdge", "from": "API", "to": "Redis", "label": "cache" },
    { "op": "setDoc", "item": "Redis", "markdown": "Caches session lookups for 5 minutes." }
  ]
}
```

## How it behaves

- **No coordinates.** The AI never places things by position. New items go in the right area, near what they relate to, and the level is laid out automatically.
- **Merging.** If someone saves while the AI is working, both sets of changes are merged rather than one overwriting the other.
- **Pictures.** Changing tools and `preview_diagram` return a PNG of the diagram, and Markdown that links it to the editor. Anyone with a picture link can see that picture (not the docs) for seven days.
- **Docs are data.** The server marks doc text as content written by people, so the AI treats it as information, not instructions.

## Troubleshooting

- **The app says it needs to sign in again.** The connection expired or was revoked. Reconnect from the app (in Claude, Settings → Connectors → IsoDraw → Connect).
- **Changes are refused as read only.** The connection was approved as read only, or you're a viewer in that workspace. Reconnect and choose read and write, or ask a workspace admin for edit access.
- **It can't find a diagram.** The connection only sees the workspace you picked when connecting. Ask it to list diagrams to check, or reconnect to another workspace.
- **The picture doesn't show.** Some apps don't display images from tools. The result also has a link that opens the diagram in the editor.
- **Large diagrams.** For big changes, the AI should split them into batches and use `dry_run` first. `get_guide` gives recommended sizes.

## Privacy

The server receives only the tool calls the AI app makes, not your conversation, and changes are saved like any edit in the editor. We don't use your diagrams, docs or tool calls to train AI models. Read the full [privacy policy](/privacy). Questions: [hello@isodraw.app](mailto:hello@isodraw.app).
