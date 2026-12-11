---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII: in a left-to-right or right-to-left diagram with ELK layout hints, the return stroke of a facing pair on a decision that has a third edge (`Git Branching Workflow` G->F, `fail`) now runs along the decision's own row and turns one row beside its target, as mermaid@12.3.0 draws it, instead of dipping into a lane below. Its label sits on the long run. A lone pair and larger groups are unchanged, and so are top-down and bottom-up diagrams.
