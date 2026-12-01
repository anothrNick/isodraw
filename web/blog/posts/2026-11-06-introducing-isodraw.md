---
title: Introducing IsoDraw
subtitle: Architecture diagrams that explain themselves, with docs on every part, in the browser or from your AI tools.
author: Nick Sjostrom
---

Today we're launching IsoDraw, a diagram editor built for software architecture. You draw your system, and every component and connection carries its own docs, so the diagram becomes the place your team goes to understand how things work.

![The IsoDraw editor with a three-tier web app](editor.webp "A three-tier web app: the palette on the left, the diagram in the middle, properties and docs on the right.")

## Why we built it

Every team has an architecture diagram somewhere. It's usually a picture in a wiki that was right the day it was drawn. The explanations live somewhere else: in a design doc, a README or someone's head. Six months later the boxes no longer match the system, and nobody is sure which parts of the doc still apply.

We wanted a diagram that holds its own explanations, that's easy to keep current, and that works where engineers already work, including the AI tools they now use every day.

## What's in it

### Draw in 2.5D or flat

Draw with isometric icons, cloud icons for AWS, Google Cloud and Azure, and plain shapes. Group things into areas for accounts, networks and regions, and connect them with labeled lines. Press <kbd>Tab</kbd> to switch between the isometric view and a flat one. **Tidy** lays out the whole level and routes the lines in one click.

### Docs on every part

Each component, connection and level has a Markdown doc, with tables, code and links to other parts. Select something to read about it, and every diagram gets a page where people can read all of its docs without editing anything.

### Detail diagrams and sequence diagrams

Open any component to draw what's inside it, as many levels deep as you need. Add a sequence diagram to any level to show how a request moves through the parts, step by step.

![A detail diagram inside the orders service](detail.webp "Open a component to draw what's inside it.")

### Bring your Terraform

Turn `terraform show -json` output into a documented diagram, with the right cloud icons, areas from your VPCs and subnets, and a doc on each resource listing its settings.

### Work from your AI tools

IsoDraw includes an [MCP server](/docs/mcp/), so Claude, ChatGPT, Cursor and Claude Code can draw, change and document your diagrams from a sentence. There's also a [command line tool](/docs/cli/) for scripts, CI and coding agents. Each connection uses one workspace, with read-only or read and write access, and you can revoke it any time.

### Share it

Preview links show a picture of a diagram anywhere: in a pull request, a ticket or a chat. Team workspaces give everyone the same diagrams, with roles for owners, admins, editors and viewers. Every save is a new version, and when two people edit at once, their changes are merged.

## Pricing

- **Free for personal use:** every feature in your personal workspace, up to 10 diagrams, with the CLI and the MCP server included.
- **Lifetime access for founding members:** a one-time $99 for a Pro workspace for good, for up to 4 people with unlimited diagrams. It's limited to the first 100 buyers, with refunds within 30 days, no questions asked.

## Try it

You can try the full editor right now in the [Playground](/playground), with no account. Your diagram stays in your browser. When you want to keep your work and share it, [sign up free](/signup), or read the [docs](/docs/) to see everything IsoDraw can do.

We'd love to hear what you think. Email [hello@isodraw.app](mailto:hello@isodraw.app) with feedback, ideas or the diagrams you make.
