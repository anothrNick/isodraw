---
title: Sequence diagrams
description: Show a flow step by step, with lifelines, messages and activation bars.
---

Sequence diagrams use the same components and connections as the rest of IsoDraw, so a service can appear in your architecture and in its sequences.

![A sign-in sequence](sequence.webp "The Sign-in sequence template: OAuth sign-in with PKCE, step by step.")

## Drawing one

1. Add participants. Drag **Lifeline** from the Shapes tab, or tick **Line below, for sequences** on any component in **Properties** to give it a lifeline.
2. Draw messages by dragging from one lifeline to another, top to bottom. Label each one with the call, such as `POST /token`. Drag the handle at the end of a lifeline to change its length.
3. Make returns dashed, and set the arrowheads with **Start** and **End** in the message's properties.

Activation bars are worked out from the calls and their returns. You can add bars by hand in a lifeline's properties, and **Back to automatic** works them out from the messages again. A **Frame** makes a `loop`, `alt` or `opt` fragment around some messages, and a **Note** adds a remark.

## Tips

- Sequence diagrams read best in the **2D** view (<kbd>Tab</kbd>).
- Put a sequence in a component's [detail diagram](/docs/detail-diagrams/) to show how that component handles a request.
- Each message can have its own doc, explaining why the step happens.
- AI apps can draw a whole sequence in one go with the MCP server's `addSequence` change. Try asking for "a sequence diagram of how sign-in works".
