---
'@zombie-mermaid/ascii-renderer': patch
---

ASCII flowcharts: a labelled TD/BT edge out of a subgraph whose gap to its target has only the arrowhead's row (`paddingY: 3`) now starts on the subgraph's border, as mermaid@12.3.0 draws it, with the label beside the arrowhead, instead of starting on the inner node and crossing the wall (#3295).
