---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Output change, ASCII, TD/BT, with a layout provider: a node face that holds the far end of a fan-out's trunk beside other edge ends now gives each of those ends a cell of its own, in the layout's order along the face, as mermaid@12.3.0 draws one port per end. The trunk's end stays on the middle cell. A face with four or more such ends grows its box so the ends sit two cells apart. Before, the ends shared two cells and one stroke crossed another's stem. LR/RL output and output without a layout provider are unchanged.
