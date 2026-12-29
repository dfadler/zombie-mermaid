---
'@zombie-mermaid/ascii-renderer': patch
---

ASCII with a layout provider: an edge whose port another line style already holds now ends on its own cell of the node's face, as mermaid 12.3.0 draws it, where it used to run up the node's border into a corner or the box. Its label sits on the long run on the far side of the bend with a stroke cell each side (#3317, #3318).
