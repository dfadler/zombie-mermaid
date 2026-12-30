---
'@zombie-mermaid/ascii-renderer': patch
---

ASCII flowcharts (TD/BT): a self-loop label drawn on the loop's leg between two corners has a stroke cell each side (`└─VES─┘`), where it used to touch a corner (`└VES─┘`) or cover it (`abcdef─┘`). mermaid@12.3.0 shows line on both sides of an edge label (#3346).
