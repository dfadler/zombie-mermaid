---
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII: in a top-to-bottom or bottom-to-top flowchart where three or more edges leave a subgraph for one node and another edge leaves it for a different node, the target is drawn centred on the edges that enter it, as mermaid@12.3.0 places it, one or two columns from where it was. This needs a layout provider (the CLI and the `zombie-mermaid` package register one; the bare `@zombie-mermaid/ascii-renderer` does not). The target keeps its former place when it is inside a subgraph, has a self-loop, or shares a trunk with other edges (two or more edges leaving it, or several entering it from other nodes). SVG output is unchanged.
