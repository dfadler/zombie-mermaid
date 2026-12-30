---
'@zombie-mermaid/ascii-renderer': patch
---

Output change. ASCII with a layout provider, left-to-right and right-to-left flows: the label of an edge that spans layers is now centred on the middle layer even when it is wider than that layer's node, as mermaid 12.3.0 places it; the gaps either side of the node take the text. It used to stay centred on its run, with one gap widened for it (#3361). Output without a layout provider is unchanged.
