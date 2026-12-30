---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

ASCII, with a layout provider: a self-loop that is the diagram's only edge now ends both legs on its node's face, either side of the centre, as mermaid@12.3.0 draws it. The lower leg was drawn on the box's border row and ended on its corner (`└──└───┘`); in LR/RL one leg stood on the top-left corner. In TD/BT the label of a self-loop beside another node is no longer drawn over that node's box, and the loop's leg stands two cells from its own node however wide the gap. Output without a provider is unchanged.
