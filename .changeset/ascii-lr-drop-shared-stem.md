---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII: in a left-to-right or right-to-left diagram with ELK layout hints, a forward edge that drops beside its target may now share the run along its source's row with a sibling that leaves the same port and turns elsewhere (`Edges Into and Out of Subgraphs` C->W, which rises in the column C->X falls in), as mermaid@12.3.0 draws it, instead of dropping beside the source. Top-down and bottom-up diagrams are unchanged.
