// People already in Gio on a list, and LinkedIn addresses that open (1.3.6, 2026-12-19).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { linkedinUrl, openableUrl } from '../src/lib/browser.ts'
import { defaultChosen, inGioCount, listCount, orderedRows, rowLaneText, rowOpenTarget, type ListData, type ListRow } from '../src/lib/thread.ts'

const row = (key: string, extra: Partial<ListRow> = {}): ListRow => ({
  key, name: `Name ${key}`, title: null, company: null, location: null, lane: null, candidate_id: null,
  linkedin_url: `https://www.linkedin.com/in/${key}`, match_score: null, ...extra,
})
const C = '11111111-1111-4111-8111-111111111111'
const list = (rows: ListRow[], extra: Partial<ListData> = {}): ListData => ({
  project_id: 'page_1', name: 'SDRs', url: 'https://www.linkedin.com/search/results/people/?keywords=sdr',
  counts: { gio: 0, pdl: 0, apollo: 0, total: rows.length }, rows, title: 'SDRs', picks: null, source: 'page', ...extra,
})

test('any LinkedIn address becomes the one LinkedIn opens', () => {
  assert.equal(linkedinUrl('linkedin.com/in/ana-torres'), 'https://www.linkedin.com/in/ana-torres')
  assert.equal(linkedinUrl('https://linkedin.com/in/ana-torres/'), 'https://www.linkedin.com/in/ana-torres')
  assert.equal(linkedinUrl('http://mx.linkedin.com/in/ana?trk=x'), 'https://www.linkedin.com/in/ana')
  assert.equal(linkedinUrl('www.linkedin.com/in/ana'), 'https://www.linkedin.com/in/ana')
  assert.equal(linkedinUrl(' https://www.linkedin.com/in/ana#x '), 'https://www.linkedin.com/in/ana')
  assert.equal(linkedinUrl('https://www.linkedin.com/search/results/people/?keywords=sdr'), 'https://www.linkedin.com/search/results/people/?keywords=sdr')
  assert.equal(linkedinUrl('https://linkedin.com/talent/profile/AEMAA'), 'https://www.linkedin.com/talent/profile/AEMAA')
  assert.equal(linkedinUrl('https://www.linkedin.com/in/me'), null)
  assert.equal(linkedinUrl('evil.com/in/ana'), null)
  assert.equal(linkedinUrl('https://linkedin.com.evil.com/in/ana'), null)
  assert.equal(linkedinUrl('javascript:alert(1)'), null)
  assert.equal(linkedinUrl(''), null)
  assert.equal(linkedinUrl(null), null)
  // The save opened only "https://..." before: a provider's address now opens too.
  assert.equal(openableUrl('linkedin.com/in/ana'), null)
  assert.equal(openableUrl(linkedinUrl('linkedin.com/in/ana')), 'https://www.linkedin.com/in/ana')
})

test('someone in Gio opens in Gio, in the job when they are in it', () => {
  const job = { id: 'job-1', title: 'SDR', job_code: 'VG-7K3P' }
  const l = list([row('a', { lane: 'gio', candidate_id: C, in_job: true }), row('b', { lane: 'gio', candidate_id: C }), row('c', { linkedin_url: 'linkedin.com/in/c' }), row('d', { linkedin_url: null })], { job })
  assert.deepEqual(rowOpenTarget(l.rows[0], l, linkedinUrl), { kind: 'gio', url: `/jobs/job-1/candidates/${C}` })
  assert.deepEqual(rowOpenTarget(l.rows[1], l, linkedinUrl), { kind: 'gio', url: `/candidates/${C}` })
  assert.deepEqual(rowOpenTarget(l.rows[2], l, linkedinUrl), { kind: 'linkedin', url: 'https://www.linkedin.com/in/c' })
  assert.equal(rowOpenTarget(l.rows[3], l, linkedinUrl), null)
  const word = (lane: string | null) => (lane === 'gio' ? 'Already in Gio' : null)
  assert.equal(rowLaneText(l.rows[0], l, word), 'Already in SDR')
  assert.equal(rowLaneText(l.rows[1], l, word), 'Already in Gio')
  assert.equal(rowLaneText(l.rows[2], l, word), null)
})

test('the card counts who is already in Gio and leaves people in the job unticked', () => {
  const rows = [row('p1', { lane: 'gio', candidate_id: C, in_job: true }), row('p2', { lane: 'gio', candidate_id: C }), row('p3'), row('p4')]
  const l = list(rows, { picks: [{ key: 'p1', why: 'x' }, { key: 'p3', why: 'y' }] })
  assert.equal(inGioCount(l), 2)
  assert.equal(listCount(l), '4 people from LinkedIn \u00b7 2 already in Gio \u00b7 2 picked')
  assert.equal(listCount(list([row('p1')])), '1 person from LinkedIn')
  assert.deepEqual(defaultChosen(orderedRows(l)), ['p3'])
  assert.deepEqual(defaultChosen(orderedRows(list(rows))), ['p2', 'p3', 'p4'])
})
