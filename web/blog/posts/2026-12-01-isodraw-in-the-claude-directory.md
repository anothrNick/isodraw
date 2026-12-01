---
title: IsoDraw is now in the Claude Directory
subtitle: Connect IsoDraw to Claude in a few clicks, then draw, change and document architecture diagrams by describing them.
author: Nick Sjostrom
---

IsoDraw is now [listed in the Claude Directory](https://claude.ai/directory/isodraw). Add it to Claude and you can describe your system, paste some code or a Terraform state, and get a documented architecture diagram back, with a picture of it right in the chat.

## What you can do

Claude draws in your IsoDraw workspace: components with cloud icons, the connections between them, areas for VPCs and accounts, and detail diagrams for what's inside a service. Everything it makes is an ordinary IsoDraw diagram, ready to open, share or keep editing.

![A diagram with a doc on a component](docs-panel.webp "What Claude makes is a normal diagram, with a doc on each part.")

A few things to try:

- "Draw our order pipeline: API Gateway, Lambda, SQS, DynamoDB."
- "Add a Redis cache between the API and Postgres in my Platform diagram, and document why it's there."
- "Here's our `terraform show -json` output. Make a diagram of it."
- "What talks to the payments database, and what does its doc say about backups?"
- "Make a five-slide walkthrough of this diagram for a new engineer."

Claude never places things by coordinates. New items go in the right area, next to what they relate to, and the level is laid out for you. If someone edits the diagram while Claude works, both sets of changes are merged, and every save is a new version.

### Presentations

Ask for a walkthrough and Claude adds slides that move the camera from one part of the system to the next, with the docs alongside.

![Presenting a diagram](present.webp "A presentation flies from part to part, with each slide's notes.")

## Connect it

:::steps
### Find IsoDraw

Open the [IsoDraw listing](https://claude.ai/directory/isodraw), or search for IsoDraw in **Settings → Connectors**, and choose **Connect**.

### Sign in and choose access

Sign in to IsoDraw, or create a free account, then pick a workspace, read and write or read-only access, and how long the connection lasts.

### Ask away

In a chat, make sure IsoDraw is on in the tools menu, then describe what you want to draw.
:::

![The Connect dialog in IsoDraw](connect.webp "Connect MCP in IsoDraw has the steps for each AI app.")

On a Claude Team or Enterprise plan, an owner may need to allow the connector first.

## Built for teams

- **One workspace per connection.** Claude sees only the workspace you chose.
- **Read-only when you want it.** A read-only connection can read diagrams and docs, and every change is refused.
- **Expiry and revoking.** Connections last 30 days to indefinitely, and you can revoke one any time from your API tokens page.
- **Standard sign-in.** OAuth, so there's no API key to paste or leak.
- **Docs are data.** Doc text is marked as written by people, so Claude treats it as information, not instructions.
- **Your content stays yours.** We don't train AI models on your diagrams, docs or tool calls. See the [privacy policy](/privacy).

![The API tokens page](tokens.webp "Tokens and connections each have a workspace, an access level and an expiry.")

## Beyond Claude

The same server works with Claude Code, ChatGPT, Cursor and any app that supports remote MCP servers, at `https://isodraw.app/mcp`. The [MCP docs](/docs/mcp/) have steps for each app, and there's a [command line tool](/docs/cli/) for scripts and CI.

New to IsoDraw? It's free for personal use. [Sign up](/signup) and connect it to Claude, or try the [Playground](/playground) first.
