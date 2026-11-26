/**
 * Zerlegt eine Claude-Antwort in Blöcke und Absätze mit `==Markierungen==` in Text-Läufe,
 * die register.tsx als echten Text mit Hintergrundfarbe zeichnet.
 */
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

/** Fürs Terminal: `==x==` wird fett. */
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
