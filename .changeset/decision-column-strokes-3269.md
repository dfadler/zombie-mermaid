---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII, TD/BT, with a layout provider: the edges between a decision that has four or more edges and the node drawn straight below it (two or more of them, two or more layers apart) each get a cell of their own on the decision's lower half and on the node's face, in the layout's order, as mermaid@12.3.0 draws one port per edge. Each bends once under the decision. Before, two of them shared a column and one crossed another (`┼`). A decision of even width in this arrangement is drawn one cell wider. LR/RL output and output without a layout provider are unchanged.
