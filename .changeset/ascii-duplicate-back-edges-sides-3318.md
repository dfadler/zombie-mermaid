---
'@zombie-mermaid/ascii-renderer': patch
---

ASCII with a layout provider, vertical flows: two duplicate back edges past a node now go round opposite sides of that node, each with its label on its own vertical beside the node, as mermaid 12.3.0 draws them. They used to share one route up one side into a shared fan-in, with both labels beside it (#3318). Output without a layout provider is unchanged.
