---
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII: a top-to-bottom or bottom-to-top flowchart where three or more labelled edges leave a subgraph for one node, with labels wider than three columns, keeps the edges' ports close together as mermaid@12.3.0 does. Each edge steps out to its label and back by the size of mermaid's own steps, so the subgraph's node and the target keep their width (23 columns where they were 63 for five such edges). Fans whose labels cannot keep apart that way are drawn as before. SVG output is unchanged.
