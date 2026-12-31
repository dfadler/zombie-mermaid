---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII, TD/BT: an edge label on a horizontal run keeps a stroke cell on each side where the run has exactly two cells to spare, as mermaid@12.3.0 shows the line on both sides of a label. An even-width label there used to touch the start of its run, a corner (`└Vw3cJj4T┄┄┐`, now `└┄Vw3cJj4T┄┐`) or a node's wall, where it could cover an arrowhead. Applies with and without a layout provider; a label is not moved onto a cell where another edge crosses or joins the run. LR/RL output is unchanged.

Output change, ASCII, TD/BT, with a layout provider: two edges between the same two nodes in neighbouring layers and different columns are each drawn as a Z on cells of their own, each label beside its own edge. The second used to run out along the gap and fold back under another edge. Unchanged: a pair whose two edges the layout bends on different sides of the middle, a pair whose source has a back edge on its flow face, a pair with a labelled edge in the first column, LR/RL, and output without a layout provider.
