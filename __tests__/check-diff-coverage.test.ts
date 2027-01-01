import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  isTrackedTsFile,
  parseChangedLinesFromDiff,
  parseLcovContent,
  computeDiffCoverage,
  loadCoverageExempt,
  DIFF_PATHS,
} from '../scripts/check-diff-coverage.ts'

describe('isTrackedTsFile', () => {
  it('accepts a .ts file directly under src/', () => {
    expect(isTrackedTsFile('src/foo.ts')).toBe(true)
  })

  it('accepts a .ts file nested under src/', () => {
    expect(isTrackedTsFile('src/ascii/converter.ts')).toBe(true)
  })

  // The workspace packages carved out of src/ by #625 are library source
  // too — the gate has to keep seeing them.
  it('accepts a .ts file under a workspace package', () => {
    expect(isTrackedTsFile('packages/core/src/theme.ts')).toBe(true)
    expect(
      isTrackedTsFile('packages/svg-renderer/src/layout-engine/to-elk.ts'),
    ).toBe(true)
  })

  it('rejects files under src/__tests__/', () => {
    expect(isTrackedTsFile('src/__tests__/foo.test.ts')).toBe(false)
  })

  // Tests colocated inside a workspace package (packages/<name>/src/__tests__/)
  // must be excluded the same way as src/__tests__/ above.
  it('rejects files under a workspace package __tests__/', () => {
    expect(isTrackedTsFile('packages/core/src/__tests__/foo.test.ts')).toBe(
      false,
    )
  })

  // config/vitest.config.ts's coverage.include only covers packages/*/src/**/*.ts —
  // a package-root file outside that must not be tracked here either, or
  // diff coverage and Vitest coverage disagree on what counts.
  it('rejects a .ts file at a package root (outside <package>/src/)', () => {
    expect(isTrackedTsFile('packages/core/config.ts')).toBe(false)
  })

  it('rejects files outside src/ and packages/', () => {
    expect(isTrackedTsFile('editor/js/state.js')).toBe(false)
    expect(isTrackedTsFile('README.md')).toBe(false)
    expect(isTrackedTsFile('check-diff-coverage.ts')).toBe(false)
  })

  it('rejects non-.ts files under src/ and packages/', () => {
    expect(isTrackedTsFile('src/foo.js')).toBe(false)
    expect(isTrackedTsFile('src/foo.tsx')).toBe(false)
    expect(isTrackedTsFile('packages/core/package.json')).toBe(false)
  })
})

describe('isTrackedTsFile: scripts/', () => {
  it('accepts importable .ts under scripts/ and scripts/lib/', () => {
    expect(isTrackedTsFile('scripts/check-docs.ts')).toBe(true)
    expect(isTrackedTsFile('scripts/lib/form-judge-cache.ts')).toBe(true)
  })

  it('rejects non-.ts scripts and tests', () => {
    expect(isTrackedTsFile('scripts/verify.sh')).toBe(false)
    expect(isTrackedTsFile('scripts/css-module-hooks.mjs')).toBe(false)
    expect(isTrackedTsFile('scripts/__tests__/x.ts')).toBe(false)
  })

  it('rejects a file on the exempt list', () => {
    expect(isTrackedTsFile('scripts/bench.ts')).toBe(false)
  })
})

const LEGACY_EXEMPT = new Set([
  'scripts/bench-ascii-renderer.ts',
  'scripts/bench-compare.ts',
  'scripts/bench-core.ts',
  'scripts/bench-label-placement.ts',
  'scripts/bench-mermaid-parser.ts',
  'scripts/bench-package-compare.ts',
  'scripts/bench-scaling.ts',
  'scripts/bench-svg-renderer.ts',
  'scripts/bench.ts',
  'scripts/build-mono-font-subset.ts',
  'scripts/capture-fork-fixes-terminal.ts',
  'scripts/check-visual-baselines.ts',
  'scripts/form-diff.ts',
  'scripts/form-facts.ts',
  'scripts/form-judge-finalize-cache.ts',
  'scripts/form-judge-prepare.ts',
  'scripts/generate-bundle-badge.ts',
  'scripts/generate-hero.ts',
  'scripts/generate-logo-lockup.ts',
  'scripts/generate-primitives-classes.ts',
  'scripts/label-position-oracle.ts',
  'scripts/layout-oracle.ts',
  'scripts/lib/real-mermaid.ts',
  'scripts/print-tag-coverage.ts',
  'scripts/visual-diff.ts',
])

