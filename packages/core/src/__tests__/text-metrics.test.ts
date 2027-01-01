/**
 * Tests for text-metrics module — variable-width character measurement.
 */
import { describe, it, expect, afterEach } from 'vitest'
import {
  setTrebuchetMetrics,
  isTrebuchetFont,
  getCharWidth,
  measureTextWidth,
  isWideChar,
  hasMeasuredAdvance,
} from '@zombie-mermaid/core'

// ============================================================================
// Character width classification
// ============================================================================

describe('getCharWidth', () => {
  describe('narrow characters', () => {
    it('measures thin letters as narrow (i, l, t, f, j, I)', () => {
      for (const ch of ['i', 'l', 't', 'f', 'j', 'I']) {
        expect(getCharWidth(ch), ch).toBeLessThan(0.7)
      }
    })

    it('measures thin punctuation as narrow', () => {
      for (const ch of ['!', '|', '.', ',', ':', ';', "'", '1']) {
        expect(getCharWidth(ch), ch).toBeLessThan(0.8)
      }
    })

    it('measures r as semi-narrow', () => {
      expect(getCharWidth('r')).toBeGreaterThan(getCharWidth('i'))
      expect(getCharWidth('r')).toBeLessThan(getCharWidth('a'))
    })
  })

  describe('normal characters', () => {
    it('measures average lowercase letters near 1.0', () => {
      for (const ch of ['a', 'e', 'o', 'n', 's']) {
        expect(getCharWidth(ch), ch).toBeGreaterThan(0.9)
        expect(getCharWidth(ch), ch).toBeLessThan(1.15)
      }
    })

    it('measures digits near 1.0-1.2 (tabular width)', () => {
      for (const ch of ['0', '2', '9']) {
        expect(getCharWidth(ch), ch).toBeGreaterThan(1.0)
        expect(getCharWidth(ch), ch).toBeLessThan(1.2)
      }
    })
  })

  describe('wide characters', () => {
    it('measures uppercase letters wider than lowercase (except I)', () => {
      for (const ch of ['A', 'B', 'N', 'Z']) {
        expect(getCharWidth(ch), ch).toBeGreaterThan(1.1)
        expect(getCharWidth(ch), ch).toBeLessThan(1.45)
      }
    })

    it('measures wide lowercase (w, m) above 1.4', () => {
      expect(getCharWidth('w')).toBeGreaterThan(1.4)
      expect(getCharWidth('m')).toBeGreaterThan(1.4)
    })

    it('measures very wide characters (W, M) above 1.6', () => {
      expect(getCharWidth('W')).toBeGreaterThan(1.6)
      expect(getCharWidth('M')).toBeGreaterThan(1.6)
    })
  })

  describe('space', () => {
    it('measures space at its real Inter advance (~0.52)', () => {
      // The old bucket value of 0.3 underestimated every word gap by ~1.3px
      expect(getCharWidth(' ')).toBeCloseTo(0.521, 3)
    })
  })

  describe('previously-omitted punctuation (measured Inter advances)', () => {
    // Real Inter advances (canvas measureText, headless Chrome, weight 400,
    // same method as the rest of INTER_ADVANCES), measured at 100px and
    // normalized by the weight-400 baseRatio (0.54): ratio = px / (100 * 0.54).
    // Before this table entry existed, these characters fell through to the
    // old coarse bucket (`) or the 1.0 default (all others), which could
    // undersize labels with repeated occurrences of these characters.
    it.each([
      ['#', 1.173],
      ['$', 1.188],
      ['&', 1.193],
      ['*', 0.928],
      ['<', 1.225],
      ['=', 1.225],
      ['>', 1.225],
      ['?', 0.947],
      ['^', 0.873],
      ['`', 0.598],
      ['~', 1.225],
    ])('measures %s at its real Inter advance', (ch, expected) => {
      expect(getCharWidth(ch)).toBeCloseTo(expected, 3)
    })
  })

  describe('table completeness', () => {
    it('has an exact measured Inter advance for every printable ASCII character (U+0020–U+007E)', () => {
      const missing: string[] = []
      for (let code = 0x20; code <= 0x7e; code++) {
        const ch = String.fromCharCode(code)
        if (!hasMeasuredAdvance(ch))
          missing.push(`U+${code.toString(16).padStart(4, '0')} (${ch})`)
      }
      expect(missing).toEqual([])
    })
  })

  describe('inherited Object.prototype keys', () => {
    // INTER_ADVANCES is a plain object literal, so bracket access with
    // `!== undefined` also matches inherited Object.prototype properties
    // like 'toString' and 'constructor' — they are not real table entries,
    // but a naive `obj[key] !== undefined` check can't tell the difference.
    it.each(['toString', 'constructor', 'hasOwnProperty', '__proto__'])(
      'hasMeasuredAdvance(%s) is false — not an own property of the table',
      (key) => {
        expect(hasMeasuredAdvance(key)).toBe(false)
      },
    )

    it('getCharWidth never returns an inherited property instead of a measured width', () => {
      // Without an own-property check, `INTER_ADVANCES['toString'] !== undefined`
      // is true (it resolves Object.prototype.toString), so getCharWidth('toString')
      // would return that function instead of a number. With the own-property
      // check in place, the direct-table lookup correctly misses, and the
      // multi-character string instead falls through to the (unrelated,
      // NFD-based) accented-Latin branch, which matches on its first
      // normalized character ('t') — still a real measured number, never a
      // function.
      const result = getCharWidth('toString')
      expect(typeof result).toBe('number')
      expect(result).toBe(getCharWidth('t'))
    })
  })

  describe('combining marks (zero-width)', () => {
    it('returns 0 for combining diacritical marks', () => {
      // U+0301 = combining acute accent
      expect(getCharWidth('\u0301')).toBe(0)
      // U+0308 = combining diaeresis
      expect(getCharWidth('\u0308')).toBe(0)
      // U+0327 = combining cedilla
      expect(getCharWidth('\u0327')).toBe(0)
    })
  })

  describe('accented characters (precomposed)', () => {
    it('returns the base letter width for precomposed accented letters', () => {
      // Accents don't change the advance — é measures the same as e
      expect(getCharWidth('é')).toBe(getCharWidth('e')) // U+00E9
      expect(getCharWidth('ñ')).toBe(getCharWidth('n')) // U+00F1
      expect(getCharWidth('ü')).toBe(getCharWidth('u')) // U+00FC
      expect(getCharWidth('ç')).toBe(getCharWidth('c')) // U+00E7
      expect(getCharWidth('ö')).toBe(getCharWidth('o')) // U+00F6
    })

    it('falls through to the default character-class logic when the NFD base is not itself a measured ASCII letter', () => {
      // U+0439 (й, Cyrillic "short i") NFD-decomposes to U+0438 (и) + a
      // combining breve. The base "и" differs from the char, but it is a
      // Cyrillic letter, not one of the printable-ASCII keys in
      // INTER_ADVANCES — so the lookup misses and getCharWidth must fall
      // through to the coarse character-class buckets below instead of
      // returning `undefined`-derived garbage.
      const char = 'й'
      const base = char.normalize('NFD')[0]
      if (base === undefined)
        throw new Error(
          'unreachable: normalize() of a non-empty string always has index 0',
        )
      expect(base).not.toBe(char) // Sanity: this char does decompose
      expect(hasMeasuredAdvance(base)).toBe(false) // Sanity: base has no exact advance

      // None of the ASCII character-class buckets match a Cyrillic letter,
      // and its code point (0x0439) is outside both the A-Z and 0-9 ranges,
      // so it lands on the final default width.
      expect(getCharWidth(char)).toBe(1.0)
    })
  })

  describe('CJK characters (fullwidth)', () => {
    it('returns 2.0 for CJK ideographs', () => {
      expect(getCharWidth('中')).toBe(2.0) // U+4E2D
      expect(getCharWidth('国')).toBe(2.0) // U+56FD
      expect(getCharWidth('字')).toBe(2.0) // U+5B57
    })

    it('returns 2.0 for Japanese hiragana/katakana', () => {
      expect(getCharWidth('あ')).toBe(2.0) // Hiragana
      expect(getCharWidth('ア')).toBe(2.0) // Katakana
    })

    it('returns 2.0 for Korean hangul', () => {
      expect(getCharWidth('한')).toBe(2.0) // U+D55C
      expect(getCharWidth('글')).toBe(2.0) // U+AE00
    })
  })

  describe('emoji (fullwidth)', () => {
    it('returns 2.0 for common emoji', () => {
      expect(getCharWidth('😀')).toBe(2.0)
      expect(getCharWidth('🚀')).toBe(2.0)
      expect(getCharWidth('❤')).toBe(2.0)
    })
  })

  describe('edge cases', () => {
    it('returns 0 for empty string', () => {
      expect(getCharWidth('')).toBe(0)
    })
  })
})

