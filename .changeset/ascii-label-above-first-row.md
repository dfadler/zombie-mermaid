---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Fix, ASCII: an edge label on a run along the first row no longer vanishes. The label was slid up to a row above the canvas and clipped; it now sits on the row below the run, so every label of a diagram is drawn (LR and RL without a layout provider, #3311).
