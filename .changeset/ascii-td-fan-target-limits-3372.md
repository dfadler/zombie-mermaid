---
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII: in a top-to-bottom or bottom-to-top flowchart where three or more edges leave a subgraph for one node, that node is now drawn centred on the edges that enter it in more cases, as mermaid@12.3.0 places it: by more than two columns (as far as the nodes beside it allow), when its own outgoing edges share a trunk, when it has a self-loop, and when it sits inside a subgraph of its own (such a fan is now drawn from separate ports, with its steps above that subgraph's frame). A node straight below it moves with it. This needs a layout provider (the CLI and the root `zombie-mermaid` entry register one; `zombie-mermaid/ascii` and the bare `@zombie-mermaid/ascii-renderer` do not). SVG output is unchanged.
