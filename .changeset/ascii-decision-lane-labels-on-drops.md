---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Fix, ASCII: the labelled strokes of a decision in a vertical flow keep every label on its own drop, as mermaid@12.3.0 draws them. Two labelled strokes that land on one node arrive a label apart, so `Fp` and `Zq` no longer touch, and a decision's labelled strokes bend a row apart, as mermaid's do, instead of two rows.
