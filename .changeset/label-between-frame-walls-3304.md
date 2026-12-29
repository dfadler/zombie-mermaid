---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

ASCII LR/RL diagrams: an edge label drawn in the gap between two frames (subgraphs, class namespaces) now has a stroke cell on each side, as mermaid@12.3.0 shows the line on both sides of a label, instead of sitting wall to wall (`┼stores┼` is now `┼┄stores┄┼`). Both frame walls keep their crossing.
