// A whole LinkedIn search in one step, in Gio's background tab (1.3.5, 2026-12-19).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { OPENS_PER_THREAD, collectProgressText, mergePeople, profileAddress, resultDetails, resultName, searchPageUrl, type CollectedPerson } from '../src/lib/browser.ts'
import { RESUME_WINDOW_MS, resumeOnOpen, type ThreadSummary } from '../src/lib/thread.ts'

test('turns a people search to page n, and refuses anything else', () => {
  assert.equal(searchPageUrl('https://www.linkedin.com/search/results/people/?keywords=sdr', 3), 'https://www.linkedin.com/search/results/people/?keywords=sdr&page=3')
  assert.equal(searchPageUrl('https://www.linkedin.com/search/results/people/?keywords=sdr&page=4', 1), 'https://www.linkedin.com/search/results/people/?keywords=sdr')
  assert.equal(searchPageUrl('https://www.linkedin.com/search/results/companies/?keywords=x', 2), null)
  assert.equal(searchPageUrl('https://evil.com/search/results/people/', 2), null)
  assert.equal(searchPageUrl('nope', 2), null)
})

test('cleans profile addresses and leaves out search links and your own', () => {
  assert.equal(profileAddress('/in/ana-torres-123/?miniProfileUrn=urn'), 'https://www.linkedin.com/in/ana-torres-123')
  assert.equal(profileAddress('https://mx.linkedin.com/in/luis'), 'https://www.linkedin.com/in/luis')
  assert.equal(profileAddress('/in/me/'), null)
  assert.equal(profileAddress('/search/results/people/?facetConnectionOf=x'), null)
  assert.equal(profileAddress(null), null)
})

test('reads a result name without the degree, the "View profile" words or a hidden member', () => {
  assert.equal(resultName('Ana Torres'), 'Ana Torres')
  assert.equal(resultName('Ana Torres • 2nd'), 'Ana Torres')
  assert.equal(resultName('View Ana Torres’s profile'), 'Ana Torres')
  assert.equal(resultName('Ver el perfil de Ana Torres'), 'Ana Torres')
  assert.equal(resultName('LinkedIn Member'), null)
  assert.equal(resultName('  '), null)
})

test('takes the headline, place and LinkedIn\'s line under a result, without buttons or mutual connections', () => {
  const lines = ['Ana Torres', 'View Ana Torres’s profile', '• 2nd', '2nd degree connection', 'SDR at Kavak | Outbound, SaaS', 'Mexico City, Mexico', 'Current: Sales Development Representative at Kavak', 'Juan Pérez and 3 other mutual connections', 'Connect']
  assert.deepEqual(resultDetails('Ana Torres', lines), { title: 'SDR at Kavak | Outbound, SaaS', location: 'Mexico City, Mexico', snippet: 'Current: Sales Development Representative at Kavak' })
  assert.deepEqual(resultDetails('Luis', ['Luis', 'Account Executive', 'Guadalajara', 'Mensaje']), { title: 'Account Executive', location: 'Guadalajara', snippet: null })
  assert.deepEqual(resultDetails('X', []), { title: null, location: null, snippet: null })
})

test('merges pages without repeats, up to 50', () => {
  const p = (i: number): CollectedPerson => ({ name: `P${i}`, linkedin_url: `https://www.linkedin.com/in/p${i}`, title: null, location: null, snippet: null })
  const first = mergePeople([], [p(1), p(2)])
  const both = mergePeople(first, [p(2), p(3)])
  assert.deepEqual(both.map((x) => x.name), ['P1', 'P2', 'P3'])
  const many = mergePeople([], Array.from({ length: 70 }, (_, i) => p(i)))
  assert.equal(many.length, 50)
})

test('says where the collect is, in the panel\'s progress line', () => {
  assert.equal(collectProgressText(2, 3, 14), 'Reading page 2 of 3 of the search in the background \u00b7 14 people so far')
  assert.equal(collectProgressText(1, 1, 0), 'Reading the search in the background')
  assert.equal(collectProgressText(1, 3, 1), 'Reading page 1 of 3 of the search in the background \u00b7 1 person so far')
})

test('opens 60 profiles a conversation, like the server', () => {
  assert.equal(OPENS_PER_THREAD, 60)
})

test('the panel opens on a new conversation unless Gio is in the middle of one', () => {
  const now = Date.parse('2026-12-19T12:00:00Z')
  const t = (id: string, status: ThreadSummary['status'], minutesAgo: number): ThreadSummary => ({ id, title: id, status, messages: 1, created_at: new Date(now - minutesAgo * 60_000).toISOString(), updated_at: new Date(now - minutesAgo * 60_000).toISOString() })
  assert.equal(resumeOnOpen([t('done', 'done', 1)], now), null)
  assert.equal(resumeOnOpen([t('old', 'running', 60)], now), null)
  assert.equal(resumeOnOpen([t('live', 'running', 3), t('done', 'done', 1)], now), 'live')
  assert.equal(resumeOnOpen([t('asks', 'waiting', 10)], now), 'asks')
  assert.equal(resumeOnOpen([], now), null)
  assert.equal(RESUME_WINDOW_MS, 15 * 60_000)
})
