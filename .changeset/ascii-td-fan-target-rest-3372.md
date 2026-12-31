---
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII: in a top-to-bottom or bottom-to-top flowchart where three or more edges leave a subgraph for one node, and that node is drawn centred on those edges: it is no longer drawn against or over another edge's line that runs beside it; a node straight below it follows it when that node is inside a subgraph of its own (the subgraph's frame moves too); and such a node follows as far as the nodes beside it allow, where before it stayed in place unless it could follow all the way. This needs a layout provider (the CLI and the root `zombie-mermaid` entry register one; `zombie-mermaid/ascii` and the bare `@zombie-mermaid/ascii-renderer` do not). SVG output is unchanged.
