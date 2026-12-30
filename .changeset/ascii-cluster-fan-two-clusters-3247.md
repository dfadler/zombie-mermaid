---
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII: a left-to-right or right-to-left flowchart where three or more edges leave a subgraph for one node that lies above or below the subgraph's row draws them as mermaid@12.3.0 does: each edge is one Z, the edge that leaves farthest from the node turning nearest it, so they nest and none crosses another. Two subgraphs fanning into one node between them no longer share a column or cross. SVG output is unchanged.
