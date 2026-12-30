---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Fix, ASCII: the label of an edge that leaves a subgraph in a top-to-bottom or bottom-to-top flowchart sits on the line with line showing above and below it, as mermaid@12.3.0 draws it, instead of touching the subgraph's border. This holds for a one-line label at any `paddingY` (the gap grows by a row), for an edge with an arrowhead at both ends, for an edge into another subgraph (the label sits between the two) and for one that leaves nested subgraphs (the label sits past the outer one). Two labelled edges from one subgraph to one node, and an edge with a labelled edge back, have both labels beside their own lines on the same rows; neither is drawn over the border.
