---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

ASCII, with a layout provider: a self-loop that is the diagram's only edge now ends both legs on its node's face, either side of the centre, as mermaid@12.3.0 draws it. The lower leg was drawn on the box's border row and ended on its corner (`└──└───┘`); in LR/RL one leg stood on the top-left corner. Output without a provider is unchanged.
