---
title: Drawing diagrams
nav: Drawing
description: Components, icons, areas, connections, notes and frames, and how to arrange them.
---

## Components

A component is anything in your system: a service, a database, a queue, a user. Add one from the palette by clicking it (it lands near the middle of the view, in a free spot) or dragging it onto the canvas. Long labels wrap under the component.

- **Shapes** (block, cylinder, hexagon, pyramid, cone, sphere) are 3D solids. Choose a color, and set width, depth and height in **Properties**.
- **Icons** come from the Isometric, AWS, GCP, Azure, Lucide and Images tabs. An icon can be shown as a **Tile** (an icon on a block), **Standing** (a billboard facing you) or **Flat** (lying on the ground).
- **Text** is a free label for titles and captions.

Select a component to change its label, color, style and size in **Properties**. Under the label you can add a **Second line** for a technology or version, like `PostgreSQL 16`, which shows in a smaller, quieter type. **Label position** puts the label below the component (the default, or on a block's face in the flat view when it fits), above it, to its left or right, on it, or hides it. **Label size** makes it small, medium or large. Select several components to change all their labels at once. **To back** and **To front** change which of two overlapping items is drawn on top. **Lock position** stops it from moving by accident.

## Areas

Areas group components: an AWS account, a VPC, a subnet, a Kubernetes namespace, a team. Draw one with **Area** or **Circle area** from the Shapes tab, or select some components and press <kbd>⌘G</kbd> to wrap them in a new area.

- Drop a component inside an area to put it in. Moving the area moves everything in it.
- Areas can be nested: subnets inside a VPC inside an account.
- An area's title stands upright in its top-left corner. In **Properties**, **Label position** moves it to the top center, above the outline, or paints it **On the floor** as before, and **Icon** puts an icon beside it (search for one, like `vpc` or `lambda`). Frames take the same options for their title tab.
- Labels never draw over each other: when a component's label would land on another one, the newer label moves above, beside or below its component. Labels you've positioned stay where you put them.
- In an area's properties, **Resize to wrap the contents** fits it to what's inside, and **Remove the area, keep its contents** (<kbd>⇧⌘G</kbd>) ungroups it.

## Connections

Press <kbd>C</kbd> (or click **Connect** in the toolbar) and drag from one component to another. Press <kbd>V</kbd> to go back to selecting.

Right-angle and curved connections find their own way around the components in their way, as you draw them and as you move things. Shape a connection by hand (drag its segments or bends) and it keeps your shape; **Reset route** in its properties hands it back to the router. To keep every line exactly as drawn until you choose **Tidy up**, turn off **Route lines around things** in the toolbar (or under **⋯** on narrow screens).

Select a connection to set its:

- **Label**, such as `HTTPS`, `SQL` or `publishes OrderPlaced`. Drag the label to slide it along the line or off to one side, or pick **Start**, **Middle** or **End** and **Beside the line**. Once you've placed a label, **Tidy up** and the router leave it where you put it.
- **Start label** and **End label**: small labels at each end, for cardinality (`1`, `0..*`) or ports (`:443`)
- **Line style:** solid, dashed or dotted
- **Routing:** orthogonal, curved or straight
- **Color and width**, and the arrowheads at its **Start** and **End**
- **Animation:** marching dashes, data packets, a travelling pulse or a breathing glow, to show which way data flows. The toolbar's pause button stops all of them.

## Notes and frames

- A **Note** is a sticky note for a remark or a to-do. Set it to follow a component, and it moves with that component.
- A **Frame** is a thin titled outline that groups things without an area's fill. It works well for a step in a process, or a `loop` or `alt` fragment in a [sequence diagram](/docs/sequence-diagrams/).

## Arranging

- **Snap:** items snap to the grid as you drag, and to the edges and centers of nearby items, with a guide line to show it. Hold <kbd>⌥</kbd> to move freely.
- **Align and space:** select several components to line them up (left, center, right, top, middle, bottom) or space them evenly from **Properties**, or with <kbd>⌥A</kbd>, <kbd>⌥H</kbd>, <kbd>⌥D</kbd>, <kbd>⌥W</kbd>, <kbd>⌥V</kbd>, <kbd>⌥S</kbd>. Locked items stay put and the others line up on them.
- **Restyle many at once:** with several components or connections selected, **Properties** changes them all; fields where they differ say *Mixed*. <kbd>⌥⌘C</kbd> and <kbd>⌥⌘V</kbd> copy one item's style onto others.
- **Nudge:** the arrow keys move the selection, and <kbd>⇧</kbd> with an arrow moves it a full grid step.
- **Duplicate, copy and paste:** <kbd>⌘D</kbd>, <kbd>⌘C</kbd> and <kbd>⌘V</kbd>.
- **Tidy up** in the toolbar lays out the whole level by flow, routes lines around things and places the labels. Undo with <kbd>⌘Z</kbd> if you preferred it before.

> [!TIP]
> You don't have to draw by hand. Connect an [AI app](/docs/mcp/) and describe your system. New items are placed and laid out for you, and you can tidy up in the editor afterwards.
