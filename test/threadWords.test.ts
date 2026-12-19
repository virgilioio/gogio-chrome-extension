import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  addedToastText,
  alreadyToastText,
  newAddedSteps,
  toastLabel,
  chunkRows,
  rowOutcomeText,
  saveRowOf,
  canSaveRow,
  filterJobs,
  insertTag,
  listCount,
  orderedRows,
  pageContext,
  pageLine,
  pageNowKind,
  pendingNeedsYou,
  placesText,
  rowLine,
  saveLabel,
  searchWords,
  sendCardWords,
  sendCounter,
  stepsOfTurn,
  stripChip,
  suggestions,
  tagQuery,
  tagSegments,
  tagsInText,
  whenText,
  workingLine,
  yesLabel,
  type ListData,
  type Step,
  answerWord,
  planOf,
} from '../src/lib/thread.ts'
import type { CandidateView } from '../src/lib/api.ts'

const candidate = (jobs: CandidateView['jobs']): CandidateView => ({
  id: 'c1', name: 'Priya Raman', email: null, phone: null, linkedin_url: null, title: null, company: null, location: null,
  apollo_collected_at: null, has_provider_id: false, enrichment_status: null, resume: null, can_find_contact_details: false, url: '/candidates/c1', jobs,
})
const job = (over: Partial<CandidateView['jobs'][number]> = {}): CandidateView['jobs'][number] => ({
  association_id: 'a1', job_id: 'j1', job_title: 'Head of Design', job_code: 'VG-7K3P', job_status: 'open', stage_name: 'Screening', status: 'active', fit_score: 78, fit_at: null, fit_state: 'scored', ...over,
})

test('the strip chip says where they are in Gio', () => {
  assert.equal(stripChip('looking', null).text, 'Checking Gio\u2026')
  assert.deepEqual(stripChip('ready', null), { text: 'Not in Gio yet', tone: 'out' })
  assert.equal(stripChip('ready', candidate([])).text, 'In Gio \u00b7 talent pool')
  assert.equal(stripChip('ready', candidate([job()])).text, 'In Gio \u00b7 Head of Design (VG-7K3P) \u00b7 Screening \u00b7 Gio Fit 78')
  assert.equal(stripChip('ready', candidate([job({ fit_state: 'queued', fit_score: null })])).text, 'In Gio \u00b7 Head of Design (VG-7K3P) \u00b7 Screening \u00b7 Gio Fit scoring')
  assert.equal(stripChip('ready', candidate([job({ status: 'rejected' })])).text, 'In Gio \u00b7 Head of Design (VG-7K3P) \u00b7 Rejected \u00b7 Gio Fit 78')
  assert.equal(stripChip('ready', candidate([job(), job({ job_id: 'j2', job_title: 'Designer' })])).text, 'In Gio \u00b7 2 jobs')
})

test('the page in a line and as the server hears it', () => {
  assert.equal(pageNowKind('https://www.linkedin.com/search/results/people/?keywords=designer%20mexico'), 'search')
  assert.equal(pageNowKind('https://www.linkedin.com/feed/'), 'linkedin')
  assert.equal(pageNowKind('https://www.linkedin.com/in/priya/'), 'profile')
  assert.equal(pageNowKind(null), 'none')
  assert.equal(searchWords('https://www.linkedin.com/search/results/people/?keywords=designer%20mexico'), 'designer mexico')
  assert.equal(pageLine('https://www.linkedin.com/search/results/people/?keywords=designer%20mexico', null), 'LinkedIn search \u00b7 designer mexico')
  assert.equal(pageLine('https://www.linkedin.com/feed/', '(3) Feed | LinkedIn'), 'LinkedIn \u00b7 Feed')
  assert.equal(pageLine('https://app.gogio.io/jobs', null), 'Gio ATS')
  assert.equal(pageLine('https://example.com/x', null), 'example.com')
  assert.equal(pageLine(null, null), 'No page open')
  const ctx = pageContext('https://www.linkedin.com/search/results/people/?keywords=cto', 'Search | LinkedIn', null, null)
  assert.deepEqual(ctx, { page_kind: 'search', page_title: 'cto' })
  const prof = pageContext('https://www.linkedin.com/in/priya/', 'Priya | LinkedIn', null, candidate([]))
  assert.deepEqual(prof, { page_kind: 'profile', candidate_id: 'c1', linkedin_url: 'https://www.linkedin.com/in/priya/' })
})

