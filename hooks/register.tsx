import type { Register } from 'claude-code'

import { MARK_RE, layoutMarkedRuns, marksToBold, splitBlocks, type TextLine, type TextRun } from './layout'

const PROMPT = {
  id: 'real-highlights:usage',
  scope: 'session',
  text: [
    '# Real Highlights',
    "The user's interface draws `==text==` as a highlighter-pen marking.",
    'In your replies, highlight the passages that matter most (the key sentence, the conclusion, a decisive number, an important warning) by wrapping them in `==...==`.',
    'Use it sparingly, like a careful student with a marker: usually 1 to 3 highlights per reply, each a phrase or one short sentence, never whole paragraphs. Skip highlights in very short replies.',
    'Never put highlights inside code blocks, inline code, tables or headings, and never across line breaks.',
    'Optional pen color: start the highlighted text with a color emoji: `==🟢...==` recommendation or positive result, `==🔴...==` risk or warning, `==🔵...==` definition or fact, `==🟠...==` or `==🟣...==` for further categories. Without an emoji the pen is yellow.',
    'Do not mention or explain this markup.',
  ].join('\n'),
} as const

export const register: Register = on => {
  on('prompt.compose', async ($, e, next) => {
    const res = await next(e)
    return { sections: [...res.sections.filter(s => s.id !== PROMPT.id), PROMPT] }
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    const text = e.props.text
    if (!text || !MARK_RE.test(text) || e.props.isSummary) return next(e)

    // Terminal: Markierungen fett darstellen.
    if (e.surface === 'terminal') return next({ ...e, props: { ...e.props, text: marksToBold(text) } })

    const blocks = splitBlocks(text)
    if (!blocks.some(b => b.kind === 'marked')) return next(e)

    const { Box, Text, Link, Markdown } = $.ui.resolve(e) as Record<string, any>

    // Echte Text-Läufe: der Text bleibt App-Text, bricht normal um und ist auswählbar.
    const runs = (rs: TextRun[]) =>
      rs.map(r => {
        const t = (
          <Text
            weight={r.bold ? 'semibold' : undefined}
            italic={r.italic || undefined}
            mono={r.code || undefined}
            backgroundColor={r.mark ?? undefined}
          >
            {r.text}
          </Text>
        )
        return r.href ? <Link href={r.href}>{t}</Link> : t
      })

    const line = (l: TextLine, key: string) => {
      switch (l.kind) {
        case 'h':
          return (
            <Text key={key} weight="bold" size={l.level <= 2 ? 'heading' : 'body'}>
              {runs(l.runs)}
            </Text>
          )
        case 'li':
          return (
            <Box key={key} flexDirection="row" paddingLeft={l.depth * 2}>
              <Box width={l.bullet === '•' ? 2 : l.bullet.length + 1} flexShrink={0}>
                <Text>{l.bullet}</Text>
              </Box>
              <Box flexShrink={1} flexGrow={1}>
                <Text>{runs(l.runs)}</Text>
              </Box>
            </Box>
          )
        case 'quote':
          return (
            <Box key={key} flexDirection="row">
              <Box width={2} flexShrink={0}>
                <Text dimColor>▍</Text>
              </Box>
              <Box flexShrink={1} flexGrow={1}>
                <Text dimColor>{runs(l.runs)}</Text>
              </Box>
            </Box>
          )
        default:
          return <Text key={key}>{runs(l.runs)}</Text>
      }
    }

    const children = blocks.map((b, i) => {
      if (b.kind === 'markdown') return <Markdown key={`md${i}`} text={b.text} />
      const lines = layoutMarkedRuns(b.text)
      return (
        <Box key={`mk${i}`} flexDirection="column">
          {lines.map((l, j) => line(l, `mk${i}-${j}`))}
        </Box>
      )
    })

    return (
      <Box flexDirection="column" gap={1}>
        {children}
      </Box>
    )
  })
}
