---
'zombie-mermaid': patch
'@zombie-mermaid/ascii-renderer': patch
---

Output change. ASCII with a layout provider, left-to-right and right-to-left flows: a labelled edge that mermaid 12.3.0 takes out to its label and back (for example `A -->|lab| C` past `A --> B --> C`) is now drawn as that bump, one or two rows deep, with the label on its run. It used to be a straight stroke (#3362). The bundled provider now gives the `steps` hint for every flowchart edge. Output without a layout provider is unchanged.
