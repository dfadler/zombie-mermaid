/**
 * Scores how closely the ASCII grid's node placement and edge faces follow the
 * ELK layout, over the gallery flowchart/state/ER samples plus the fork-fixes
 * entries (#2645). The numbers gate each ASCII placement PR (Q3).
 *
 * `bend sides (real)` and the lines after it are scored against mermaid@12.3.0
 * itself (needs Chromium, #3234): straight or bent, faces, port order, path
 * crossings, stacked runs and edge labels.
 * Usage: tsx scripts/ascii-topology.ts [--verbose] [--misses (list face misses)] [--bend-misses (list bend-side misses, hint and real)] [--no-hints] [--dir TD|LR|RL|BT]
 */
import { allForkFixes } from '../demo/fork-fixes-data.ts'
import { samples } from '../samples/samples-data.ts'
import {
  addCounts,
  describeSample,
  emptyCounts,
  inScope,
  isExact,
  isGraph,
  measureSample,
  pct,
  realLines,
  redirectDirection,
  scoreSubgraphLoops,
} from './lib/ascii-topology.ts'

const list = [
  ...samples
    .filter((s) => isGraph(s.source))
    .map((s) => ({ title: s.title, source: redirectDirection(s.source) })),
  ...allForkFixes
    .filter((f) => inScope(f.id) && isGraph(f.source))
    .map((f) => ({
      title: `ENTRY ${f.id}`,
      source: redirectDirection(f.source),
    })),
]
const verbose = process.argv.includes('--verbose')
let [total, exact] = [emptyCounts(), 0]
for (const e of list) {
  const c = measureSample(e.source, e.title)
  total = addCounts(total, c)
  if (isExact(c)) exact++
  if (verbose || !isExact(c)) console.log(describeSample(e.title, c, verbose))
}
const realLine = (await realLines(list)).join('\n')
const loops = scoreSubgraphLoops(verbose)
loops.lines.forEach((l) => console.log(l))
console.log(
  `samples ${list.length}, exact ${exact}\n` +
    `layer pairs ${pct(total.layerOk, total.layerPairs)}\n` +
    `in-layer order pairs ${pct(total.orderOk, total.orderPairs)}\n` +
    `alignment pairs within ${0.5} node widths ${pct(total.alignOk, total.layerPairs)}, mean deviation ${(total.alignDev / total.layerPairs).toFixed(2)}\n` +
    `edge-end faces ${pct(total.faceOk, total.faceEnds)}\n` +
    `self-loop hooks ${pct(total.loopHooks, total.loops)}\n` +
    `end cells ${pct(total.endCells, total.endCellsWant)}\n` +
    `arrowheads ${pct(total.arrows, total.arrowsWant)}\n` +
    `bend sides (vs our own ELK hint, not mermaid) ${pct(total.bendOk, total.bends)}\n` +
    `${realLine}\n` +
    `subgraph self-loop cases exact ${pct(loops.exact, loops.cases)}, hooks ${pct(loops.counts.loopHooks, loops.counts.loops)}, faces ${pct(loops.counts.faceOk, loops.counts.faceEnds)}`,
)
