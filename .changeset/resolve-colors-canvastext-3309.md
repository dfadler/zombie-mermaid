---
'zombie-mermaid': patch
'@zombie-mermaid/svg-renderer': patch
---

Output change: `resolveColors` (CLI `--resolve-colors` and `--png`) no longer reads custom properties from `@media` blocks, so edges, node outlines and arrowheads get their theme colors instead of the forced-colors keyword `CanvasText`, which rasterizers cannot paint (#3309). The `@media` blocks stay in the SVG.
