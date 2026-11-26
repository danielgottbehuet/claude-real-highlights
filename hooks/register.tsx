import type { Register } from 'claude-code'

import { MARK_RE, marksToBold, renderMarkedBlock, splitBlocks } from './layout'

const PROMPT = {
  id: 'real-highlights:usage',
  scope: 'session',
  text: [
    '# Real Highlights',
    "The user's interface draws `==text==` as a realistic highlighter-pen stroke.",
    'In your replies, highlight the passages that matter most (the key sentence, the conclusion, a decisive number, an important warning) by wrapping them in `==...==`.',
    'Use it sparingly, like a careful student with a marker: usually 1 to 3 highlights per reply, each a phrase or one short sentence, never whole paragraphs. Skip highlights in very short replies.',
    'Never put highlights inside code blocks, inline code, tables or headings, and never across line breaks.',
    'Optional pen color: start the highlighted text with a color emoji: `==🟢...==` recommendation or positive result, `==🔴...==` risk or warning, `==🔵...==` definition or fact, `==🟠...==` or `==🟣...==` for further categories. Without an emoji the pen is yellow.',
    'Do not mention or explain this markup.',
  ].join('\n'),
} as const

const MAX_SVG = 120_000

export const register: Register = on => {
  on('prompt.compose', async ($, e, next) => {
    const res = await next(e)
    return { sections: [...res.sections.filter(s => s.id !== PROMPT.id), PROMPT] }
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    const text = e.props.text
    if (!text || !MARK_RE.test(text) || e.props.isSummary) return next(e)

    const els = $.ui.resolve(e) as Record<string, any>
    const { Box, Markdown } = els
    const Svg = els.Svg

    // Terminal (kein Svg): Markierungen fett darstellen.
    if (!Svg) return next({ ...e, props: { ...e.props, text: marksToBold(text) } })

    const blocks = splitBlocks(text)
    if (!blocks.some(b => b.kind === 'marked')) return next(e)

    const children = blocks.map((b, i) => {
      if (b.kind === 'markdown') return <Markdown key={`md${i}`} text={b.text} />
      let { svg, plain } = renderMarkedBlock(b.text)
      if (svg.length > MAX_SVG) svg = renderMarkedBlock(b.text, undefined, true).svg
      if (svg.length > MAX_SVG) return <Markdown key={`md${i}`} text={marksToBold(b.text)} />
      return <Svg key={`svg${i}`} source={svg} alt={plain} />
    })

    return (
      <Box flexDirection="column" gap={1}>
        {children}
      </Box>
    )
  })
}
