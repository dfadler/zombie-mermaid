---
'zombie-mermaid': patch
'@zombie-mermaid/svg-renderer': patch
---

Fix, SVG and ASCII: a flowchart with a subgraph is laid out with mermaid@12.3.0's `elk.spacing.portsSurrounding`, so edge ends sit as close together on a node as in mermaid (nine edges into one node spread over 22px, not 39px). The distance from a cluster to the target of several labelled exits in TD and BT is now exact for `Five`, `Six` and `Nine Cluster Exit Siblings`, and the ASCII layout hints use mermaid's edge-label boxes for LR and RL graphs with a cluster fan.
