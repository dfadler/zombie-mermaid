---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

LR/RL flowcharts drawn without a layout provider: three or more unlabelled edges from different sources that all bend into one node's side face now end on a cell of their own with an arrowhead each, as mermaid@12.3.0 draws them, instead of sharing one trunk. The node's face grows to hold a cell per edge and the gap before it a column per bent leg.
