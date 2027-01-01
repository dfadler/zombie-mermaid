/**
 * Corpus check for ASCII flowcharts against mermaid@12.3.0 (see `lib/ascii-corpus.ts`).
 *
 * Usage: tsx scripts/ascii-corpus.ts [--update] [--refresh-mermaid] [--jobs n] [--seeds 1-60] [--runs 30] [--subgraphs 700] [--dir <folder>]
 *
 *   (no flag)          score every render and compare with <folder>/baseline.json; exit 1 when a render is farther
 *   --update           write the scores as the new baseline
 *   --refresh-mermaid  re-read mermaid's layouts with headless Chromium into <folder>/mermaid-layouts.json
 *                      (needed once, when the mermaid pin moves, and when the corpus changes)
 *
 * <folder> defaults to scripts/corpus. Without --refresh-mermaid no browser is started.
 */
import { runCorpus } from './lib/ascii-corpus.ts'

process.exit(await runCorpus(process.argv.slice(2)))
