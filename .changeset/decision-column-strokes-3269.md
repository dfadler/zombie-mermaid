---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII, TD/BT, with a layout provider: the edges between a decision that has four or more edges and the node drawn straight below it (two or more of them, two or more layers apart) each get a cell of their own on the decision's lower half and on the node's face, in the layout's order, as mermaid@12.3.0 draws one port per edge. Each bends once under the decision. Before, two of them shared a column and one crossed another (`┼`). A decision of even width in this arrangement is drawn one cell wider. Unchanged: LR/RL output, output without a layout provider, and a decision in this arrangement whose lower half holds more than five edges, whose edges to that node are not next to one another along it, one of whose edges the layout bends just above the node, or whose node has another edge on the face that looks at the decision.
