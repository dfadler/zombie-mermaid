---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Fix, ASCII: a stroke that leaves a subgraph for a node past it (a fan of siblings, or a lone exit) starts on the subgraph's border, as mermaid@12.3.0 and the SVG draw it, instead of on the inner node's face and across the cluster wall. The inner node's own border stays intact.
