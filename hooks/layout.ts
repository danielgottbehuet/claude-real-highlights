/**
 * Zerlegt eine Claude-Antwort in Blöcke und zeichnet Absätze mit `==Markierungen==`
 * als SVG: Text wortweise gesetzt, dahinter Markerstriche aus der RealMarker-Engine.
 */
import { generateMarker } from '../engine/MarkerEngine'

export type Block = { kind: 'markdown'; text: string } | { kind: 'marked'; text: string }

export const MARK_RE = /==(?=\S)([^=\n]+?)==/

const COLORS: Record<string, string> = {
  '🔴': '#ff6b6b',
  '🟠': '#ffa63d',
  '🟡': '#ffe81a',
  '🟢': '#7cf05c',
  '🔵': '#5cc8ff',
  '🟣': '#be95ff',
}
const DEFAULT_COLOR = '#ffe81a'

/** Absätze (durch Leerzeilen getrennt); Code-Fences und Tabellen bleiben Markdown. */
export function splitBlocks(text: string): Block[] {
  const lines = text.split('\n')
  const raw: { text: string; isCode: boolean }[] = []
  let cur: string[] = []
  let inFence = false
  const flush = (isCode: boolean) => {
    if (cur.length) raw.push({ text: cur.join('\n'), isCode })
    cur = []
  }
  for (const line of lines) {
    const isFence = /^\s*(```|~~~)/.test(line)
    if (inFence) {
      cur.push(line)
      if (isFence) {
        inFence = false
        flush(true)
      }
      continue
    }
    if (isFence) {
      flush(false)
      inFence = true
      cur.push(line)
      continue
    }
    if (line.trim() === '') {
      flush(false)
      continue
    }
    cur.push(line)
  }
  flush(inFence)

  const out: Block[] = []
  for (const b of raw) {
    const isTable = b.text.split('\n').some(l => /^\s*\|.*\|\s*$/.test(l))
    const isMarked = !b.isCode && !isTable && MARK_RE.test(stripCodeSpans(b.text))
    const last = out[out.length - 1]
    if (isMarked) out.push({ kind: 'marked', text: b.text })
    else if (last && last.kind === 'markdown') last.text += '\n\n' + b.text
    else out.push({ kind: 'markdown', text: b.text })
  }
  return out
}

function stripCodeSpans(s: string): string {
  return s.replace(/`[^`]*`/g, '')
}

/** Für Oberflächen ohne SVG: `==x==` wird fett. */
export function marksToBold(text: string): string {
  let inFence = false
  return text
    .split('\n')
    .map(line => {
      if (/^\s*(```|~~~)/.test(line)) inFence = !inFence
      if (inFence) return line
      return line.replace(/==(?=\S)([^=\n]+?)==/g, (_m, inner: string) => `**${stripEmoji(inner).text}**`)
    })
    .join('\n')
}

function stripEmoji(inner: string): { text: string; color: string } {
  for (const [emoji, color] of Object.entries(COLORS)) {
    if (inner.startsWith(emoji)) return { text: inner.slice(emoji.length).trimStart(), color }
  }
  return { text: inner, color: DEFAULT_COLOR }
}

// ---------------------------------------------------------------------------
// Inline-Parsing

type Style = { bold: boolean; italic: boolean; code: boolean; mark: number | null }
type Run = { text: string; style: Style; href?: string }
type Mark = { text: string; color: string }

function parseInline(src: string, marks: Mark[]): Run[] {
  // Bilder entfernen; Links bleiben als eigener Lauf mit `href`, Escapes werden aufgelöst.
  src = src.replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  const runs: Run[] = []
  const st: Style = { bold: false, italic: false, code: false, mark: null }
  let buf = ''
  const push = () => {
    if (buf) runs.push({ text: buf, style: { ...st } })
    buf = ''
  }
  let i = 0
  while (i < src.length) {
    const rest = src.slice(i)
    if (st.code) {
      if (rest[0] === '`') {
        push()
        st.code = false
        i++
      } else {
        buf += rest[0]
        i++
      }
      continue
    }
    if (rest[0] === '[') {
      const link = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(rest)
      if (link) {
        push()
        runs.push({ text: link[1]!, style: { ...st }, href: link[2]! })
        i += link[0].length
        continue
      }
    }
    if (rest[0] === '\\' && rest.length > 1) {
      buf += rest[1]
      i += 2
      continue
    }
    if (rest[0] === '`' && rest.indexOf('`', 1) > 0) {
      push()
      st.code = true
      i++
      continue
    }
    if (rest.startsWith('==')) {
      if (st.mark !== null) {
        push()
        st.mark = null
        i += 2
        continue
      }
      const m = /^==(?=\S)([^=\n]+?)==/.exec(rest)
      if (m) {
        push()
        const { text, color } = stripEmoji(m[1])
        marks.push({ text, color })
        st.mark = marks.length - 1
        // Emoji überspringen
        const inner = m[1]
        i += 2 + (inner.length - stripEmoji(inner).text.length)
        continue
      }
    }
    if (rest.startsWith('**') || rest.startsWith('__')) {
      push()
      st.bold = !st.bold
      i += 2
      continue
    }
    if ((rest[0] === '*' || rest[0] === '_') && /\S/.test(st.italic ? src[i - 1] ?? '' : rest[1] ?? '')) {
      // `_` mitten im Wort (snake_case) ist kein Kursiv.
      if (!(rest[0] === '_' && /\w/.test(src[i - 1] ?? '') && /\w/.test(rest[1] ?? ''))) {
        push()
        st.italic = !st.italic
        i++
        continue
      }
    }
    buf += rest[0]
    i++
  }
  push()
  return runs
}

// ---------------------------------------------------------------------------
// Text-Läufe: markierte Absätze als echter Text mit Hintergrundfarbe

/** Deckkraft der Markerfarbe als Hex-Alpha (≈ 45 %), lesbar in hellem und dunklem Theme. */
const MARK_ALPHA = '73'

export type TextRun = {
  text: string
  bold: boolean
  italic: boolean
  code: boolean
  /** Hintergrundfarbe der Markierung (Hex mit Alpha), `null` ohne Markierung. */
  mark: string | null
  href?: string
}

export type TextLine =
  | { kind: 'p'; runs: TextRun[] }
  | { kind: 'h'; level: number; runs: TextRun[] }
  | { kind: 'li'; depth: number; bullet: string; runs: TextRun[] }
  | { kind: 'quote'; runs: TextRun[] }

/**
 * Zerlegt einen markierten Absatzblock in Zeilen aus Text-Läufen. Aufeinanderfolgende
 * Fließtext- oder Zitatzeilen werden wie in Markdown zu einem Absatz zusammengefügt.
 */
export function layoutMarkedRuns(block: string): TextLine[] {
  const marks: Mark[] = []
  const out: TextLine[] = []
  const toRuns = (text: string): TextRun[] =>
    parseInline(text, marks).map(r => ({
      text: r.text,
      bold: r.style.bold,
      italic: r.style.italic,
      code: r.style.code,
      mark: r.style.mark === null ? null : (marks[r.style.mark]?.color ?? DEFAULT_COLOR) + MARK_ALPHA,
      href: r.href,
    }))
  const space: TextRun = { text: ' ', bold: false, italic: false, code: false, mark: null }

  for (const srcLine of block.split('\n')) {
    const h = /^(#{1,6})\s+(.*)$/.exec(srcLine)
    const li = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(srcLine)
    const bq = /^>\s?(.*)$/.exec(srcLine)
    const last = out[out.length - 1]
    if (h) {
      out.push({ kind: 'h', level: h[1]!.length, runs: toRuns(h[2]!) })
    } else if (li) {
      const isNumbered = /\d/.test(li[2]!)
      out.push({ kind: 'li', depth: Math.floor(li[1]!.length / 2), bullet: isNumbered ? li[2]! : '•', runs: toRuns(li[3]!) })
    } else if (bq) {
      if (last?.kind === 'quote') last.runs.push(space, ...toRuns(bq[1]!))
      else out.push({ kind: 'quote', runs: toRuns(bq[1]!) })
    } else if (last && (last.kind === 'p' || last.kind === 'li')) {
      // Folgezeile: gehört zum Absatz bzw. Listenpunkt davor.
      last.runs.push(space, ...toRuns(srcLine.trim()))
    } else {
      out.push({ kind: 'p', runs: toRuns(srcLine.trim()) })
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Textmessung (Schätzung in em für eine System-Sans-Schrift)

function charEm(c: string, s: Style): number {
  if (s.code) return 0.6 * 0.9
  let w: number
  if (c === ' ') w = 0.27
  else if ('iljI|.,:;\'!`'.includes(c)) w = 0.25
  else if ('frt()[]{}"/'.includes(c)) w = 0.36
  else if ('-–'.includes(c)) w = 0.4
  else if ('mw'.includes(c)) w = 0.82
  else if ('MW—'.includes(c)) w = 0.9
  else if (/[A-ZÄÖÜ]/.test(c)) w = 0.66
  else if (/[0-9]/.test(c)) w = 0.58
  else if (/[a-zäöüß]/.test(c)) w = 0.53
  else if (c.charCodeAt(0) > 0x2000) w = 1.0
  else w = 0.55
  return (s.bold ? w * 1.05 : w) * 0.95
}

function measure(text: string, s: Style, size: number): number {
  let em = 0
  for (const c of text) em += charEm(c, s)
  return em * size
}

// ---------------------------------------------------------------------------
// Layout + SVG

export type Theme = { width: number; fontSize: number; lineHeight: number }

export const DEFAULT_THEME: Theme = { width: 720, fontSize: 15.5, lineHeight: 25 }

type Word = { text: string; style: Style; x: number; w: number }
type Line = { words: Word[]; y: number; size: number }

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function renderMarkedBlock(
  block: string,
  theme: Theme = DEFAULT_THEME,
  isLite = false,
): { svg: string; plain: string } {
  const marks: Mark[] = []
  const lines: Line[] = []
  let y = 0
  const plain: string[] = []

  for (const srcLine of block.split('\n')) {
    let text = srcLine
    let size = theme.fontSize
    let lh = theme.lineHeight
    let indent = 0
    let bullet = ''
    let forceBold = false
    let quote = false

    const h = /^(#{1,6})\s+(.*)$/.exec(text)
    const li = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(text)
    const bq = /^>\s?(.*)$/.exec(text)
    if (h) {
      size = [22, 19, 17, 16, 15.5, 15.5][h[1].length - 1]
      lh = Math.round(size * 1.5)
      forceBold = true
      text = h[2]
    } else if (li) {
      indent = 22 + Math.floor(li[1].length / 2) * 22
      bullet = /\d/.test(li[2]) ? li[2] : '•'
      text = li[3]
    } else if (bq) {
      indent = 16
      quote = true
      text = bq[1]
    }

    const runs = parseInline(text, marks)
    if (forceBold) for (const r of runs) r.style.bold = true
    plain.push(runs.map(r => r.text).join(''))

    // In Wörter zerlegen (Leerzeichen gehören zum vorigen Wort).
    const words: { text: string; style: Style }[] = []
    for (const r of runs) {
      for (const part of r.text.split(/(?<= )/)) if (part) words.push({ text: part, style: r.style })
    }

    let line: Line = { words: [], y: 0, size }
    let x = indent
    const startLine = () => {
      y += lh
      line = { words: [], y: y - (lh - size) / 2 - size * 0.22, size }
      lines.push(line)
      x = indent
    }
    startLine()
    if (bullet) line.words.push({ text: bullet, style: { bold: false, italic: false, code: false, mark: null }, x: indent - 18, w: 0 })
    if (quote) line.words.push({ text: '▍', style: { bold: false, italic: false, code: false, mark: -1 }, x: 0, w: 0 })

    for (const wd of words) {
      const w = measure(wd.text, wd.style, size)
      const visibleW = measure(wd.text.trimEnd(), wd.style, size)
      if (x + visibleW > theme.width && x > indent) startLine()
      line.words.push({ text: wd.text, style: wd.style, x, w: visibleW })
      x += w
    }
    y += 4
  }
  const height = Math.ceil(y + 4)

  // Striche: zusammenhängende Wörter derselben Markierung pro Zeile.
  const strokes: string[] = []
  const markLineCount = new Map<number, number>()
  let n = 0
  for (const line of lines) {
    let i = 0
    while (i < line.words.length) {
      const m = line.words[i].style.mark
      if (m === null || m < 0) {
        i++
        continue
      }
      let j = i
      while (j + 1 < line.words.length && line.words[j + 1].style.mark === m) j++
      const x0 = line.words[i].x
      const x1 = line.words[j].x + line.words[j].w
      const boxH = line.size * 1.32
      const top = line.y - line.size * 1.0
      const lineIndex = markLineCount.get(m) ?? 0
      markLineCount.set(m, lineIndex + 1)
      const res = generateMarker({
        text: marks[m].text,
        color: marks[m].color,
        width: Math.max(4, x1 - x0),
        height: boxH,
        lineIndex,
        idPrefix: `m${n++}`,
        blendMode: 'normal',
        fiberDensity: isLite ? 0.2 : 0.4,
        layers: isLite ? { fibers: false } : undefined,
      })
      strokes.push(
        res.svg
          .replace('<svg ', `<svg class="mk" x="${(x0 + res.offsetX).toFixed(1)}" y="${(top + res.offsetY).toFixed(1)}" `)
          .replace(/ style="[^"]*"/, ' overflow="visible"'),
      )
      i = j + 1
    }
  }

  const texts: string[] = []
  for (const line of lines) {
    for (const w of line.words) {
      const t = w.text.trimEnd()
      if (!t) continue
      if (w.style.mark === -1) {
        texts.push(`<rect class="q" x="0" y="${(line.y - line.size).toFixed(1)}" width="3" height="${(line.size * 1.4).toFixed(1)}" rx="1.5"/>`)
        continue
      }
      const cls = ['t', w.style.bold && 'b', w.style.italic && 'i', w.style.code && 'c'].filter(Boolean).join(' ')
      const fs = line.size !== theme.fontSize ? ` font-size="${line.size}"` : ''
      const fit = [...t].length > 1 && w.w > 0 ? ` textLength="${w.w.toFixed(1)}" lengthAdjust="spacing"` : ''
      texts.push(`<text class="${cls}" x="${w.x.toFixed(1)}" y="${line.y.toFixed(1)}"${fs}${fit}>${esc(t)}</text>`)
    }
  }

  const css =
    `.t{font-family:-apple-system,BlinkMacSystemFont,system-ui,sans-serif;font-size:${theme.fontSize}px;fill:#1f1e1d}` +
    `.b{font-weight:600}.i{font-style:italic}.c{font-family:ui-monospace,Menlo,monospace;font-size:${(theme.fontSize * 0.9).toFixed(1)}px}` +
    `.q{fill:#c9c6bd}` +
    `svg,text{-webkit-user-select:text;user-select:text;cursor:text}` +
    `@media (prefers-color-scheme: dark){.t{fill:#ecebe6}.mk{opacity:.62}.q{fill:#5a5852}}`

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${theme.width}" height="${height}" viewBox="0 0 ${theme.width} ${height}" overflow="visible">` +
    `<style>${css}</style><g>${strokes.join('')}</g><g>${texts.join('')}</g></svg>`
  return { svg, plain: plain.join('\n') }
}
