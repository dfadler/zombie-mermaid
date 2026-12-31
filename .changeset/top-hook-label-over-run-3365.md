---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII, LR/RL: the label of a self-loop is drawn on the row above the loop's hook, centred on it, as mermaid@12.3.0 places it. It was written on the hook's run, touching both corners (`┌VES┐`), and a label longer than the run replaced the corners. Applies with and without a layout provider.