test('@ opens a tag only at a word start and closes on a space-free query', () => {
  assert.deepEqual(tagQuery('Add them to @head', 17), { start: 12, query: 'head' })
  assert.deepEqual(tagQuery('@', 1), { start: 0, query: '' })
  assert.equal(tagQuery('mail me at allan@virgilio', 25), null)
  assert.equal(tagQuery('@head of design\nand more', 24), null)
  assert.equal(tagQuery('no tag here', 11), null)
})

test('the picker filters by title, client or Job ID and the tag goes in place', () => {
  const jobs = [
    { id: 'j1', title: 'Head of Design', job_code: 'VG-7K3P', client: 'Clera', scoring: true },
    { id: 'j2', title: 'Android Engineer', job_code: 'VG-2AB4', client: 'Kavak', scoring: true },
  ]
  assert.deepEqual(filterJobs(jobs, 'kav').map((j) => j.id), ['j2'])
  assert.deepEqual(filterJobs(jobs, '7k3').map((j) => j.id), ['j1'])
  assert.equal(filterJobs(jobs, '').length, 2)
  assert.deepEqual(insertTag('Add them to @head', 12, 17, jobs[0]), { text: 'Add them to @Head of Design ', caret: 28 })
  const tags = [{ id: 'j1', title: 'Head of Design', job_code: 'VG-7K3P' }, { id: 'j2', title: 'Android Engineer', job_code: null }]
  assert.deepEqual(tagsInText('Who fits @Head of Design today?', tags).map((t) => t.id), ['j1'])
})

test('steps group by turn and the folded line counts the work', () => {
  const steps: Step[] = [
    { id: 's1', kind: 'tool', label: 'a', detail: null, state: 'done', at: 't', turn: 1 },
    { id: 's2', kind: 'list', label: 'b', detail: null, state: 'done', at: 't', turn: 1 },
    { id: 's3', kind: 'tool', label: 'c', detail: null, state: 'running', at: 't', turn: 2 },
  ]
  assert.deepEqual(stepsOfTurn(steps, 1).map((s) => s.id), ['s1', 's2'])
  assert.equal(workingLine(stepsOfTurn(steps, 1), false), '1 step')
  assert.equal(workingLine(stepsOfTurn(steps, 2), true), 'c \u00b7 1 step')
  assert.equal(workingLine(stepsOfTurn(steps, 2), true, 'Opening the page\u2026'), 'Opening the page\u2026 \u00b7 1 step')
  assert.equal(workingLine([], true), 'Working')
  const withPlan: Step[] = [...steps, { id: 'p', kind: 'plan', label: 'Search LinkedIn, open the best ten, list them.', detail: null, state: 'done', at: 't', turn: 2 }]
  assert.equal(planOf(withPlan), 'Search LinkedIn, open the best ten, list them.')
  assert.equal(workingLine(stepsOfTurn(withPlan, 2), false), '1 step')
})

test('yes labels and when', () => {
  assert.equal(yesLabel({ kind: 'ask', id: 'q', question: '', detail: null, permission: 'credits', count: 3 }), 'Yes, spend 3 credits')
  assert.equal(yesLabel({ kind: 'ask', id: 'q', question: '', detail: null, permission: 'add', count: 4 }), 'Yes, add 4 more')
  assert.equal(yesLabel({ kind: 'ask', id: 'q', question: '', detail: null, permission: 'none', count: null }), 'Yes')
  assert.equal(yesLabel({ kind: 'ask', id: 'q', question: '', detail: null, permission: 'send', count: 7 }), 'Yes, send 7 without asking')
  assert.equal(yesLabel({ kind: 'ask', id: 'q', question: '', detail: null, permission: 'send', count: 1 }), 'Yes, send it')
  const now = new Date('2026-12-18T20:00:00')
  assert.equal(whenText('2026-12-18T19:58:30', now), '2m ago')
  assert.equal(whenText('2026-12-18T17:00:00', now), '3h ago')
  assert.equal(whenText('2026-12-17T09:00:00', now), 'Yesterday')
  assert.equal(whenText('2026-12-15T09:00:00', now), 'Dec 15')
})

