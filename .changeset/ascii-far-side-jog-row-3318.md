---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Fix, ASCII (with a layout provider, top-to-bottom or bottom-to-top): a back edge drawn round the far side of the node between its ends now bends beside its source, past the run of an edge that arrives at that source, as mermaid@12.3.0 draws it, so the two no longer cross.
