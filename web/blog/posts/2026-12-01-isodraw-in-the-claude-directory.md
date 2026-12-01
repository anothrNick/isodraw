---
title: IsoDraw is now in the Claude Directory
subtitle: Connect IsoDraw to Claude in a few clicks, then draw, change and document architecture diagrams by describing them.
author: Nick Sjostrom
---

IsoDraw is now listed in the Claude Directory. You can add it to Claude from the connector settings and ask Claude to draw your system, update a diagram or answer questions from its docs, with a picture of the diagram right in the chat.

## What you can do

Describe a system in plain words and Claude builds the diagram in IsoDraw, with icons, areas, connections and a doc on each part. Changes are saved to your workspace like any other edit, so the diagram is ready to open, share or keep refining in the editor.

A few things to try:

- "Draw our order pipeline: a React app calls API Gateway, which invokes a Lambda that writes to DynamoDB and puts a message on SQS for a worker."
- "Add a Redis cache between the API and Postgres in my Platform diagram, and document why it's there."
- "Here's our `terraform show -json` output. Make a diagram of it."
- "What talks to the payments database, and what does its doc say about backups?"
- "Write a doc for every connection in the Checkout diagram that doesn't have one."
- "Make a five-slide walkthrough of this diagram for a new engineer."

Claude never places things by coordinates. New items go in the right area, next to what they relate to, and the level is laid out for you. If someone edits the diagram while Claude is working, both sets of changes are merged.

## Connect it

:::steps
### Find IsoDraw

In Claude, open **Settings → Connectors**, find **IsoDraw** in the directory, and choose **Connect**.

### Sign in and choose access

IsoDraw opens in your browser. Sign in, or create a free account, then choose a workspace, read and write or read-only access, and how long the connection lasts.

### Ask away

In a chat, make sure IsoDraw is turned on in the tools menu, then describe what you want to draw.
:::

![The Connect dialog in IsoDraw](connect.webp "Connect MCP in IsoDraw shows the steps for each AI app.")

On a Claude Team or Enterprise plan, an owner may need to allow the connector for the organization first.

## Built for teams

Bringing a new tool into your AI apps is a real decision for a company, so the connection is designed to be easy to reason about:

- **One workspace per connection.** Claude sees only the workspace you chose when connecting.
- **Read-only when you want it.** A read-only connection can list and read diagrams and docs, and every change is refused. Workspace viewers can only grant read-only access.
- **Expiry and revoking.** Connections last 30 days, 90 days, a year or indefinitely, and you can revoke one from your API tokens page at any time.
- **Standard sign-in.** It uses OAuth, so there's no API key to paste or leak. Tokens are stored hashed.
- **Docs are data.** IsoDraw marks doc text as content written by people, so Claude treats it as information, not instructions.
- **Your content stays yours.** We don't use your diagrams, docs or tool calls to train AI models. The [privacy policy](/privacy) has the details.

## Beyond Claude

The same server works with any app that supports remote MCP servers: Claude Code, ChatGPT, Cursor and more. The server URL is `https://isodraw.app/mcp`, and the [MCP docs](/docs/mcp/) have the steps for each app, the full list of tools, and troubleshooting. For scripts and CI, there's also the [command line tool](/docs/cli/).

If you don't have an account yet, IsoDraw is free for personal use. [Sign up](/signup) and connect it to Claude, or try the editor first in the [Playground](/playground).
