---
'@zombie-mermaid/svg-renderer': patch
'@zombie-mermaid/ascii-renderer': patch
'zombie-mermaid': patch
---

The ASCII layout provider breaks the cycle of a reciprocal pair the way mermaid@12.3.0 does: the first-declared edge is the forward one, so its target is no longer mirrored (#3286). With ELK hints, an edge that lands on its own cell of the target no longer shares its source's fan-out trunk, so two edges into a narrow node keep an arrowhead each (#3288).
