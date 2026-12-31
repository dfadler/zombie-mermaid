---
'@zombie-mermaid/ascii-renderer': patch
'zombie-mermaid': patch
---

Vertical flows (TD and BT) without a layout provider: two exits from a subgraph to one target now leave its border side by side, as mermaid@12.3.0 draws them, when the first label is at most four cells wide. Before, the second ran round the frame's side.
