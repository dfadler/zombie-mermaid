---
'zombie-mermaid': patch
'@zombie-mermaid/svg-renderer': patch
---

Output change, SVG: a flowchart with a subgraph now lays its edge labels out in the boxes mermaid@12.3.0 uses (the text's width by a 24px line, laid out as 16px text, whatever size is drawn) and spaces parallel edges 20px apart as mermaid does, instead of 70px. In `Five Cluster Exit Siblings` (LR) the target now sits level with Start and the exits straddle its ports, as in mermaid; before, it sat 43px above them. `Nine Cluster Exit Siblings` (TD) puts the target 336px below the cluster, as mermaid does. Flowcharts without a subgraph are unchanged.
