---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII: with the ELK layout provider registered (the root entry, the CLI and MCP), three or more edges that leave one subgraph for one node in a top-to-bottom or bottom-to-top flowchart are drawn as mermaid@12.3.0 routes them: each from its own port on the subgraph's wall, with one-column steps on rows the siblings share, labels on one row, and any other exit of the subgraph from a port of its own. They were a staircase with a row per edge. Output without a provider is unchanged.
