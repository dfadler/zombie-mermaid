---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Fix, ASCII: when two labelled edges end in one node and share a run, both labels no longer slide onto the same row and overwrite each other (`aaA0A` and `A0AA` came out as `a0AA`); the second label now slides clear of the first.
