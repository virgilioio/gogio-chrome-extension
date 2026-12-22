import { test } from 'node:test'
import assert from 'node:assert/strict'
import { QUEUE_MAX, composerPlaceholder, queueAdd, queueAfterTaken, queueMove, queuePayload, queuedTurns, type QueuedItem, type RunView } from '../src/lib/thread.ts'

const item = (id: string, text = `msg ${id}`, jobs: QueuedItem['jobs'] = []): QueuedItem => ({ id, text, jobs, at: '2026-12-22T15:49:00Z', context: {} })
const run = (status: RunView['status'], pending: RunView['pending'] = null) => ({ id: 'r1', status, pending, turns: [], steps: [] }) as unknown as RunView

test('the queue holds five messages at most, in order', () => {
  let q: QueuedItem[] = []
  for (let i = 0; i < QUEUE_MAX; i++) q = queueAdd(q, item(String(i)))!
  assert.equal(q.length, 5)
  assert.equal(queueAdd(q, item('x')), null)
  assert.deepEqual(q.map((x) => x.id), ['0', '1', '2', '3', '4'])
})

test('a message goes with its tagged jobs and searches', () => {
  const q = [item('a', 'Not Australia', [{ id: 'job-1', title: 'SDR', job_code: 'VG-JRZ6' }, { id: 's-1', title: 'EOR SDRs', job_code: null, kind: 'search' }])]
  assert.deepEqual(queuePayload(q), [{ text: 'Not Australia', jobs: ['job-1'], searches: ['s-1'] }])
})

test('only what the server took leaves the queue; one written meanwhile stays', () => {
  const q = [item('a'), item('b'), item('c')]
  assert.deepEqual(queueAfterTaken(q, ['a', 'b'], 2).map((x) => x.id), ['c'])
  assert.deepEqual(queueAfterTaken(q, ['a', 'b'], 1).map((x) => x.id), ['b', 'c'])
  assert.equal(queueAfterTaken(q, ['a'], 0), q)
})

test('the queue goes at the next step while Gio works, as a message once it stopped, and waits for a card', () => {
  assert.equal(queueMove(run('running'), true), 'step')
  assert.equal(queueMove(run('waiting', { kind: 'browser', calls: [] } as never), true), 'step')
  assert.equal(queueMove(run('waiting', { kind: 'ask', id: 'q', question: 'Which job?' } as never), false), 'hold')
  assert.equal(queueMove(run('stopped'), false), 'message')
  assert.equal(queueMove(run('done'), false), 'message')
  assert.equal(queueMove(run('stopped'), true), 'hold')
  assert.equal(queueMove(null, false), 'hold')
})

test('sent messages show as turns at once', () => {
  const turns = queuedTurns([{ n: 1, text: 'first', jobs: [], at: 'x', reply: 'ok' }], [item('a', 'second'), item('b', 'third')])
  assert.deepEqual(turns.map((t) => [t.n, t.text, t.reply]), [[1, 'first', 'ok'], [2, 'second', null], [3, 'third', null]])
})

test('the box says a message waits for the next step while Gio works', () => {
  assert.equal(composerPlaceholder(true, false, 'Priya', true), 'Write to Gio \u00b7 it reads this at its next step')
  assert.equal(composerPlaceholder(false, true, null, false), 'Answer, or say something else\u2026')
  assert.equal(composerPlaceholder(false, false, 'Priya', true), 'Ask Gio about Priya, or @ a job\u2026')
})
