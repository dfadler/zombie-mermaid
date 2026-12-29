---
'@zombie-mermaid/ascii-renderer': patch
---

ASCII flowcharts no longer lose an edge label in three cases found by the property sweep with a layout provider: a label routed onto a one-cell stub beside a node moves to the route's long run, as mermaid@12.3.0 places it (#3317); the later of two labels that share one short run in a vertical flow moves beside its own path instead of overwriting the earlier one (#3318); and a label that would land inside a node's box is drawn beside its path.
