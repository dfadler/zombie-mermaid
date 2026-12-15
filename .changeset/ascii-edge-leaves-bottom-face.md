---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Fix, ASCII: in a left-to-right feedback cycle without a layout provider, an edge to a node below and beyond its source that finds no clear route out of the bottom face now leaves the right face for the target's left face, as mermaid@12.3.0 draws it. Before, its first run crossed the source node's own text (`011l─────┼`).