test('list cards: picks first, counts, what can be saved', () => {
  const list: ListData = {
    project_id: 'p1', name: 'Like Priya', url: '/find/p1', counts: { gio: 2, pdl: 1, apollo: 39, total: 42 },
    rows: [
      { key: 'a', name: 'Ana', title: 'Designer', company: 'Kavak', location: 'CDMX', lane: 'gio', candidate_id: 'c9', linkedin_url: null, match_score: 80 },
      { key: 'b', name: 'Luis', title: null, company: null, location: null, lane: 'apollo', candidate_id: null, linkedin_url: null, match_score: null },
      { key: 'c', name: 'Mar', title: 'Lead', company: null, location: 'GDL', lane: 'pdl', candidate_id: null, linkedin_url: 'https://www.linkedin.com/in/mar/', match_score: null },
    ],
    title: 'Top picks', picks: [{ key: 'c', why: 'Fintech lead' }, { key: 'zzz', why: 'gone' }],
  }
  assert.equal(listCount(list), '1 picked of 42 found')
  assert.equal(listCount({ ...list, picks: null }), '3 of 42 found')
  assert.equal(listCount({ ...list, counts: { gio: 0, pdl: 0, apollo: 0, total: 0 } }), 'Nobody found')
  assert.equal(listCount({ ...list, counts: { ...list.counts, outside: 9 }, places: ['United States', 'Canada'] }), '1 picked of 42 found \u00b7 9 outside the US and Canada')
  assert.equal(placesText([]), 'the search\u2019s places')
  assert.equal(placesText(['Mexico']), 'Mexico')
  assert.equal(placesText(['Mexico', 'Colombia', 'Peru']), 'Mexico, Colombia and Peru')
  assert.deepEqual(orderedRows(list).map((r) => `${r.row.key}${r.picked ? '*' : ''}`), ['c*', 'a', 'b'])
  assert.equal(rowLine(list.rows[0]), 'Designer at Kavak \u00b7 CDMX')
  assert.equal(rowLine(list.rows[1]), null)
  assert.equal(canSaveRow(list.rows[0]), true)
  assert.equal(canSaveRow(list.rows[1]), false)
  assert.deepEqual(saveRowOf(list.rows[0]).candidate_id, 'c9')
  assert.deepEqual(saveRowOf(list.rows[2]), { key: list.rows[2].key, name: 'Mar', linkedin_url: 'https://www.linkedin.com/in/mar/', title: 'Lead', company: null, location: list.rows[2].location, candidate_id: null })
  assert.deepEqual(chunkRows([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), [[1, 2, 3, 4, 5, 6, 7, 8], [9, 10]])
  assert.deepEqual(chunkRows([]), [])
  const o = { key: 'k', name: 'Ana', browsed: true, error: null }
  assert.equal(rowOutcomeText({ ...o, status: 'saved', resume: 'stored' }), 'Saved \u00b7 resume from LinkedIn')
  assert.equal(rowOutcomeText({ ...o, status: 'already', resume: 'kept' }), 'Already there')
  assert.equal(rowOutcomeText({ ...o, status: 'saved', resume: 'none' }), 'Saved \u00b7 no resume')
  assert.equal(rowOutcomeText({ ...o, status: 'failed', resume: null }), 'Could not be saved')
  assert.equal(saveLabel(3), 'Save 3 to\u2026')
})

test('suggestions follow the situation', () => {
  const person = { name: 'Priya Raman' } as unknown as Parameters<typeof suggestions>[0]['person']
  assert.deepEqual(suggestions({ onProfile: true, person, candidate: null }), ['Is Priya a fit for any of my jobs?', 'Add Priya to the right job', 'Draft a connection note to Priya'])
  assert.equal(suggestions({ onProfile: true, person, candidate: candidate([job()]) })[0], "Check Priya's Gio Fit and suggest the next step")
  assert.equal(suggestions({ onProfile: true, person, candidate: candidate([]) })[0], 'Add Priya to the right job')
  assert.equal(suggestions({ onProfile: false, person: null, candidate: null }).length, 3)
})

test('tags are split out of the text, longest title first, at word starts only', () => {
  const tags = [{ id: 'j1', title: 'Senior Android' }, { id: 'j2', title: 'Senior Android Engineer' }]
  assert.deepEqual(tagSegments('Five for @Senior Android Engineer please', tags), [
    { text: 'Five for ', tag: false },
    { text: '@Senior Android Engineer', tag: true },
    { text: ' please', tag: false },
  ])
  assert.deepEqual(tagSegments('@Senior Android\nnext', tags), [{ text: '@Senior Android', tag: true }, { text: '\nnext', tag: false }])
  assert.deepEqual(tagSegments('mail@Senior Android', tags), [{ text: 'mail@Senior Android', tag: false }])
  assert.deepEqual(tagSegments('plain', []), [{ text: 'plain', tag: false }])
  assert.deepEqual(tagSegments('', tags), [])
})

test('the send card: words, counter and who needs you', () => {
  const connect = { kind: 'send' as const, id: 's1', action: 'connect' as const, person_name: 'Priya Raman', linkedin_url: 'https://www.linkedin.com/in/priya', text: 'Hi Priya', max: 200 }
  assert.deepEqual(sendCardWords(connect), { title: 'Connection request to Priya Raman', button: 'Send request', hint: 'Your LinkedIn takes 200 characters in a note.', placeholder: 'Your note' })
  assert.equal(sendCardWords({ ...connect, max: 300, version: 'Version C \u00b7 Link to the market' }).hint, 'Version C \u00b7 Link to the market')
  assert.deepEqual(sendCounter('x'.repeat(268), 300), { text: '268 / 300', over: false })
  const message = { ...connect, action: 'message' as const, person_name: null, max: 1900 }
  assert.equal(sendCardWords(message).title, 'Message to this person')
  assert.equal(sendCardWords(message).button, 'Send message')
  assert.deepEqual(sendCounter('Hi Priya', 200), { text: '8 / 200', over: false })
  assert.deepEqual(sendCounter('x'.repeat(201), 200), { text: '201 / 200', over: true })
  assert.equal(pendingNeedsYou(connect), true)
  assert.equal(pendingNeedsYou({ kind: 'ask', id: 'q', question: 'Spend?', detail: null, permission: 'credits', count: 1 }), true)
  assert.equal(pendingNeedsYou({ kind: 'browser', calls: [] }), false)
  assert.equal(pendingNeedsYou(null), false)
})

test('a choice answers with the row picked; a list read off LinkedIn says so', () => {
  const q = { kind: 'ask' as const, id: 'a', question: 'Which job?', detail: null, permission: 'none' as const, count: null, options: [{ label: 'Senior Designer', detail: null, value: 'j1', recommended: true }] }
  assert.equal(answerWord(q, true, 0), 'Chose: Senior Designer')
  assert.equal(answerWord({ ...q, options: null }, true, null), 'Yes')
  const list = { project_id: 'page_1', name: 'x', url: 'https://www.linkedin.com/search/results/people/', counts: { gio: 0, pdl: 0, apollo: 0, total: 3 }, rows: [], title: null, picks: [{ key: 'p1', why: 'y' }], source: 'page' as const }
  assert.equal(listCount(list), '3 people from LinkedIn \u00b7 1 picked')
})

test('the added toast: words, the job name, and only new saves', () => {
  assert.equal(addedToastText(1, ['Ana Torres'], 'Senior Android Engineer'), 'Ana Torres added to Gio ATS \u00b7 Senior Android Engineer')
  assert.equal(addedToastText(3, ['Ana', 'Luis', 'Diego'], 'Senior Android Engineer'), '3 added to Gio ATS \u00b7 Senior Android Engineer')
  assert.equal(addedToastText(1, [], 'Talent pool'), '1 added to Gio ATS \u00b7 Talent pool')
  assert.equal(alreadyToastText('Head of Design'), 'Already in Gio ATS \u00b7 Head of Design')
  assert.equal(toastLabel({ kind: 'job' }, 'Head of Design \u00b7 Screening'), 'Head of Design')
  assert.equal(toastLabel({ kind: 'pool' }, 'the talent pool'), 'Talent pool')
  const step = (id: string, extra: Record<string, unknown>) => ({ id, kind: 'tool' as const, label: 'x', detail: null, state: 'done' as const, at: 't', turn: 1, ...extra })
  const steps = [
    step('a', { added: { count: 2, names: ['A', 'B'], label: 'Job', job_id: 'j' } }),
    step('b', {}),
    step('c', { added: { count: 1, names: ['C'], label: 'Talent pool', job_id: null } }),
    step('d', { state: 'running', added: { count: 1, names: ['D'], label: 'Job', job_id: 'j' } }),
  ]
  assert.deepEqual(newAddedSteps(steps, new Set(['a'])).map((s) => s.id), ['c'])
})
