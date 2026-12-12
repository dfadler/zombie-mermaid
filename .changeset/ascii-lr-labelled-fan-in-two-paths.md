---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Fix, ASCII: without a layout provider, labelled edges from different sources into one LR/RL node (`a -->|A0AA| c` and `b -->|aaA0A| c`) are two separate strokes, each ending on its own row of the node's face with its own arrowhead, as mermaid@12.3.0 draws them, instead of one shared stroke carrying both labels. Unlabelled side-face fan-ins keep their shared trunk.
