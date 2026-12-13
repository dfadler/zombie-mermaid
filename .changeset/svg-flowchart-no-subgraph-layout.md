---
'zombie-mermaid': patch
'@zombie-mermaid/svg-renderer': patch
---

Fix, SVG: a flowchart without a subgraph is now laid out the way mermaid@12.3.0 lays it out: label boxes at 16px, its ports-surrounding margin and parallel-edge spacing, so `Dense Duplicate Edges` bends its `b --> c` pair at 0.40 and 0.20 as mermaid does (it was 0.50), and a node thinner than 24px (a small circle) sits on the edge that reaches it. Parallelograms and trapezoids are 39px tall (the alt trapezoid 54px), as in mermaid.
