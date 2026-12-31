---
'zombie-mermaid': patch
'@zombie-mermaid/svg-renderer': patch
---

Output change, SVG: in an `architecture-beta` diagram with a non-default `architecture.fontSize`, a group widens to hold each member's label at that size, as mermaid@12.3.0 does (#3222). Default-size and ASCII output are unchanged.
