import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import {
  compareBench,
  describeCompared,
  fmtPct,
  toSampleTimings,
} from '../scripts/lib/bench-compare.ts'

const summary = (samples: Record<string, number>) => {
  const rows = Object.entries(samples).map(([key, ms]) => ({ key, ms }))
  const total = rows.reduce((a, r) => a + r.ms, 0)
  return { svgTotalMs: total, asciiTotalMs: 0, samples: rows }
}

describe('toSampleTimings', () => {
  it('keys by category and title and counts a failed render as 0', () => {
    expect(
      toSampleTimings([
        { category: 'ER', title: 'a', svgMs: 3, asciiMs: 2 },
        { category: 'ER', title: 'b', svgMs: 3, asciiMs: -1 },
      ]),
    ).toEqual([
      { key: 'ER/a', ms: 5 },
      { key: 'ER/b', ms: 3 },
    ])
  })
})

describe('compareBench', () => {
  it('sums only the samples present in both', () => {
    const result = compareBench(
      summary({ a: 10, b: 30, gone: 500 }),
      summary({ b: 45, a: 15, fresh: 900 }),
    )
    expect(result).toEqual({
      samples: { compared: 2, added: 1, removed: 1 },
      baselineMs: 40,
      currentMs: 60,
      deltaPct: 50,
    })
  })

  it('ignores a new sample', () => {
    const result = compareBench(
      summary({ a: 10 }),
      summary({ a: 10, fresh: 900 }),
    )
    expect(result.deltaPct).toBe(0)
  })

  it('ignores a removed sample', () => {
    const result = compareBench(
      summary({ a: 10, gone: 900 }),
      summary({ a: 10 }),
    )
    expect(result.deltaPct).toBe(0)
  })

  it('sums samples that share a key', () => {
    const twice = {
      svgTotalMs: 0,
      asciiTotalMs: 0,
      samples: [
        { key: 'a', ms: 1 },
        { key: 'a', ms: 2 },
      ],
    }
    expect(compareBench(twice, twice)).toMatchObject({
      samples: { compared: 1, added: 0, removed: 0 },
      baselineMs: 3,
    })
  })

  it.each([
    ['the baseline has no per-sample timings', undefined],
    ['no sample is shared', [{ key: 'renamed', ms: 100 }]],
  ])('falls back to the combined totals when %s', (_, samples) => {
    const result = compareBench(
      { svgTotalMs: 60, asciiTotalMs: 40, samples },
      summary({ a: 150 }),
    )
    expect(result).toEqual({
      samples: null,
      baselineMs: 100,
      currentMs: 150,
      deltaPct: 50,
    })
  })
})

describe('the printed lines', () => {
  it('signs the delta', () => {
    expect([fmtPct(0), fmtPct(-1.25)]).toEqual(['+0.0%', '-1.3%'])
  })

  it('says what was compared', () => {
    const base = summary({ a: 10, gone: 1 })
    expect(describeCompared(compareBench(base, summary({ a: 12 })))).toBe(
      'Compared: 1 shared samples, 10.0ms -> 12.0ms (0 new, 1 removed, not counted)',
    )
    expect(
      describeCompared(compareBench(base, summary({ renamed: 1 }))),
    ).toContain('combined totals')
  })
})

describe('bench-compare CLI', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bench-compare-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  function gate(baseline: object, current: object) {
    const write = (name: string, data: object) => {
      const path = join(dir, name)
      writeFileSync(
        path,
        JSON.stringify({
          generatedAt: 'x',
          sampleCount: 1,
          categories: {},
          ...data,
        }),
      )
      return path
    }
    return spawnSync(
      process.execPath,
      [
        '--import',
        'tsx',
        'scripts/bench-compare.ts',
        write('current.json', current),
        `--baseline=${write('baseline.json', baseline)}`,
      ],
      { encoding: 'utf8' },
    )
  }

  it('fails on a regression in a shared sample, even if the total dropped', () => {
    const run = gate(
      summary({ a: 10, gone: 900 }),
      summary({ a: 20, fresh: 1 }),
    )
    expect(run.status).toBe(1)
    expect(run.stdout).toContain('1 shared samples')
    expect(run.stdout).toContain('1 new, 1 removed')
  })

  it('says so when it falls back to the combined totals', () => {
    const run = gate({ svgTotalMs: 10, asciiTotalMs: 0 }, summary({ a: 11 }))
    expect(run.status).toBe(0)
    expect(run.stdout).toContain('Compared: combined totals')
  })
})
