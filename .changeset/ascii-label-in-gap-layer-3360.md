---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': minor
---

Output change. ASCII with a layout provider, left-to-right and right-to-left flows: the label of an edge that spans layers, which mermaid 12.3.0 lays out in a gap between two node layers, is now drawn in that gap, beside the labels of the edges between those layers. It used to be centred on its run (#3360). New optional layout hint `AsciiEdgeHint.labelAfter` names the node before that gap; the bundled provider fills it. Output without a layout provider is unchanged.
