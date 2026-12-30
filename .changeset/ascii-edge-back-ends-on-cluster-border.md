---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Fix, ASCII: an edge that comes back up into a subgraph from a node below it (`S --> C` with `C --> S`, top-to-bottom or bottom-to-top) ends on the subgraph's border with its arrowhead outside, as mermaid@12.3.0 draws it, instead of crossing the border to the inner node.