function capViolations(
  es: { file: string; maxLines: number; legacy?: boolean }[],
) {
  return es
    .filter((e) => !LEGACY_EXEMPT.has(e.file) && (e.legacy || e.maxLines > 150))
    .map((e) => e.file)
}

describe('scripts/coverage-exempt.json', () => {
  const entries = loadCoverageExempt()

  it('only lists existing files', () => {
    const stale = entries.filter((e) => !existsSync(e.file)).map((e) => e.file)
    expect(stale).toEqual([])
  })

  it('requires a real reason on every entry', () => {
    for (const e of entries) {
      expect(e.reason.trim().length, e.file).toBeGreaterThan(15)
    }
  })

  it('lists only scripts/**/*.ts, with no duplicates', () => {
    const files = entries.map((e) => e.file)
    expect(new Set(files).size).toBe(files.length)
    for (const f of files) expect(f, f).toMatch(/^scripts\/(.+\/)?[^/]+\.ts$/)
  })

  it('keeps each exempt file within its recorded maxLines', () => {
    for (const e of entries.filter((x) => existsSync(x.file))) {
      const lines = readFileSync(e.file, 'utf8').split('\n').length
      expect(
        lines,
        `${e.file} grew; move logic into scripts/lib/`,
      ).toBeLessThanOrEqual(e.maxLines)
    }
  })

  // Day-one exemptions, fixed. Only these paths may be `legacy` (and so exceed
  // the cap); their ceilings stay editable in the JSON because a bump is
  // already a reviewed diff. Anything else is capped at 150 whatever its flag.
  it('caps every entry not on the legacy allow-list at 150 lines', () => {
    expect(capViolations(entries)).toEqual([])
  })

  it('rejects legacy:true / maxLines 500 on a path outside the allow-list', () => {
    const sneaky = [
      ...entries,
      { file: 'scripts/new-cli.ts', reason: 'x', maxLines: 500, legacy: true },
    ]
    expect(capViolations(sneaky).length).toBeGreaterThan(0)
  })
})

