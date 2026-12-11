---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII: in a left-to-right or right-to-left diagram with ELK layout hints, a back edge that leaves a decision's side face and rises beside its target (`Git Branching Workflow` E->B, `approved`) now leaves the decision's lower slant one row further down, so the riser beside the target is the longer leg and the edge reads as bending beside the target, as mermaid@12.3.0 draws it. Top-down and bottom-up diagrams are unchanged.
