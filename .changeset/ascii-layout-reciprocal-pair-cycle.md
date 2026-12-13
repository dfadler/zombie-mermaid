---
'@zombie-mermaid/svg-renderer': patch
'zombie-mermaid': patch
---

The ASCII layout provider breaks the cycle of a reciprocal pair the way mermaid@12.3.0 does: the first-declared edge is the forward one, so its target is no longer mirrored (#3286).
