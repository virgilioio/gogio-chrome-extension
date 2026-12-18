import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AGENT_EXAMPLES, agentStarters, runContext, statusText, turnsText, unfinished, yesLabel, type RunView } from '../src/lib/agent.ts'
import type { CandidateView, LinkedinPerson } from '../src/lib/api.ts'

const person = { name: 'Priya Raman', linkedin_url: 'https://www.linkedin.com/in/priya/' } as LinkedinPerson
const candidate = { id: 'c1', name: 'Priya Raman', jobs: [] } as unknown as CandidateView
const run = (over: Partial<RunView>): RunView => ({
  id: 'r1', goal: 'g', status: 'running', steps: [], pending: null, report: null, error: null,
  usage: { turns: 3, tokens: 1200, adds: 0, lookups: 0 }, created_at: 't', finished_at: null, ...over,
})

test('starters follow what Gio knows about the person', () => {
  assert.deepEqual(agentStarters(null, person), ['Add Priya to the right job', 'Build a shortlist of five people like Priya', 'Add Priya to the talent pool'])
  assert.equal(agentStarters(candidate, person)[0], 'Add Priya to the right job')
  assert.equal(agentStarters(candidate, person)[2], "Find Priya's contact details")
  const inJob = { ...candidate, jobs: [{ job_id: 'j1' }] } as unknown as CandidateView
  assert.equal(agentStarters(inJob, null)[0], "Check Priya's Gio Fit and suggest the next step")
  assert.equal(agentStarters(null, null)[0], 'Add them to the right job')
  assert.equal(AGENT_EXAMPLES.length, 3)
})

test('the run starts from the profile, the candidate and the page', () => {
  assert.deepEqual(runContext(person, candidate, 'https://www.linkedin.com/in/priya/'), { person, candidate_id: 'c1', linkedin_url: 'https://www.linkedin.com/in/priya/', page: 'profile' })
  assert.deepEqual(runContext(null, null, null), { page: 'other' })
})

test('status and usage lines', () => {
  assert.equal(statusText(run({ status: 'running' })), 'Gio is working…')
  assert.equal(statusText(run({ status: 'waiting' })), 'Gio has a question for you.')
  assert.equal(statusText(run({ status: 'done', usage: { turns: 4, tokens: 1, adds: 2, lookups: 1 } })), 'Done · 2 added · 1 lookup · 4 steps')
  assert.equal(statusText(run({ status: 'failed', error: null })), 'Gio could not finish.')
  assert.equal(statusText(run({ status: 'failed', error: 'Gio could not help with this goal.' })), 'Gio could not help with this goal.')
  assert.equal(turnsText(run({ usage: { turns: 1, tokens: 0, adds: 0, lookups: 0 } })), '1 step')
})

test('the yes button says what it allows', () => {
  assert.equal(yesLabel({ id: 'q', question: '', detail: null, permission: 'credits', count: 3 }), 'Yes, spend 3 credits')
  assert.equal(yesLabel({ id: 'q', question: '', detail: null, permission: 'credits', count: 1 }), 'Yes, spend credits')
  assert.equal(yesLabel({ id: 'q', question: '', detail: null, permission: 'add', count: 4 }), 'Yes, add 4 more')
  assert.equal(yesLabel({ id: 'q', question: '', detail: null, permission: 'none', count: null }), 'Yes')
})

test('an unfinished run comes back on open', () => {
  assert.equal(unfinished([run({ status: 'done' }), run({ id: 'r2', status: 'waiting' })])?.id, 'r2')
  assert.equal(unfinished([run({ status: 'stopped' })]), null)
})
