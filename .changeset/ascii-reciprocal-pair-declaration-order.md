---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Fix, ASCII: the two lines of a straight up-and-down pair of edges (`A --> B` with `B --> A`) are ordered as mermaid@12.3.0 orders them: the edge written first is on the left, whichever way it points. Before, the downward edge was always on the right. Each label stays beside its own line.
