---
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII: in a left-to-right or right-to-left flowchart where three or more edges leave a subgraph for one node, the middle edge's small steps are drawn in the columns nearest where mermaid@12.3.0 has them (before, the first stood beside the subgraph's frame and a late one two columns short of its neighbour's drop), and an outer edge on the far side of a two-step middle edge leaves the frame a row nearer its run, so its leg beside the target is the longer one, as mermaid's is. This needs a layout provider (the CLI and the root `zombie-mermaid` entry register one; `zombie-mermaid/ascii` and the bare `@zombie-mermaid/ascii-renderer` do not). SVG output is unchanged.
