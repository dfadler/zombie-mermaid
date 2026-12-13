---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Fix, ASCII: an edge with no clear route no longer runs back through the node it leaves. The fallback stroke now steps out of the start face first, and a rerouted path is refused when it crosses the middle of its own source or target, so a node's text and border stay intact (property seeds 1 and 7 of the flowchart test).
