---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Fix, ASCII: a reciprocal pair of labelled edges (`A -->|x| B` with `B -->|y| A`) whose routes share one run no longer draws both labels on the same cell, so the second label is no longer overwritten. The later label slides along the run and keeps a blank cell between the two.
