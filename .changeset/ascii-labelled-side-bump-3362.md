---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Output change. ASCII with a layout provider, top-to-bottom and bottom-to-top flows: a labelled edge that mermaid 12.3.0 takes sideways to its label and back (for example `A -->|lab| C` past `A --> B --> C`) is now drawn as that bump, with the label on its run. It used to be a straight stroke (#3362). Output without a layout provider is unchanged.
