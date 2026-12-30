---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII: with the ELK layout provider registered (the root entry, the CLI and MCP), three or more edges that leave one subgraph for one node right below it (or above it, bottom-to-top) are drawn after mermaid@12.3.0's route: each from its own port on the subgraph's wall, with steps of one or two columns on rows the siblings share, single-line labels on one row, and any other exit of the subgraph from a port of its own. They were a staircase with a row per edge. The step sizes are not mermaid's (a few px there, a column or two here). A fan keeps its former drawing where a label has two lines, an edge's route has three turns or more, two strokes would share a cell, or another exit goes to a node a layer further on. Output without a provider is unchanged.