// ============================================================================
// Text width measurement
// ============================================================================

describe('measureTextWidth', () => {
  const fontSize = 13
  const fontWeight = 500
  const baseRatio = 0.57 // Weight 500 (was 0.55, increased for edge truncation safety)
  const minPadding = fontSize * 0.15 // Minimum padding added to prevent truncation (increased for label separation)

  it('returns minPadding for empty text', () => {
    // Empty text still gets minimum padding to prevent edge truncation
    expect(measureTextWidth('', fontSize, fontWeight)).toBeCloseTo(
      minPadding,
      1,
    )
  })

  // Sum of per-char ratios — verifies the formula without pinning calibration
  const ratioSum = (text: string) =>
    [...text].reduce((s, ch) => s + getCharWidth(ch), 0)

  it('handles lowercase text with narrow letters', () => {
    const width = measureTextWidth('hello', fontSize, fontWeight)
    expect(width).toBeCloseTo(
      ratioSum('hello') * fontSize * baseRatio + minPadding,
      1,
    )
  })

  it('narrow text is narrower than uniform estimate', () => {
    // "illiterate" has many narrow chars (i, l, t)
    const narrow = measureTextWidth('illicit', fontSize, fontWeight)
    const uniform = 'illicit'.length * fontSize * baseRatio
    expect(narrow).toBeLessThan(uniform)
  })

  it('wide text is wider than uniform estimate', () => {
    // "MAMMOTH" has wide chars (M, A, O)
    const wide = measureTextWidth('MAMMOTH', fontSize, fontWeight)
    const uniform = 'MAMMOTH'.length * fontSize * baseRatio
    expect(wide).toBeGreaterThan(uniform)
  })

  it('handles mixed Latin text', () => {
    const width = measureTextWidth('Will', fontSize, fontWeight)
    expect(width).toBeCloseTo(
      ratioSum('Will') * fontSize * baseRatio + minPadding,
      1,
    )
  })

  it('handles spaces correctly', () => {
    const width = measureTextWidth('a b', fontSize, fontWeight)
    expect(width).toBeCloseTo(
      ratioSum('a b') * fontSize * baseRatio + minPadding,
      1,
    )
  })

  it('handles decomposed accents (base + combining mark)', () => {
    // "café" with decomposed é = c + a + f + e + combining accent
    // Should be same width as "cafe" since combining mark is zero-width
    const decomposed = 'cafe\u0301' // E + combining acute
    const precomposed = 'café'
    const widthDecomposed = measureTextWidth(decomposed, fontSize, fontWeight)
    const widthPrecomposed = measureTextWidth(precomposed, fontSize, fontWeight)
    expect(widthDecomposed).toBeCloseTo(widthPrecomposed, 1)
  })

  it('handles CJK text', () => {
    // "中国" = 2 chars × 2.0 width = 4.0
    const width = measureTextWidth('中国', fontSize, fontWeight)
    expect(width).toBeCloseTo(4.0 * fontSize * baseRatio + minPadding, 1)
  })

  it('handles mixed Latin and CJK', () => {
    const width = measureTextWidth('Hello中国', fontSize, fontWeight)
    expect(width).toBeCloseTo(
      ratioSum('Hello中国') * fontSize * baseRatio + minPadding,
      1,
    )
  })

  it('heavier weights produce wider estimates', () => {
    const regular = measureTextWidth('Test', fontSize, 400)
    const medium = measureTextWidth('Test', fontSize, 500)
    const bold = measureTextWidth('Test', fontSize, 600)

    expect(medium).toBeGreaterThan(regular)
    expect(bold).toBeGreaterThan(medium)
  })

  it('scales with font size', () => {
    const small = measureTextWidth('Test', 11, fontWeight)
    const large = measureTextWidth('Test', 16, fontWeight)

    expect(large).toBeGreaterThan(small)
    expect(large / small).toBeCloseTo(16 / 11, 1)
  })
})

