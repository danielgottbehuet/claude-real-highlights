# Real Highlights for Claude

Claude marks the most important passages of its replies with a highlighter pen, like a careful student – one to three key phrases per reply, in a pen color that says what kind of passage it is.

The companion to the Obsidian plugin [Real Highlights](https://github.com/danielgottbehuet/obsidian-real-highlights).

## How it works

- **Claude highlights by itself.** The mod adds a short instruction to Claude's system prompt: highlight the 1–3 passages that matter most in a reply with `==text==`.
- **Pen colors.** A color emoji at the start picks the pen: `==🟢…==` recommendation, `==🔴…==` warning, `==🔵…==` fact or definition, `==🟠…==` and `==🟣…==` for anything else. Without an emoji the pen is yellow.
- **Claude Desktop, VS Code and mobile** draw highlights as a translucent pen color behind the words. The text stays the app's own text, so it wraps, selects and copies like the rest of the reply. Paragraphs without highlights stay regular Markdown. Light and dark mode are supported.
- **Terminal:** highlights are shown in bold.

## Installation

At the prompt of a Claude Code session:

```
/plugin install real-highlights --marketplace danielgottbehuet/claude-real-highlights
```

Answer `y` to add the marketplace, then choose a scope.

From a shell:

```
claude plugin install real-highlights --marketplace danielgottbehuet/claude-real-highlights
```

## Known limitations

- The mod API can't draw graphics behind inline text, so highlights are a flat translucent color rather than the textured strokes of the Obsidian plugin.
- Paragraphs that contain highlights are rebuilt from text runs: bold, italic, inline code, links, lists and quotes are kept, but other Markdown in those paragraphs (such as nested formatting inside links) is drawn as plain text.

## License

MIT
