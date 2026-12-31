---
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII: in a top-to-bottom or bottom-to-top flowchart where three or more edges leave a subgraph for one node, that node is now centred on those edges in full where another node or another edge's line stands beside it: the gap between them is widened to make the room, where before the node moved only as far as the gap allowed. The diagram is a few columns wider in those cases. This needs a layout provider (the CLI and the root `zombie-mermaid` entry register one; `zombie-mermaid/ascii` and the bare `@zombie-mermaid/ascii-renderer` do not). SVG output is unchanged.
