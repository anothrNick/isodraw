---
title: Introducing IsoDraw
subtitle: Architecture diagrams that explain themselves, with docs on every part, in the browser or from your AI tools.
author: Nick Sjostrom
---

Today we're launching IsoDraw, a diagram editor built for software architecture. You draw your system, and every component and connection carries its own docs, so the diagram becomes the place your team goes to understand how things work.

![The IsoDraw editor with a three-tier web app](editor.webp "A three-tier web app: the palette on the left, the diagram in the middle, properties and docs on the right.")

## Why we built it

Every team has an architecture diagram somewhere, usually a picture in a wiki that was right the day it was drawn. The explanations live somewhere else: a design doc, a README, someone's head. Six months later the boxes no longer match the system.

We wanted a diagram that holds its own explanations, is easy to keep current, and works where engineers already work, including their AI tools.

## What's in it

### Draw in 2.5D or flat

Draw with isometric icons, cloud icons for AWS, Google Cloud and Azure, and plain shapes. Group things into areas for accounts, networks and regions. Press <kbd>Tab</kbd> to switch to a flat view, and **Tidy** lays out the level and routes the lines in one click.

![The same diagram in the flat view](flat-view.webp "The same three-tier app, one keypress later.")

### Docs on every part

Each component, connection and level has a Markdown doc, with tables, code and links. Select something to read about it, and every diagram gets a read-only page with all of its docs.

![A component's doc in the Docs tab](docs-panel.webp "The orders-api doc: a summary, a settings table and an example request.")

### Detail and sequence diagrams

Open any component to draw what's inside it, as many levels deep as you need. Add a sequence diagram to any level to show how a request moves through it, step by step.

![A detail diagram inside the orders service](detail.webp "Open a component to draw what's inside it.")

### Bring your Terraform

Turn `terraform show -json` output into a documented diagram, with the right cloud icons, areas from your VPCs and subnets, and a doc on each resource.

![A diagram imported from Terraform](terraform.webp "A small shop on ECS, generated from a state file with no manual edits.")

### Work from your AI tools

IsoDraw includes an [MCP server](/docs/mcp/), so Claude, ChatGPT, Cursor and Claude Code can draw, change and document your diagrams from a sentence. A [command line tool](/docs/cli/) covers scripts and CI. Each connection uses one workspace, read-only or read and write, and you can revoke it any time.

### Share it

Preview links show a picture of a diagram in a pull request, a ticket or a chat. Team workspaces come with roles, every save is a new version, and when two people edit at once their changes are merged.

![The Share menu](share.webp "Copy a preview link as an image or as Markdown.")

## Pricing

- **Free for personal use:** every feature, up to 10 diagrams, with the CLI and MCP server included.
- **Founding members:** a one-time $99 for a Pro workspace for good, for up to 4 people with unlimited diagrams. Limited to the first 100 buyers, with refunds within 30 days.

## Try it

Try the full editor in the [Playground](/playground), no account needed. When you want to keep and share your work, [sign up free](/signup) or read the [docs](/docs/).

We'd love to hear what you think at [hello@isodraw.app](mailto:hello@isodraw.app).
