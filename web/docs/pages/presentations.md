---
title: Presentations
description: Draw slides on the diagram and present them. The camera flies from slide to slide while the docs walk alongside.
---

A presentation turns a diagram into a guided walk-through for a design review, onboarding or an incident retro, with nothing to export and nothing to keep in step. Slides are drawn right on the diagram, so they move with it.

![Presenting a slide](present.webp "Slide 2 of 5: the camera has flown to the front door, with the slide's notes in the docs panel.")

## Making slides

:::steps
### Draw a slide

Drag **Slide** from the Shapes tab onto the diagram, or select some components and click **Add a slide around these** in Properties. A slide is a dashed outline with a number and title.

### Choose what it shows

By default a slide shows whatever sits under its outline. To show exactly the items you want, even when other things sit in between, click **Choose the items instead** and add them under **Shows**. The outline is redrawn around them, and the items are tinted on the canvas while the slide is selected.

### Pick the docs to walk through

Under **Docs to walk through**, add the docs to step through on this slide, in order, and drag to reorder them. By default it walks through everything on the slide that has a doc. Add **Notes** for your own talking points, which show before the docs.

### Set the order

The **Slides** list in Properties shows every slide across all levels. Drag to reorder, or use **Earlier** and **Later** on a slide.
:::

![A slide selected in the editor](slides.webp "The first slide selected: its title, what it shows, the docs to walk through, notes and view.")

Slides can be drawn on any level, including inside [detail diagrams](/docs/detail-diagrams/). Each slide can also have its own **view** (2D or 2.5D, and which way it faces) and color. The **Slide outlines** button in the toolbar hides the outlines while you edit, and they never appear in exports, pictures or the docs site.

## Presenting

Click **Present** in the top bar, or **Present from this slide** on a slide.

- **Next:** <kbd>→</kbd>, <kbd>Space</kbd> or <kbd>PageDown</kbd>. On a slide with several docs, it steps through the docs first, then moves to the next slide.
- **Back:** <kbd>←</kbd> or <kbd>PageUp</kbd>. <kbd>Home</kbd> and <kbd>End</kbd> go to the first and last slide.
- **Docs panel:** <kbd>D</kbd> shows or hides it. **Full screen:** <kbd>F</kbd>. **Stop:** <kbd>Esc</kbd>.
- **Click an item** to read its doc without leaving the slide. <kbd>Esc</kbd> comes back.

Between slides, the camera zooms and pans so the audience keeps their bearings, diving into a component when the next slide is in its detail diagram. Everything off the slide is dimmed. The address keeps your place (`/present#3`), so a reload or **Back** returns to the same slide. With reduced motion turned on in your system settings, slides fade instead of flying.

> [!TIP]
> Start from the **Serverless order API, ready to present** template to see a finished presentation, or ask an AI app to "make a five-slide walkthrough of this diagram" through the [MCP server](/docs/mcp/).
