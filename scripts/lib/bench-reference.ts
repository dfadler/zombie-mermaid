/**
 * The benchmark gate's fixed reference workload (#3348). bench.ts times one
 * chunk before every sample, so `sample time / reference time` cancels out how
 * fast the CI runner is, including a runner that slows down mid-run.
 *
 * It must never call renderer code: a real regression would slow both sides
 * and cancel itself out. Changing the work here changes what a millisecond of
 * reference time means, so refresh scripts/bench-baseline.json in the same PR.
 *
 * Three parts because one is not enough: runners differ in more than clock
 * speed, and on some CPUs a small hot loop stays fast while the renders slow
 * down by 40% (measurements in the PR for #3348).
 */

const WORDS = Array.from(
  { length: 160 },
  (_, i) => `n${(i * 7919) % 1009}-${i % 13}`,
)

/** Hot code: strings, maps, small objects, a sort and a regex. */
function hotStrings(): number {
  let checksum = 0
  for (let round = 0; round < 6; round++) {
    const nodes = new Map<string, { id: string; w: number; tags: string[] }>()
    for (const w of WORDS) {
      nodes.set(`${w}:${round}`, {
        id: w,
        w: w.length * round,
        tags: w.split('-'),
      })
    }
    const sorted = [...nodes.values()].sort(
      (a, b) => a.w - b.w || (a.id < b.id ? -1 : 1),
    )
    checksum += sorted
      .map((n) => n.tags.join('/'))
      .join(' ')
      .replace(/\d+/g, (d) => String(Number(d) + 1)).length
  }
  return checksum
}

/** Cold code: 40 functions V8 has not seen, as most renderer code runs only a few times. */
function coldCode(salt: number): number {
  const ids = Array.from({ length: 40 }, (_, i) => i)
  const functions = ids.map(
    (i) =>
      `function f${i}(a){const o={k:a+${i + salt},s:'x'+a};const l=[];for(let j=0;j<12;j++)l.push(o.k*j);return l.filter(v=>v%2).length+o.s.length}`,
  )
  const calls = ids.map((i) => `f${i}(${i})`).join('+')
  // Fixed source: compiling code V8 has not seen is the work being timed.
  return (
    new Function(`${functions.join('\n')}\nreturn ${calls}`) as () => number
  )()
}

const HEAP_SLOTS = 60_000

/** Heap churn: replaces objects at scattered slots, so caches and the GC are in the number. */
function churnHeap(heap: object[], chunk: number): number {
  let checksum = 0
  for (let i = 0; i < 3000; i++) {
    const slot = ((chunk * 3000 + i) * 7919) % HEAP_SLOTS
    const neighbour = heap[(slot * 31) % HEAP_SLOTS]
    const node = { id: i, name: `k${slot}`, points: [i, slot, i + slot] }
    heap[slot] = { ...node }
    checksum += node.points.length + (neighbour ? 1 : 0)
  }
  return checksum
}

/** A fresh reference workload. Each call of the result runs one chunk and returns its checksum. */
export function createReferenceWorkload(): () => number {
  const heap: object[] = []
  let chunk = 0
  return () => {
    chunk++
    return hotStrings() + coldCode(chunk) + churnHeap(heap, chunk)
  }
}

/** Warms the workload up untimed, so V8 has optimized its hot part, then times one chunk per call. */
export function startReferenceTimer(): {
  timeChunk: () => void
  totalMs: () => number
} {
  const runChunk = createReferenceWorkload()
  for (let i = 0; i < 150; i++) runChunk()
  let total = 0
  return {
    timeChunk: () => {
      const t0 = performance.now()
      runChunk()
      total += performance.now() - t0
    },
    totalMs: () => total,
  }
}
