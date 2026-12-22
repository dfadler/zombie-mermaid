---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Fix, ASCII (with the layout provider, the CLI's default): the edges of a diagonal parallel group now all leave their source by the flow face, as mermaid@12.3.0 and ELK draw them, instead of the second one leaving by the bottom face and doubling back on its own lane (two labels ran together as `aAAA0a`, #3311). A label on a Z whose vertical sits beside the source goes on the long run, not on the two-cell stub over the source's text.
