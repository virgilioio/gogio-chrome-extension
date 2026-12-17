import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assembleText, clean, dropEchoedLines, titleName } from '../src/lib/pageText.ts'

test('clean collapses LinkedIn whitespace', () => {
  assert.equal(clean('  Priya\u00a0Raman \n\n\n\n Head of   Design  '), 'Priya Raman\n\nHead of Design')
})

test('dropEchoedLines removes screen-reader repeats', () => {
  assert.equal(dropEchoedLines('Clera\nClera\nHead of Design\nHead of Design\n\n\nKavak'), 'Clera\nHead of Design\n\n\nKavak')
})

test('assembleText heads each section and caps the whole', () => {
  const text = assembleText([
    { heading: 'profile', text: 'Priya Raman' },
    { heading: 'about', text: '' },
    { heading: 'experience', text: 'Head of Design\nClera' },
  ])
  assert.equal(text, '## profile\nPriya Raman\n\n## experience\nHead of Design\nClera')
  assert.equal(assembleText([{ heading: 'page', text: 'x'.repeat(50) }], 20).length, 20)
})

test('titleName strips the LinkedIn suffix and the unread count', () => {
  assert.equal(titleName('(3) Priya Raman | LinkedIn'), 'Priya Raman')
  assert.equal(titleName('Priya Raman - LinkedIn'), 'Priya Raman')
  assert.equal(titleName(''), null)
})
