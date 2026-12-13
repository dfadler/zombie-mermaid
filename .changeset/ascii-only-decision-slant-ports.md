---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Fix, ASCII: with ASCII-only borders (`useAscii`) a decision's slant ports are spread like the box-drawing ones, so the strokes of a decision's branches, its returns and its duplicate edges take the same cells in both charsets. `Decision Self-Loop with Duplicate Edges`, `Git Branching Workflow` and the three and four edges between two decisions used to draw merged strokes and labels away from their lines in ASCII-only mode.
