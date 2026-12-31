---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Without a layout provider, a self-loop now stays mermaid's hook on the left or top face where another node's box spans the grid line beside that face. Labels and nested hooks with nothing in their way run out left of or above the diagram instead of widening that box (#3364).
