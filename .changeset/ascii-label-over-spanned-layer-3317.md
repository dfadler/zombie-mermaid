---
'@zombie-mermaid/ascii-renderer': minor
'zombie-mermaid': patch
---

ASCII flowcharts and state diagrams (LR/RL, with a layout provider): the label of an edge that spans layers sits over the middle layer it spans, where mermaid@12.3.0 lays it out, instead of half way along its run (#3317: `63B4` over `3yyrnb0d`, `4` over `RSd`). It stays centred on the run where the label is wider than that layer's column or another edge crosses the stretch. New optional layout hint `AsciiEdgeHint.labelOver` names a node of the label's layer; the bundled ELK provider fills it.
