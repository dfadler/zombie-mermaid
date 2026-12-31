---
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII: a left-to-right or right-to-left flowchart where three or more edges leave a subgraph for one node, and another edge leaves it for a node in a nearer layer, draws the fan as mermaid@12.3.0 does. The target takes the subgraph's row, every edge leaves the frame from its own row, the outer edges rise beside the subgraph and their leg beside the target is the longer one. SVG output is unchanged.