// ============================================================================
// Calibration against real Inter metrics
// ============================================================================
//
// Fixtures measured with canvas measureText in headless Chrome 138 with the
// real Inter font loaded (400 weight, 11px — the edge-label spec). If the
// estimator underestimates these, edge-label text overflows its 8px-padded
// background rect; if it grossly overestimates, layout gets bloated.

describe('calibration against real Inter widths (11px, weight 400)', () => {
  const REAL_INTER_WIDTHS: Record<string, number> = {
    yes: 18.19,
    no: 13.09,
    'on failure': 48.47,
    'validates credentials': 106.56,
    'sends confirmation email': 130.6,
    'asynchronous message processing': 184.1,
    'returns HTTP 401 Unauthorized response': 215.65,
    'WRITES TO DATABASE': 119.44,
    'user_id + session_token validation': 177.51,
    'retry with exponential backoff (max 5)': 197.49,
  }

  it('never underestimates real width by more than 3%', () => {
    for (const [text, real] of Object.entries(REAL_INTER_WIDTHS)) {
      const est = measureTextWidth(text, 11, 400)
      expect(
        est,
        `"${text}" est ${est.toFixed(1)} vs real ${real}`,
      ).toBeGreaterThanOrEqual(real * 0.97)
    }
  })

  it('never overestimates real width by more than 12% + 3px', () => {
    for (const [text, real] of Object.entries(REAL_INTER_WIDTHS)) {
      const est = measureTextWidth(text, 11, 400)
      expect(
        est,
        `"${text}" est ${est.toFixed(1)} vs real ${real}`,
      ).toBeLessThanOrEqual(real * 1.12 + 3)
    }
  })

  it('preserves at least 6px of the nominal 8px edge-label padding per side', () => {
    // Edge-label background rect = estimated width + 8px padding each side.
    // The visible gap between glyphs and rect wall must stay close to 8px.
    const EDGE_LABEL_PADDING = 8
    for (const [text, real] of Object.entries(REAL_INTER_WIDTHS)) {
      const est = measureTextWidth(text, 11, 400)
      const gapPerSide = (est + EDGE_LABEL_PADDING * 2 - real) / 2
      expect(
        gapPerSide,
        `"${text}" gap ${gapPerSide.toFixed(1)}px`,
      ).toBeGreaterThanOrEqual(6)
    }
  })
})

