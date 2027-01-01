import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import {
  compareBench,
  describeCategories,
  describeCompared,
  describeReference,
  fmtPct,
  gateFailures,
  toSampleTimings,
} from '../scripts/lib/bench-compare.ts'
import {
  createReferenceWorkload,
  startReferenceTimer,
} from '../scripts/lib/bench-reference.ts'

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
      referenceScale: null,
      slowSamples: [],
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
      referenceScale: null,
      slowSamples: [],
    })
  })
})

describe('compareBench with a reference workload', () => {
  const withRef = (referenceMs: number, samples: Record<string, number>) => ({
    ...summary(samples),
    referenceMs,
  })
  // 100 samples of 10ms, so one sample is 1% of the total.
  const even = (ms: number, override: Record<string, number> = {}) => ({
    ...Object.fromEntries(
      Array.from({ length: 100 }, (_, i) => [`s${i}`, ms] as const),
    ),
    ...override,
  })
  const base = withRef(200, even(10))

  it('cancels out a slower runner', () => {
    const result = compareBench(base, withRef(400, even(20)))
    expect(result).toMatchObject({
      referenceScale: 0.5,
      baselineMs: 1000,
      currentMs: 1000,
      deltaPct: 0,
      slowSamples: [],
    })
    expect(gateFailures(result, 30)).toEqual([])
  })

  it('sees a regression that a faster runner would hide', () => {
    const result = compareBench(base, withRef(100, even(8)))
    expect(result.deltaPct).toBeCloseTo(60)
    expect(gateFailures(result, 30)).toEqual([
      'render total regressed +60.0%, exceeding the +30% threshold.',
    ])
  })

  it('fails one sample that blew up under the total limit', () => {
    const result = compareBench(base, withRef(400, even(20, { s7: 200 })))
    expect(result.deltaPct).toBeCloseTo(9)
    expect(gateFailures(result, 30)).toEqual([
      '"s7" went from 10.0ms to 100.0ms, over the 5x limit for one sample.',
    ])
  })

  it.each([
    ['is exactly 5x slower', { s7: 100 }, even(10, { s7: 20 })],
    ['adds under 5% of the total', { s7: 9 }, even(10, { s7: 1 })],
  ])('passes a sample that %s', (_, now, before) => {
    const result = compareBench(
      withRef(200, before),
      withRef(200, even(10, now)),
    )
    expect(result.slowSamples).toEqual([])
  })

  it.each([
    ['the baseline', summary(even(10)), withRef(400, even(20, { s7: 200 }))],
    ['the current run', base, summary(even(20, { s7: 200 }))],
  ])('compares raw times when %s has no reference', (_, before, after) => {
    const result = compareBench(before, after)
    expect(result).toMatchObject({ referenceScale: null, slowSamples: [] })
    expect(result.deltaPct).toBeCloseTo(118)
    expect(describeReference(result)).toContain('comparing raw times')
  })

  it('compares raw totals when no sample is shared', () => {
    const result = compareBench(base, withRef(400, { renamed: 1500 }))
    expect(result).toMatchObject({ referenceScale: null, deltaPct: 50 })
  })

  it('prints the scale it applied', () => {
    expect(describeReference(compareBench(base, withRef(400, even(1))))).toBe(
      "Reference: current times scaled by 0.50 to the baseline runner's speed",
    )
  })
})

describe('the reference workload', () => {
  it('does the same work every time', () => {
    const run = () => {
      const chunk = createReferenceWorkload()
      return Array.from({ length: 60 }, chunk).reduce((a, n) => a + n)
    }
    expect(run()).toBe(run())
    // A different number means the work changed: refresh bench-baseline.json.
    expect(run()).toBe(1118505)
  })

  it('adds up only the timed chunks', () => {
    const timer = startReferenceTimer()
    expect(timer.totalMs()).toBe(0)
    timer.timeChunk()
    const first = timer.totalMs()
    expect(first).toBeGreaterThan(0)
    timer.timeChunk()
    expect(timer.totalMs()).toBeGreaterThan(first)
  })

  it('imports nothing, so a renderer regression cannot slow it', () => {
    const source = readFileSync('scripts/lib/bench-reference.ts', 'utf8')
    expect(source).not.toMatch(/\bimport\b|\brequire\b/)
  })
})

describe('the printed lines', () => {
  it('signs the delta', () => {
    expect([fmtPct(0), fmtPct(-1.25)]).toEqual(['+0.0%', '-1.3%'])
  })

  it('lists every category in either summary', () => {
    const lines = describeCategories(
      {
        categories: {
          ER: { svgMs: 6, asciiMs: 4 },
          Gone: { svgMs: 1, asciiMs: 0 },
        },
      },
      {
        categories: {
          ER: { svgMs: 9, asciiMs: 6 },
          New: { svgMs: 2, asciiMs: 1 },
        },
      },
    )
    expect(lines.map((l) => l.trim().replace(/ +/g, ' '))).toEqual([
      'ER baseline: 10.0ms current: 15.0ms +50.0%',
      'Gone baseline: 1.0ms current: 0.0ms -100.0%',
      'New baseline: 0.0ms current: 3.0ms +0.0%',
    ])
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

  it('uses the tighter limit only when both summaries carry a reference', () => {
    const slower = summary({ a: 15 })
    const raw = gate(summary({ a: 10 }), { ...slower, referenceMs: 5 })
    expect(raw.stdout).toContain('comparing raw times')
    expect(raw.stdout).toContain('+50.0% (threshold: +75%)')
    expect(raw.status).toBe(0)
    const ratio = gate(
      { ...summary({ a: 10 }), referenceMs: 5 },
      { ...slower, referenceMs: 5 },
    )
    expect(ratio.stdout).toContain('+50.0% (threshold: +30%)')
    expect(ratio.stderr).toContain('FAIL: render total regressed +50.0%')
    expect(ratio.status).toBe(1)
  })
})
