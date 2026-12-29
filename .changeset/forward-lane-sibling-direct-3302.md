---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

ASCII flowcharts drawn without a layout provider: when a back edge is declared before the forward edge between the same two nodes and is routed round the diagram, the forward edge now takes the direct route between them. It used to be given a side lane, which between two adjacent nodes folded back over its own path and put its label on a stub.