describe('parseChangedLinesFromDiff', () => {
  it('tracks added lines in a modified tracked file', () => {
    const diff = [
      'diff --git a/src/foo.ts b/src/foo.ts',
      'index 1111111..2222222 100644',
      '--- a/src/foo.ts',
      '+++ b/src/foo.ts',
      '@@ -10 +10,2 @@',
      '-old line',
      '+new line 1',
      '+new line 2',
    ].join('\n')

    const changed = parseChangedLinesFromDiff(diff)
    expect(changed.get('src/foo.ts')).toEqual(new Set([10, 11]))
  })

  it('tracks every line of a wholly new tracked file', () => {
    const diff = [
      'diff --git a/src/new-file.ts b/src/new-file.ts',
      'new file mode 100644',
      'index 0000000..3333333',
      '--- /dev/null',
      '+++ b/src/new-file.ts',
      '@@ -0,0 +1,3 @@',
      '+line 1',
      '+line 2',
      '+line 3',
    ].join('\n')

    const changed = parseChangedLinesFromDiff(diff)
    expect(changed.get('src/new-file.ts')).toEqual(new Set([1, 2, 3]))
  })

  it('handles multiple hunks in the same file independently', () => {
    const diff = [
      'diff --git a/src/foo.ts b/src/foo.ts',
      '--- a/src/foo.ts',
      '+++ b/src/foo.ts',
      '@@ -5 +5 @@',
      '-a',
      '+b',
      '@@ -40 +40,2 @@',
      '-c',
      '+d',
      '+e',
    ].join('\n')

    const changed = parseChangedLinesFromDiff(diff)
    expect(changed.get('src/foo.ts')).toEqual(new Set([5, 40, 41]))
  })

  it('aggregates multiple changed files into separate entries', () => {
    const diff = [
      'diff --git a/src/a.ts b/src/a.ts',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -1 +1 @@',
      '-x',
      '+y',
      'diff --git a/src/b.ts b/src/b.ts',
      '--- a/src/b.ts',
      '+++ b/src/b.ts',
      '@@ -2 +2 @@',
      '-x',
      '+y',
    ].join('\n')

    const changed = parseChangedLinesFromDiff(diff)
    expect(changed.get('src/a.ts')).toEqual(new Set([1]))
    expect(changed.get('src/b.ts')).toEqual(new Set([2]))
  })

  it('ignores files that are not tracked .ts source (tests, non-src)', () => {
    const diff = [
      'diff --git a/src/__tests__/foo.test.ts b/src/__tests__/foo.test.ts',
      '--- a/src/__tests__/foo.test.ts',
      '+++ b/src/__tests__/foo.test.ts',
      '@@ -1 +1 @@',
      '-x',
      '+y',
      'diff --git a/README.md b/README.md',
      '--- a/README.md',
      '+++ b/README.md',
      '@@ -1 +1 @@',
      '-old',
      '+new',
    ].join('\n')

    const changed = parseChangedLinesFromDiff(diff)
    expect(changed.size).toBe(0)
  })

  it('does not track lines for a deleted file', () => {
    const diff = [
      'diff --git a/src/gone.ts b/src/gone.ts',
      'deleted file mode 100644',
      '--- a/src/gone.ts',
      '+++ /dev/null',
      '@@ -1,2 +0,0 @@',
      '-old 1',
      '-old 2',
    ].join('\n')

    const changed = parseChangedLinesFromDiff(diff)
    expect(changed.size).toBe(0)
  })

  it('returns an empty map for an empty diff', () => {
    expect(parseChangedLinesFromDiff('').size).toBe(0)
  })
})

describe('parseLcovContent', () => {
  it('maps each SF-declared file to its DA line-hit counts', () => {
    const lcov = [
      'SF:src/foo.ts',
      'DA:1,1',
      'DA:2,0',
      'DA:3,5',
      'end_of_record',
    ].join('\n')

    const parsed = parseLcovContent(lcov)
    expect(parsed.get('src/foo.ts')).toEqual(
      new Map([
        [1, 1],
        [2, 0],
        [3, 5],
      ]),
    )
  })

  it('keeps separate files independent', () => {
    const lcov = [
      'SF:src/a.ts',
      'DA:1,1',
      'end_of_record',
      'SF:src/b.ts',
      'DA:1,0',
      'end_of_record',
    ].join('\n')

    const parsed = parseLcovContent(lcov)
    expect(parsed.get('src/a.ts')).toEqual(new Map([[1, 1]]))
    expect(parsed.get('src/b.ts')).toEqual(new Map([[1, 0]]))
  })

  it('ignores unrelated lcov record types', () => {
    const lcov = [
      'TN:',
      'SF:src/foo.ts',
      'FNF:2',
      'FNH:1',
      'DA:1,1',
      'BRF:0',
      'BRH:0',
      'end_of_record',
    ].join('\n')

    const parsed = parseLcovContent(lcov)
    expect(parsed.get('src/foo.ts')).toEqual(new Map([[1, 1]]))
  })

  it('returns an empty map for empty content', () => {
    expect(parseLcovContent('').size).toBe(0)
  })
})

