---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Fix, ASCII: in a left-to-right feedback cycle without a layout provider, an edge that leaves a node's bottom face for a target below and beyond it no longer draws its first run across the node's own text (`011l─────┼`). It steps out of the face first, so every node keeps its text and a label is no longer miscounted.
