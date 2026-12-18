import { test } from 'node:test'
import assert from 'node:assert/strict'
import { markdownToText, parseInline, parseMarkdown } from '../src/lib/markdown.ts'

test('headings, paragraphs, lists and rules', () => {
  const blocks = parseMarkdown('## Why 72\n\nStrong on **design systems**, thin on B2B.\n\n- Figma: met\n- B2B SaaS: not shown\n  yet\n\n1. Ask about Kavak\n2. Ask about scale\n\n---\nDone.')
  assert.deepEqual(
    blocks.map((b) => b.kind),
    ['heading', 'paragraph', 'list', 'list', 'rule', 'paragraph'],
  )
  const list = blocks[2]
  assert.equal(list.kind, 'list')
  if (list.kind === 'list') {
    assert.equal(list.ordered, false)
    assert.equal(list.items.length, 2)
    assert.deepEqual(list.items[1], [{ kind: 'text', text: 'B2B SaaS: not shown yet' }])
  }
  const numbered = blocks[3]
  if (numbered.kind === 'list') assert.equal(numbered.ordered, true)
})

test('inline marks and only safe links', () => {
  assert.deepEqual(parseInline('a **b** `c` *d* [e](https://x.io) [f](javascript:void0)'), [
    { kind: 'text', text: 'a ' },
    { kind: 'strong', children: [{ kind: 'text', text: 'b' }] },
    { kind: 'text', text: ' ' },
    { kind: 'code', text: 'c' },
    { kind: 'text', text: ' ' },
    { kind: 'em', children: [{ kind: 'text', text: 'd' }] },
    { kind: 'text', text: ' ' },
    { kind: 'link', href: 'https://x.io', children: [{ kind: 'text', text: 'e' }] },
    { kind: 'text', text: ' ' },
    { kind: 'text', text: 'f' },
  ])
  // An underscore inside a word is not italics.
  assert.deepEqual(parseInline('snake_case_name'), [{ kind: 'text', text: 'snake_case_name' }])
})

test('tables read as rows and HTML stays text', () => {
  const blocks = parseMarkdown('| Job | Fit |\n|---|---|\n| Designer | 72 |\n\n<b>hi</b>')
  assert.equal(blocks[0].kind, 'paragraph')
  if (blocks[0].kind === 'paragraph') assert.deepEqual(blocks[0].children, [{ kind: 'text', text: 'Job \u00b7 Fit Designer \u00b7 72' }])
  if (blocks[1].kind === 'paragraph') assert.deepEqual(blocks[1].children, [{ kind: 'text', text: '<b>hi</b>' }])
})

test('plain text for Copy keeps bullets and drops marks', () => {
  assert.equal(markdownToText('## Why\n\n**Strong** fit.\n\n- a\n- b\n\n1. c'), 'Why\n\nStrong fit.\n\n\u2022 a\n\u2022 b\n\n1. c')
})
