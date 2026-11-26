# Real Highlights for Claude

Claude marks the most important passages of its replies with realistic highlighter-pen strokes – organic edges, slanted chisel tips, fiber texture and a little extra ink where the pen touches down.

It uses the same procedural stroke engine as the Obsidian plugin [Real Highlights](https://github.com/danielgottbehuet/obsidian-real-highlights): every stroke is generated from the highlighted text, so each one looks a little different, but the same highlight always looks the same.

## How it works

- **Claude highlights by itself.** The mod adds a short instruction to Claude's system prompt: highlight the 1–3 passages that matter most in a reply with `==text==`.
- **Pen colors.** A color emoji at the start picks the pen: `==🟢…==` recommendation, `==🔴…==` warning, `==🔵…==` fact or definition, `==🟠…==` and `==🟣…==` for anything else. Without an emoji the pen is yellow.
- **Claude Desktop, VS Code and mobile** draw paragraphs that contain highlights as an SVG with the text and the marker strokes behind it, one stroke per line. All other paragraphs stay regular Markdown. Light and dark mode are supported.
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

- Text inside a highlighted paragraph is part of an image, so it can't be selected or copied. Other paragraphs work as usual.
- Word widths are estimated, so letter spacing in highlighted paragraphs can vary slightly, and the font is the system font rather than the app's.
- Very long highlighted paragraphs are drawn without fiber texture; if they are still too large, the highlight falls back to bold text.

## License

MIT
