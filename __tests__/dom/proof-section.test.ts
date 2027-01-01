// @vitest-environment jsdom
/**
 * Dedicated render coverage for `demo/components/proof-section.tsx`'s
 * `ProofSection`, split out of `index-app.tsx` (zombie-mermaid#932). The
 * slot-reel scroll-in animation is already exhaustively covered via
 * `IndexMainApp` in `__tests__/dom/index-proof-stats.test.ts`; this proves
 * the section's static content — both repos' real snapshot numbers and the
 * fixes-teaser link — renders correctly in isolation.
 */
import { createElement } from 'react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import dashboardData from '../../demo/dashboard-data.json' with { type: 'json' }
import { daysSince } from '../../demo/dashboard-model.ts'
import { ProofSection } from '../../demo/components/proof-section.tsx'

describe('ProofSection', () => {
  it('renders both repos’ labels and the real snapshot numbers as accessible text', () => {
    render(createElement(ProofSection))

    const { fork, upstream, generatedAt } = dashboardData
    const cards = [
      ['zombie-mermaid (this fork)', fork],
      ['beautiful-mermaid (upstream)', upstream],
    ] as const

    for (const [label, repo] of cards) {
      // Two stats can share a value (fork.openPRs === upstream.mergedPRs in
      // #3263 and #3324), so look each one up in its own repo's card and cell.
      const card = screen.getByText(label).parentElement as HTMLElement
      for (const [caption, value] of [
        ['since last commit', daysSince(repo.lastPushedAt, generatedAt)],
        ['merged PRs', repo.mergedPRs],
        ['open PRs', repo.openPRs],
      ] as const) {
        const cell = within(card).getByText(caption)
          .parentElement as HTMLElement
        // The aria-hidden slot reels repeat the digits 0-9, so skip them.
        expect(
          within(cell).getByText(String(value), { ignore: '[aria-hidden] *' }),
        ).toBeInTheDocument()
      }
    }
  })

  it('renders the fixes-teaser card linking to fork-fixes.html', () => {
    render(createElement(ProofSection))

    expect(
      screen.getAllByText(
        new RegExp(`${dashboardData.rescued.totalFixes} documented bugs`, 'i'),
      ).length,
    ).toBeGreaterThan(0)
    expect(
      screen.getByRole('link', { name: /see the evidence/i }),
    ).toHaveAttribute('href', 'fork-fixes.html')
    expect(
      screen.getByRole('link', { name: /live dashboard/i }),
    ).toHaveAttribute('href', 'dashboard.html')
  })
})
