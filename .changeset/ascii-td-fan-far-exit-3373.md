---
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII: in a top-to-bottom or bottom-to-top flowchart where three or more edges leave a subgraph for one node and a last edge leaves it for a node a layer further on, that edge has its own port on the subgraph's frame and drops straight beside the first node, as mermaid@12.3.0 draws it. Before, it branched off another edge's line and the other edges lost their steps. This needs a layout provider (the CLI and the `zombie-mermaid` package register one; the bare `@zombie-mermaid/ascii-renderer` does not), and the former drawing stays where the first node is not drawn clear of that port or another node stands where the edge would drop. SVG output is unchanged.
