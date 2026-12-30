---
'@zombie-mermaid/ascii-renderer': patch
---

ASCII flowcharts (LR/RL): an edge out of a subgraph and the edge back from its target (`S --> C` with `C --> S`) are now both drawn between the subgraph's border and the node's facing side, each ending on a border, the edge declared first above the other, as mermaid@12.3.0 draws them. Before, the second one ran under the row and round the subgraph, ending on the inner node, with its label on the subgraph's border (#3295).
