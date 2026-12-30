---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII without a layout provider, LR/RL: in an unlabelled fan-in into a side face, an edge that runs straight in from the node's own row now ends on a cell of its own between the bent ones, as mermaid@12.3.0 draws it (`A & B & D --> C`: three arrowheads instead of one shared trunk). A group that also holds a bypass under the row keeps its trunk.