describe('computeDiffCoverage', () => {
  it('computes covered/total per file and in aggregate', () => {
    const changedLines = new Map([
      ['src/a.ts', new Set([1, 2, 3])],
      ['src/b.ts', new Set([10])],
    ])
    const lcov = new Map([
      [
        'src/a.ts',
        new Map([
          [1, 1],
          [2, 0],
          [3, 2],
        ]),
      ],
      ['src/b.ts', new Map([[10, 0]])],
    ])

    const result = computeDiffCoverage(changedLines, lcov)

    expect(result.totalCovered).toBe(2) // Lines 1 and 3 of src/a.ts
    expect(result.totalInstrumented).toBe(4)
    expect(result.fileReports).toEqual(
      expect.arrayContaining([
        { file: 'src/a.ts', covered: 2, total: 3 },
        { file: 'src/b.ts', covered: 0, total: 1 },
      ]),
    )
  })

  it('skips a changed file that has no coverage entry at all (type-only file)', () => {
    const changedLines = new Map([['src/types.ts', new Set([1, 2])]])
    const lcov = new Map<string, Map<number, number>>() // No entry for src/types.ts

    const result = computeDiffCoverage(changedLines, lcov)

    expect(result.totalInstrumented).toBe(0)
    expect(result.totalCovered).toBe(0)
    expect(result.fileReports).toEqual([])
  })

  it('skips changed lines that are non-executable (absent from lcov)', () => {
    const changedLines = new Map([['src/a.ts', new Set([1, 2, 3])]])
    // Only line 2 is instrumented — 1 and 3 are blank/comment/brace lines.
    const lcov = new Map([['src/a.ts', new Map([[2, 1]])]])

    const result = computeDiffCoverage(changedLines, lcov)

    expect(result.totalInstrumented).toBe(1)
    expect(result.totalCovered).toBe(1)
    expect(result.fileReports).toEqual([
      { file: 'src/a.ts', covered: 1, total: 1 },
    ])
  })

  it('returns zero totals and no file reports for no changed lines', () => {
    const result = computeDiffCoverage(new Map(), new Map())
    expect(result).toEqual({
      totalCovered: 0,
      totalInstrumented: 0,
      fileReports: [],
    })
  })
})

describe('resolveBaseRef', () => {
  beforeEach(() => {
    vi.resetModules()
    delete process.env.GITHUB_BASE_REF
  })

  afterEach(() => {
    delete process.env.GITHUB_BASE_REF
    vi.doUnmock('node:child_process')
  })

  it('prefers origin/<GITHUB_BASE_REF> when it resolves', async () => {
    process.env.GITHUB_BASE_REF = 'main'
    vi.doMock('node:child_process', () => ({
      execFileSync: vi.fn(() => ''), // Every rev-parse succeeds
    }))
    const { resolveBaseRef } = await import('../scripts/check-diff-coverage.ts')
    expect(resolveBaseRef()).toBe('origin/main')
  })

  it('falls back to origin/main when GITHUB_BASE_REF does not resolve', async () => {
    process.env.GITHUB_BASE_REF = 'feature-branch'
    vi.doMock('node:child_process', () => ({
      execFileSync: vi.fn((_cmd: string, args: string[]) => {
        if (args.includes('origin/feature-branch')) {
          throw new Error('unknown revision')
        }
        return ''
      }),
    }))
    const { resolveBaseRef } = await import('../scripts/check-diff-coverage.ts')
    expect(resolveBaseRef()).toBe('origin/main')
  })

  it('falls back to local main when origin/main does not resolve', async () => {
    vi.doMock('node:child_process', () => ({
      execFileSync: vi.fn((_cmd: string, args: string[]) => {
        if (args.includes('origin/main')) throw new Error('unknown revision')
        return ''
      }),
    }))
    const { resolveBaseRef } = await import('../scripts/check-diff-coverage.ts')
    expect(resolveBaseRef()).toBe('main')
  })

  it('returns null when no candidate ref resolves', async () => {
    vi.doMock('node:child_process', () => ({
      execFileSync: vi.fn(() => {
        throw new Error('unknown revision')
      }),
    }))
    const { resolveBaseRef } = await import('../scripts/check-diff-coverage.ts')
    expect(resolveBaseRef()).toBeNull()
  })
})

describe('DIFF_PATHS', () => {
  it('diffs the TypeScript under scripts/ and none of its data files', () => {
    const files = execFileSync('git', ['ls-files', '--', ...DIFF_PATHS], {
      encoding: 'utf8',
    }).split('\n')
    expect(files).toContain('scripts/check-diff-coverage.ts')
    expect(files.filter((f) => f.endsWith('.json'))).toEqual([])
  })
})
