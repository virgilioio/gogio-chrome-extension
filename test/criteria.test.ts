import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  criteriaAnswer, criteriaButton, criteriaLinesOf, criteriaSource, criteriaTitle, defaultChosen, listCount, orderedRows, outCount,
  pendingNeedsYou, rowOutcomeText, splitRows, verdictMark, type ListData, type PendingCriteria,
} from '../src/lib/thread.ts'
import { saveProgressText, saveSummaryText, type SaveOutcome } from '../src/lib/browser.ts'

const card: PendingCriteria = {
  kind: 'criteria',
  id: 't1',
  job_id: 'j1',
  job_title: 'Sales Development Representative',
  can_add: true,
  items: [
    { key: 'db_p1', id: 'p1', scope: 'playbook', body: 'At least 12 months at their current company', level: 'must', on: true, editable: false },
    { key: 'new_1', id: null, scope: 'new', body: 'Currently an SDR or BDR doing outbound', level: 'must', on: true, editable: true },
  ],
}

test('the card: title, where each line comes from, and the button', () => {
  assert.equal(criteriaTitle(card), 'What Gio will check for Sales Development Representative')
  assert.equal(criteriaTitle({ ...card, job_title: null }), 'What Gio will check')
  const lines = criteriaLinesOf(card)
  assert.equal(criteriaSource(lines[0]), 'Virgilio\u2019s standing criterion')
  assert.equal(criteriaSource({ ...lines[0], on: false }), 'Set aside for this search')
  assert.equal(criteriaSource(lines[1]), 'Gio\u2019s suggestion')
  assert.equal(criteriaButton(2), 'Use these 2')
  assert.equal(criteriaButton(1), 'Use this 1')
  assert.equal(criteriaButton(0), 'Search without criteria')
  assert.equal(pendingNeedsYou(card), true)
})

test('Use these sends every line as you left it; empty lines that stay on are refused', () => {
  const lines = criteriaLinesOf(card)
  const set = criteriaAnswer([{ ...lines[0], on: false }, lines[1], { key: 'own_a', body: 'Based in India', level: 'prefer', on: true, removed: false, scope: 'own', editable: true }])
  assert.equal(set.ok, true)
  if (!set.ok) return
  assert.equal(set.count, 2)
  assert.deepEqual(set.answer.items.map((i) => [i.key, i.on]), [['db_p1', false], ['new_1', true], ['own_a', true]])
  const bad = criteriaAnswer([...lines, { key: 'own_b', body: ' ', level: 'must', on: true, removed: false, scope: 'own', editable: true }])
  assert.equal(bad.ok, false)
  // A removed empty line is fine.
  assert.equal(criteriaAnswer([...lines, { key: 'own_b', body: '', level: 'must', on: true, removed: true, scope: 'own', editable: true }]).ok, true)
})

const list = (): ListData => ({
  project_id: 'page_1',
  name: 'SDRs',
  url: 'https://www.linkedin.com/search/results/people/',
  counts: { gio: 0, pdl: 0, apollo: 0, total: 3 },
  rows: [
    { key: 'p1', name: 'Ana', title: 'SDR', company: 'Keka', location: null, lane: null, candidate_id: null, linkedin_url: 'https://www.linkedin.com/in/ana', match_score: null, checks: [{ body: 'Currently an SDR', level: 'must', verdict: 'met', evidence: 'SDR at Keka' }], out: null },
    { key: 'p2', name: 'Raj', title: 'Account Executive', company: 'Rippling', location: null, lane: null, candidate_id: null, linkedin_url: 'https://www.linkedin.com/in/raj', match_score: null, out: 'Account Executive at Rippling, not an SDR' },
    { key: 'p3', name: 'Mei', title: 'BDR', company: 'Zoho', location: null, lane: null, candidate_id: null, linkedin_url: 'https://www.linkedin.com/in/mei', match_score: null },
  ],
  title: 'SDRs',
  picks: null,
  source: 'page',
})

test('who didn\u2019t make it on the list: counted, not chosen, in their own group', () => {
  const l = list()
  assert.equal(outCount(l), 1)
  assert.equal(listCount(l), '3 people from LinkedIn \u00b7 1 didn\u2019t make it')
  const rows = orderedRows(l)
  assert.deepEqual(defaultChosen(rows), ['p1', 'p3'])
  const g = splitRows(rows, (k) => k === 'p3')
  assert.deepEqual(g.kept.map((r) => r.row.key), ['p1'])
  assert.deepEqual(g.out.map((r) => r.row.key), ['p2', 'p3'])
})

test('a save the check held back reads as such', () => {
  const held: SaveOutcome = { key: 'p3', name: 'Mei', status: 'held', resume: null, browsed: true, error: null, check: { id: 'k', verdict: 'failed', reason: '8 mos at Zoho; needs 12', checks: [] } }
  assert.equal(rowOutcomeText(held), 'Not saved \u00b7 didn\u2019t make it')
  assert.equal(rowOutcomeText({ ...held, check: { ...held.check!, verdict: 'unsure' } }), 'Not saved \u00b7 couldn\u2019t confirm')
  const saved: SaveOutcome = { key: 'p1', name: 'Ana', status: 'saved', resume: 'stored', browsed: true, error: null }
  assert.equal(saveSummaryText([saved, held], 'SDR'), 'Saved 1 to SDR \u00b7 1 didn\u2019t make it')
  assert.equal(saveProgressText('check', 'Mei', 2, 5), 'Checking Mei against the criteria \u00b7 2 of 5')
})

test('verdict marks', () => {
  assert.equal(verdictMark('met'), '\u2713')
  assert.equal(verdictMark('not_met'), '\u2715')
  assert.equal(verdictMark('unknown'), '?')
})
