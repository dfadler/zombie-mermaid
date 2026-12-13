---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Fix, ASCII: an edge with no clear route no longer runs through its own node: the fallback stroke steps out of the start face first, and a rerouted path is refused when it crosses the middle of its own source or target, so a node's text and border stay intact. Without layout hints, the dotted back edge of a reciprocal pair whose partner has another line style now runs between the same two flow faces as its partner, as mermaid@12.3.0 draws it, and no longer shares a port row with an unrelated stroke on the same face.
