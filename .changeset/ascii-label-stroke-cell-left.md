---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Fix, ASCII: a label on a horizontal edge run keeps a stroke cell between the source's wall and its first letter, as mermaid draws the line on both sides of a label (`├─late return─►`, not `├late return─►`). Layout widens the gap by one cell where the label used to touch the wall (#3266).
