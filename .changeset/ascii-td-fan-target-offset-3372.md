---
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII: in a top-to-bottom or bottom-to-top flowchart where three or more edges leave a subgraph for one node and another edge leaves it for a different node, the target is drawn centred on the edges that enter it, as mermaid@12.3.0 places it, one or two columns from where it was. SVG output is unchanged.
