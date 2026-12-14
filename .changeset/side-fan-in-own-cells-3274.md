---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

LR/RL: unlabelled edges from different sources that all bend into one side face now end on a cell of their own, as mermaid@12.3.0 draws them, instead of sharing one trunk and one arrowhead. This is the bare package (no layout provider); a straight edge or a bypass with its own ports in the group keeps its placing.