// ============================================================================
// Real-world examples
// ============================================================================

describe('real-world text examples', () => {
  const fontSize = 13
  const fontWeight = 500

  it('handles typical node labels', () => {
    const labels = ['User', 'Database', 'API Gateway', 'Load Balancer']
    for (const label of labels) {
      const width = measureTextWidth(label, fontSize, fontWeight)
      expect(width).toBeGreaterThan(0)
      // Width should be reasonable (not too small or too large)
      expect(width).toBeGreaterThan(label.length * 3)
      expect(width).toBeLessThan(label.length * 15)
    }
  })

  it('handles Japanese labels', () => {
    const width = measureTextWidth('データベース', fontSize, fontWeight)
    // 6 CJK chars × 2.0 × 13 × 0.57 + minPadding
    const baseRatio = 0.57
    const minPadding = fontSize * 0.15
    expect(width).toBeCloseTo(6 * 2.0 * fontSize * baseRatio + minPadding, 1)
  })

  it('handles Hungarian text with accents', () => {
    const width = measureTextWidth('Üdvözöljük', fontSize, fontWeight)
    expect(width).toBeGreaterThan(0)
    // Should be similar to unaccented version (within 5% difference)
    const unaccented = measureTextWidth('Udvozoljuk', fontSize, fontWeight)
    const percentDiff = Math.abs(width - unaccented) / unaccented
    expect(percentDiff).toBeLessThan(0.05)
  })
})

// ============================================================================
// isWideChar — shared wide-character detection (used by the ASCII grid's
// display-width helpers in src/ascii/display-width.ts)
// ============================================================================

