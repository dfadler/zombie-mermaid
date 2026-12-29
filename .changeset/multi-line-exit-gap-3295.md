---
'@zombie-mermaid/ascii-renderer': patch
---

ASCII: an edge that leaves a subgraph in a vertical flow with a label of two or more lines now starts on the subgraph's border at any `paddingY`, as mermaid 12.3.0 draws it. The gap to its target grows to a row per label line; it used to start on the inner node when the gap was too short (#3295).
