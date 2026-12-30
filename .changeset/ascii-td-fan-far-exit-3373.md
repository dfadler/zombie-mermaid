---
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII: in a top-to-bottom or bottom-to-top flowchart where three or more edges leave a subgraph for one node and a last edge leaves it for a node a layer further on, that edge has its own port on the subgraph's frame and drops straight beside the first node, as mermaid@12.3.0 draws it. Before, it branched off another edge's line and the other edges lost their steps. SVG output is unchanged.