describe('isWideChar', () => {
  it('returns true for CJK ideographs, kana, and hangul', () => {
    expect(isWideChar('日')).toBe(true)
    expect(isWideChar('本')).toBe(true)
    expect(isWideChar('語')).toBe(true)
    expect(isWideChar('テ')).toBe(true) // Katakana
    expect(isWideChar('あ')).toBe(true) // Hiragana
    expect(isWideChar('한')).toBe(true) // Hangul syllable
  })

  it('returns true for fullwidth-form characters', () => {
    expect(isWideChar('Ａ')).toBe(true) // Fullwidth Latin A (U+FF21)
    expect(isWideChar('１')).toBe(true) // Fullwidth digit 1 (U+FF11)
  })

  it('returns true for emoji', () => {
    expect(isWideChar('😀')).toBe(true)
    expect(isWideChar('🎉')).toBe(true)
  })

  it('returns false for ASCII letters, digits, and punctuation', () => {
    expect(isWideChar('A')).toBe(false)
    expect(isWideChar('a')).toBe(false)
    expect(isWideChar('1')).toBe(false)
    expect(isWideChar(' ')).toBe(false)
    expect(isWideChar('.')).toBe(false)
  })

  it('returns false for accented Latin characters', () => {
    expect(isWideChar('Ü')).toBe(false)
    expect(isWideChar('é')).toBe(false)
  })

  it('returns false for arrowhead and box-drawing glyphs used by the ASCII renderer', () => {
    // These are Extended_Pictographic (emoji-capable) but have no default
    // Emoji_Presentation and render as a single narrow column in every real
    // terminal. Regression test for the ▶ (U+25B6) misclassification —
    // used as the sequence-diagram arrowhead in src/ascii/sequence.ts.
    expect(isWideChar('▶')).toBe(false) // Solid ->> / -->> arrowhead
    expect(isWideChar('◀')).toBe(false) // Solid self-message loop arrowhead
    expect(isWideChar('▼')).toBe(false)
    expect(isWideChar('▲')).toBe(false)
    expect(isWideChar('◄')).toBe(false)
    expect(isWideChar('►')).toBe(false)
    expect(isWideChar('◁')).toBe(false)
    expect(isWideChar('▷')).toBe(false)
    expect(isWideChar('◢')).toBe(false)
    expect(isWideChar('◣')).toBe(false)
    expect(isWideChar('◤')).toBe(false)
    expect(isWideChar('◥')).toBe(false)
    expect(isWideChar('○')).toBe(false)
    expect(isWideChar('✕')).toBe(false)
    // Diagonal edge-routing arrowheads (draw-arrows.ts's drawArrowHead) as
    // of issue #1062 — JetBrains Mono NL has no glyph for the ◢◣◤◥ set
    // above, so these Arrows-block glyphs are drawn instead.
    expect(isWideChar('↖')).toBe(false)
    expect(isWideChar('↗')).toBe(false)
    expect(isWideChar('↘')).toBe(false)
    expect(isWideChar('↙')).toBe(false)
    // Same Arrows-block misclassification, not drawn by the renderer itself
    // but reachable if typed into node/edge/note label text.
    expect(isWideChar('↔')).toBe(false)
    expect(isWideChar('↕')).toBe(false)
    expect(isWideChar('↩')).toBe(false)
    expect(isWideChar('↪')).toBe(false)
  })
})

describe('Trebuchet metrics (#3217)', () => {
  afterEach(() => setTrebuchetMetrics(false))

  it('measures x x20 at mermaid’s 160.3px, unpadded', () => {
    setTrebuchetMetrics(true)
    expect(measureTextWidth('x'.repeat(20), 16, 400)).toBeCloseTo(160.3125, 4)
  })

  it('keeps the Inter weight ratio for other non-ASCII text', () => {
    setTrebuchetMetrics(true)
    expect(measureTextWidth('→'.repeat(10), 16, 700)).toBeGreaterThan(
      measureTextWidth('→'.repeat(10), 16, 400),
    )
  })

  // Mermaid 12.3.0's label widths in headless Chromium on macOS (#3251).
  it.each([
    ['请求', 32.64],
    ['확인', 27.69],
    ['はい', 32],
    ['いいえ', 48],
    ['ログイン', 64],
    ['、。「」', 65.28],
    ['ＡＢ', 32.64],
    ['ㄱㅏ', 27.69],
    ['ㇰㇱ', 32],
  ])('measures %s as mermaid does, in regular and bold', (text, px) => {
    setTrebuchetMetrics(true)
    expect(measureTextWidth(text, 16, 400)).toBeCloseTo(px, 1)
    expect(measureTextWidth(text, 16, 700)).toBeCloseTo(px, 1)
  })

  it('leaves CJK in an explicit font on the Inter estimate', () => {
    expect(measureTextWidth('확', 16, 400)).toBeCloseTo(
      measureTextWidth('请', 16, 400),
      5,
    )
  })

  it('selects Trebuchet metrics for a stack that starts with it', () => {
    expect(isTrebuchetFont('"trebuchet ms", verdana, arial, sans-serif')).toBe(
      true,
    )
    expect(isTrebuchetFont('Inter')).toBe(false)
  })
})
