/**
 * #1392: two labelled edges into one LR node. The second edge's label used to
 * land on the row the first label already held and overwrite it, and the first
 * label then covered the tee where the second edge joins the row.
 */
import { describe, it, expect } from 'vitest'
import { renderMermaidASCII } from '@zombie-mermaid/ascii-renderer'

const SRC = `flowchart LR
  B --> C
  D -->|third label| E
  C -->|fourth label| E`

describe('ASCII fan-in labels (#1392)', () => {
  const out = renderMermaidASCII(SRC, { colorMode: 'none' })

  it('draws each label once and complete', () => {
    expect(out.match(/third label/g)).toHaveLength(1)
    expect(out.match(/fourth label/g)).toHaveLength(1)
  })

  // #3258: each edge ends on its own row of E's face, as mermaid@12.3.0 draws
  // them (C->E above D->E), so there is no shared tee.
  it('gives each edge its own arrowhead row on E', () => {
    const rows = out.split('\n')
    const heads = rows.flatMap((r, i) =>
      r.includes('►') && r.indexOf('►') > 20 ? [i] : [],
    )
    expect(heads).toHaveLength(2)
    expect(rows[heads[1]!]).toContain('third label')
  })
})
