---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII without a layout provider (the bare `@zombie-mermaid/ascii-renderer` package): a self-loop is now drawn as mermaid@12.3.0 draws it, a hook on the node's left face in TD/BT and on its top face in LR/RL, with one nested hook per duplicate loop. It used to leave the right face and come back into the bottom one, and duplicate loops shared one stroke and lost their labels. A loop on a node the grid has placed with another node's column or row beside that face keeps the old route. With a provider, nested hooks beside a node to their left no longer run through it.
