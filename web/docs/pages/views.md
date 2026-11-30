---
title: Views and layout
description: 2.5D and flat views, rotating, the grid, and laying out a level automatically.
---

## 2.5D and 2D

Every diagram can be shown two ways. Switch with the **2.5D** and **2D** buttons in the toolbar, or press <kbd>Tab</kbd>.

- **2.5D** is an isometric view: components are solids with height, and areas lie on the floor. It's the view people remember.
- **2D** is a flat, top-down view, like a classic boxes-and-lines diagram. It works well for dense diagrams and sequence diagrams.

The view is saved with the diagram, so everyone who opens it, and its pictures and docs site, see it the same way.

![The same diagram in the 2D view](flat-view.webp "The three-tier app from the editor tour, in the 2D view.")

## Rotating

In 2.5D, **Rotate left** and **Rotate right** (<kbd>⇧R</kbd> and <kbd>R</kbd>) turn the view a quarter turn at a time, so you can see behind tall components. The status line shows which way the view faces (N, E, S or W).

## Tidy up

**Tidy up** in the toolbar lays out the level you're on:

- Components are arranged in columns by the direction of flow.
- Connections are routed around things rather than through them.
- Labels are placed where they don't collide.

It works on one level at a time, and areas keep their contents. [Slides](/docs/presentations/) are redrawn around the items they show. If you liked it better before, undo with <kbd>⌘Z</kbd>.

## Display options

- **Grid:** show or hide the grid.
- **Slide outlines:** show or hide the slides drawn on the diagram while you edit.
- **Connection animations:** play or pause the animation on animated connections.
- **Zoom:** the toolbar's minus and plus, or scroll and pinch. **Fit to content** frames the whole level.
