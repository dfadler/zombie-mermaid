---
'@zombie-mermaid/ascii-renderer': patch
---

ASCII flowcharts and state diagrams with a layout provider: an edge whose port cell is taken keeps its first route in vertical flows and at a decision's or a subgraph's end too, instead of an L along its node's border (`State: Notes`, `State: Connection Lifecycle`) or an arrowhead inside the target (#3344, #3345). A fan-in's bend row is no longer moved past a node in a vertical flow, and the inner lane of a decision's parallel pair bends beside its target as mermaid@12.3.0 draws it.
