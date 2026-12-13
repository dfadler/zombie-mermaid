---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Fix, ASCII: two edges out of a decision to one node, and a decision's own branches that tie on their target, now take the decision's slant cells in the order they are declared, as mermaid@12.3.0 orders them. The first edge leaves on the left slant, so `VW` no longer sits inside `38`, and the right-slant start of `Decision Self-Loop with Duplicate Edges` no longer sits on the vertex.

In a vertical flow the strokes of a decision's parallel pairs now leave on four ports, bend in the gap below it and carry their labels on the drops, not along the decision's bottom row.
