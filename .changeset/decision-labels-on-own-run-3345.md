---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

ASCII flowcharts drawn with the layout provider, left-to-right and right-to-left: the label of an edge out of a decision is now on a horizontal run of its own edge, with the edge's line on both sides, as mermaid@12.3.0 draws it. It used to sit beside the edge's turn, on no stroke, or on the row above its last run.
