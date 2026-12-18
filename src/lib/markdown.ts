// Gio's light Markdown, parsed into blocks the panel draws (the ATS draws the
// same answers with GioAnswer). No library: headings, paragraphs, bullet and
// numbered lists, dividers, bold, italic, inline code and links. A table is
// read as plain rows. Raw HTML is never run: it stays text.

export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'strong'; children: Inline[] }
  | { kind: 'em'; children: Inline[] }
  | { kind: 'code'; text: string }
  | { kind: 'link'; href: string; children: Inline[] }

export type Block =
  | { kind: 'heading'; level: 1 | 2 | 3; children: Inline[] }
  | { kind: 'paragraph'; children: Inline[] }
  | { kind: 'list'; ordered: boolean; items: Inline[][] }
  | { kind: 'rule' }

const SAFE_LINK = /^(https?:\/\/|mailto:)/i

/** Inline marks inside one line: `code`, **bold**, *italic* or _italic_, [text](url). */
export function parseInline(text: string): Inline[] {
  const out: Inline[] = []
  let buf = ''
  const flush = () => {
    if (buf) out.push({ kind: 'text', text: buf })
    buf = ''
  }
  let i = 0
  while (i < text.length) {
    const rest = text.slice(i)
    let m: RegExpMatchArray | null
    if ((m = rest.match(/^`([^`]+)`/))) {
      flush()
      out.push({ kind: 'code', text: m[1] })
      i += m[0].length
      continue
    }
    if ((m = rest.match(/^\*\*(.+?)\*\*/)) || (m = rest.match(/^__(.+?)__/))) {
      flush()
      out.push({ kind: 'strong', children: parseInline(m[1]) })
      i += m[0].length
      continue
    }
    if ((m = rest.match(/^\*([^*\n]+)\*/)) || (m = rest.match(/^(?<![A-Za-z0-9])_([^_\n]+)_(?![A-Za-z0-9])/))) {
      flush()
      out.push({ kind: 'em', children: parseInline(m[1]) })
      i += m[0].length
      continue
    }
    if ((m = rest.match(/^\[([^\]]+)\]\(([^)\s]+)\)/))) {
      flush()
      if (SAFE_LINK.test(m[2])) out.push({ kind: 'link', href: m[2], children: parseInline(m[1]) })
      else out.push(...parseInline(m[1]))
      i += m[0].length
      continue
    }
    buf += text[i]
    i++
  }
  flush()
  return out
}

/** One line of a table row, "| a | b |" -> "a · b". */
function tableRowText(line: string): string | null {
  const t = line.trim()
  if (!/^\|.*\|$/.test(t)) return null
  const cells = t.slice(1, -1).split('|').map((c) => c.trim())
  if (cells.every((c) => /^:?-{2,}:?$/.test(c))) return ''
  return cells.filter(Boolean).join(' \u00b7 ')
}

export function parseMarkdown(src: string): Block[] {
  const lines = (src ?? '').replace(/\r/g, '').split('\n')
  const blocks: Block[] = []
  let para: string[] = []
  let list: { ordered: boolean; items: string[] } | null = null

  const closePara = () => {
    if (para.length) blocks.push({ kind: 'paragraph', children: parseInline(para.join(' ')) })
    para = []
  }
  const closeList = () => {
    if (list) blocks.push({ kind: 'list', ordered: list.ordered, items: list.items.map(parseInline) })
    list = null
  }

  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '')
    if (!line.trim()) {
      closePara()
      closeList()
      continue
    }
    const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*$/)
    if (heading) {
      closePara()
      closeList()
      const level = Math.min(3, heading[1].length) as 1 | 2 | 3
      blocks.push({ kind: 'heading', level, children: parseInline(heading[2]) })
      continue
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      closePara()
      closeList()
      blocks.push({ kind: 'rule' })
      continue
    }
    const bullet = line.match(/^\s*[-*+]\s+(.+)$/)
    const number = line.match(/^\s*\d+[.)]\s+(.+)$/)
    if (bullet || number) {
      closePara()
      const ordered = !!number
      const text = (bullet ?? number)![1]
      if (!list || list.ordered !== ordered) {
        closeList()
        list = { ordered, items: [] }
      }
      list.items.push(text)
      continue
    }
    if (list && /^\s{2,}\S/.test(raw)) {
      // A wrapped list item keeps going.
      list.items[list.items.length - 1] += ' ' + line.trim()
      continue
    }
    closeList()
    const row = tableRowText(line)
    if (row !== null) {
      if (row) para.push(row)
      continue
    }
    para.push(line.trim())
  }
  closePara()
  closeList()
  return blocks
}

/** The answer as plain text, for Copy: bullets and line breaks kept, no marks. */
export function markdownToText(src: string): string {
  const flat = (nodes: Inline[]): string => nodes.map((n) => (n.kind === 'text' || n.kind === 'code' ? n.text : flat(n.children))).join('')
  return parseMarkdown(src)
    .map((b) => {
      if (b.kind === 'rule') return ''
      if (b.kind === 'list') return b.items.map((it, i) => `${b.ordered ? `${i + 1}.` : '\u2022'} ${flat(it)}`).join('\n')
      return flat(b.children)
    })
    .filter((s) => s !== '')
    .join('\n\n')
}
