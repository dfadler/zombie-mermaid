---
'@zombie-mermaid/ascii-renderer': patch
---

ASCII: an edge that leaves a subgraph in a vertical flow with a label of two or more lines now starts on the subgraph's border and carries the whole label on its stroke, with line showing above and below it, as mermaid 12.3.0 draws it. The gap to its target grows to fit; the edge used to start on the inner node when the gap was short, and in a bottom-to-top flow only the label's first line was drawn, inside the subgraph (#3295).
