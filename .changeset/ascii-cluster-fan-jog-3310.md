---
'@zombie-mermaid/ascii-renderer': minor
---

ASCII flowcharts (LR/RL, with a layout provider): the middle edge of a cluster-exit fan is drawn with a one-row step where mermaid@12.3.0 steps it across (`Five Cluster Exit Siblings` edge 3, #3310 case 2), instead of straight. New optional layout hint `AsciiEdgeHint.steps` carries a route's cross-axis steps (place along the flow and size in rows); the bundled ELK provider fills it for graphs with a cluster-exit fan.
