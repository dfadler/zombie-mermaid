---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII: with the ELK layout provider registered (the root entry, the CLI and MCP), an edge's bend is read from a layout with mermaid@12.3.0's label boxes for every flowchart, and the grid follows it in two more places: a stroke between two subgraph frames bends before the middle of the gap where mermaid bends it there (the gap gets one more column), and the outer strokes of a decision's parallel pairs bend mid-gap in a left-to-right flow. A jog whose two turns land on one cell is drawn as a straight run. Output without a provider is unchanged.
