---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Fix, ASCII: when two labelled edges join the same pair of nodes and are drawn on one stroke, the second label was dropped (`A0AAaaAA` vanished beside `0aAaAA0A`, LR and RL without an ELK layout). The run is now widened to hold both labels.
