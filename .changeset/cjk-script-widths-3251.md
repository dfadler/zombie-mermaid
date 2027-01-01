---
'zombie-mermaid': patch
'@zombie-mermaid/core': patch
'@zombie-mermaid/svg-renderer': patch
---

Output change, SVG: in the default font, CJK labels are measured per script (Han 1.02em, kana 1em, Hangul 0.865em) instead of a flat 1.08em, so their boxes match mermaid@12.3.0's on macOS (#3251). On a system whose Hangul font is wider, Korean labels sit closer to their box. A pie legend with CJK or other non-ASCII labels is no longer measured too narrow. ASCII output is unchanged.
