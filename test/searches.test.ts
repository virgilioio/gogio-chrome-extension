// Find searches in the "@" picker, and tags sent apart from jobs (1.3.9, 2026-12-19).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { filterSearches, searchLine, searchTag, tagIds, tagSegments, tagsInText, type SearchOption } from '../src/lib/thread.ts'

const s = (id: string, extra: Partial<SearchOption> = {}): SearchOption => ({
  id, name: `Search ${id}`, job: null, mine: true, updated_at: null, ...extra,
})

test('searches match by name, job and Job ID, the recruiter\'s own first', () => {
  const list = [
    s('a', { name: 'SDRs in Mexico', mine: false }),
    s('b', { name: 'Designers', job: { id: 'j1', title: 'Head of Design', job_code: 'VG-7K3P' } }),
    s('c', { name: 'SDRs like Diego' }),
  ]
  assert.deepEqual(filterSearches(list, 'sdr').map((x) => x.id), ['c', 'a'])
  assert.deepEqual(filterSearches(list, 'vg-7k').map((x) => x.id), ['b'])
  assert.deepEqual(filterSearches(list, 'head of').map((x) => x.id), ['b'])
  assert.equal(filterSearches(list, '', 2).length, 2)
  assert.equal(filterSearches(list, 'nobody').length, 0)
})

test('a search\'s line names its job, or that it has none', () => {
  assert.equal(searchLine(s('a', { job: { id: 'j1', title: 'SDR', job_code: 'VG-7K3P' } })), 'SDR \u00b7 VG-7K3P')
  assert.equal(searchLine(s('a')), 'No job')
})

test('a message sends its jobs and its searches apart', () => {
  const tags = [{ id: 'j1', title: 'SDR', job_code: null }, searchTag(s('p1', { name: 'SDRs in Mexico' }))]
  assert.deepEqual(tagIds(tags), { jobIds: ['j1'], searchIds: ['p1'] })
  assert.deepEqual(tagIds([]), { jobIds: [], searchIds: [] })
})

test('a search tag is drawn and kept like a job tag', () => {
  const tag = searchTag(s('p1', { name: 'SDRs in Mexico' }))
  const text = 'More like @SDRs in Mexico please'
  assert.deepEqual(tagsInText(text, [tag]).map((t) => t.id), ['p1'])
  assert.deepEqual(tagSegments(text, [tag]).filter((x) => x.tag).map((x) => x.text), ['@SDRs in Mexico'])
  assert.deepEqual(tagsInText('More like these', [tag]), [])
})
