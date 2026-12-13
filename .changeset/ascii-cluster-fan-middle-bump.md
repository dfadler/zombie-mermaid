---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Fix, ASCII: when six or more strokes leave a subgraph for one node in a left-to-right or right-to-left flow, the middle one that mermaid@12.3.0 draws as a bump round the middle of the target is drawn as a bump too, nested with the strokes that go round the target, instead of straight.
