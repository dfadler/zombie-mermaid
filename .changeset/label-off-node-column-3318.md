---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

ASCII LR/RL flowcharts with a layout provider: the label of a fan-out edge whose route ends by running along its target's own border column is now drawn on the run out of its source, as mermaid@12.3.0 places it. It used to sit beside that last leg and widen the target's box, which could cover another edge's label.
