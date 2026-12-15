import { afterEach, describe, expect, it } from 'vitest'
import {
  registerAsciiLayout,
  getAsciiLayout,
  renderMermaidASCII,
} from '@zombie-mermaid/ascii-renderer'
import { asciiLayoutProvider } from '../../../../src/ascii-layout-provider.ts'

// #3266: a label on a horizontal run kept no stroke cell between the source's
// wall and its first letter when the run's gap had been sized for the label
// and the arrowhead only (here the target also takes a second edge on its left
// face). Mermaid draws the line on both sides of a label, so layout now widens
// the gap until `├─label─►` has a stroke cell each side. Only an LR run has a
// label on a horizontal stroke (`labelFit`); RL, TD and BT lay it on a vertical
// stroke or beside it, and a flowchart of the same shape already centres it, so
// the use case is the case that fails without the fix.
const saved = getAsciiLayout()
afterEach(() => registerAsciiLayout(saved))

const useCase = `usecase-beta
    actor User
    actor Admin
    Admin --|> User
    systemBoundary Library
        Search(Search catalogue)
        Borrow(Borrow a book)
        Reserve
        Renew
        Fine(Pay a fine)
    end
    User -- Search
    User --> Borrow
    Borrow ..> : include Reserve
    Renew ..> : extend Borrow
    Admin <-- Fine
    Borrow -- late return --> Fine`

const render = (src: string, useAscii = false) =>
  renderMermaidASCII(src, { colorMode: 'none', useAscii })

describe('a label on a run keeps a stroke cell each side (#3266)', () => {
  for (const [mode, provider] of [
    ['no provider', saved],
    ['provider', asciiLayoutProvider],
  ] as const) {
    it(`use case: ├─late return─► (${mode})`, () => {
      registerAsciiLayout(provider)
      expect(render(useCase)).toMatch(/├─late return─+►/)
      expect(render(useCase, true)).toMatch(/\+-late return-+>/)
    })
  }
})
