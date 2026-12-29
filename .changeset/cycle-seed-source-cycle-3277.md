---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

ASCII flowcharts drawn without a layout provider: a group of nodes with no root (every node has an incoming edge) is now laid out starting from a cycle nothing else feeds, not from its first-declared node. A node the cycle feeds no longer takes a row of its own, so two labelled edges between the same two nodes downstream of a cycle are drawn as two strokes with a label each, as mermaid@12.3.0 draws them.
