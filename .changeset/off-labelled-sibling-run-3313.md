---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

ASCII flowcharts drawn without a layout provider: an edge that would run along a labelled edge out of the same source is now routed on a path of its own, as mermaid@12.3.0 draws them, so the label sits on its own edge's run instead of on a row beside a shared stroke.
