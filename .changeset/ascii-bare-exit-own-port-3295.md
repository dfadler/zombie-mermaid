---
'@zombie-mermaid/ascii-renderer': patch
'zombie-mermaid': patch
---

Vertical flows (TD and BT): an edge leaving a subgraph that turns below the frame beside a member's edge now gets a point of its own on the border, as mermaid@12.3.0 draws it. In BT, such an edge no longer runs along the frame's wall.
