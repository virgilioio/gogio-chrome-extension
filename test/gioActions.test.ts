import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  actionSteps,
  interviewWarning,
  morningLabel,
  pageContext,
  pendingNeedsYou,
  rejectAnswer,
  rejectButton,
  rejectEmailHint,
  rejectEmailOptions,
  rejectTitle,
  undoHint,
  type PendingReject,
  type Step,
} from '../src/lib/thread.ts'

const card: PendingReject = {
  kind: 'reject',
  id: 'r1',
  job_id: 'j1',
  job_title: 'Head of Sales',
  people: [
    { candidate_id: 'a', name: 'Priya Raman', email: 'p@x.com', stage_name: 'Screen', upcoming_interviews: 1 },
    { candidate_id: 'b', name: 'Leo Ortiz', email: null, stage_name: 'Screen', upcoming_interviews: 0 },
  ],
  skipped: [{ name: 'Ana Ruiz', why: 'already rejected' }],
  reasons: [{ id: 'rs1', name: 'Not enough experience' }],
  templates: [{ id: 't1', name: 'General', subject: 'Your application', reason_id: null }],
  reason_id: 'rs1',
  template_id: 't1',
  email: 'morning',
  note: null,
  sender: 'allan@virgilio.tech',
  morning_at: '2026-12-22T15:00:00Z',
}

test('the reject card waits on you and names the count', () => {
  assert.equal(pendingNeedsYou(card), true)
  assert.equal(rejectTitle(card, 2), 'Reject 2 people')
  assert.equal(rejectTitle(card, 1), 'Reject 1 person')
  assert.equal(rejectTitle({ ...card, people: [card.people[0]] }, 1), 'Reject Priya Raman')
  assert.equal(rejectButton(2), 'Reject 2')
})

test('email choices: no sender or templates leaves only Don\'t email', () => {
  assert.deepEqual(rejectEmailOptions(card).map((o) => o.disabled), [false, false, false])
  assert.deepEqual(rejectEmailOptions({ ...card, sender: null }).map((o) => [o.value, o.disabled]), [['soon', true], ['morning', true], ['none', false]])
  assert.equal(rejectEmailHint({ ...card, sender: null }, 'none', []), 'No email: nobody on this job has Gmail connected to send it.')
  assert.equal(rejectEmailHint(card, 'soon', card.people), "In 2 minutes \u00b7 from allan@virgilio.tech \u00b7 1 has no email address and won't be emailed")
  assert.match(rejectEmailHint(card, 'morning', [card.people[0]]), /^(Today|Tomorrow) at \d{1,2} (AM|PM) \u00b7 from allan@virgilio\.tech$/)
  assert.match(rejectEmailOptions(card)[1].label, /^\d{1,2} (AM|PM)$/)
  assert.equal(rejectEmailHint(card, 'none', card.people), 'They won\u2019t be told by email.')
})

test('the morning time reads as a day and a time', () => {
  const now = new Date('2026-12-21T20:00:00Z')
  assert.match(morningLabel('2026-12-22T15:00:00Z', now), /^(Today|Tomorrow) \d{1,2} (AM|PM)$/)
  assert.equal(morningLabel(null), 'Tomorrow 9 AM')
})

test('Undo won\'t bring interviews back, and the card says so', () => {
  assert.equal(interviewWarning(card.people), '1 upcoming interview will be cancelled. Undo won\u2019t bring it back.')
  assert.equal(interviewWarning([card.people[1]]), null)
})

test('Reject sends only what the card offered', () => {
  assert.deepEqual(rejectAnswer(card, [], 'rs1', 't1', 'soon', ''), { ok: false, why: 'Tick at least one person.' })
  assert.deepEqual(rejectAnswer(card, ['a'], null, 't1', 'soon', ''), { ok: false, why: 'Pick a reason.' })
  assert.deepEqual(rejectAnswer(card, ['a'], 'rs1', null, 'soon', ''), { ok: false, why: 'Pick the email, or choose not to email.' })
  assert.deepEqual(rejectAnswer(card, ['a', 'zzz'], 'rs1', 't1', 'soon', ' Thanks '), { ok: true, answer: { candidate_ids: ['a'], reason_id: 'rs1', template_id: 't1', email: 'soon', note: 'Thanks' } })
  assert.deepEqual(rejectAnswer(card, ['a'], 'rs1', 't1', 'none', ''), { ok: true, answer: { candidate_ids: ['a'], reason_id: 'rs1', template_id: null, email: 'none', note: null } })
  const noSender = rejectAnswer({ ...card, sender: null }, ['a'], 'rs1', null, 'soon', '')
  assert.equal(noSender.ok && noSender.answer.email, 'none')
})

test('steps that changed Gio ATS show with Undo, and say what Undo does', () => {
  const base: Omit<Step, 'id' | 'state'> = { kind: 'tool', label: 'x', detail: null, at: '', turn: 1 }
  const steps: Step[] = [
    { ...base, id: '1', state: 'done', undo: { kind: 'move', job_id: 'j', items: [{ candidate_id: 'a', name: 'Priya' }] } },
    { ...base, id: '2', state: 'done' },
    { ...base, id: '3', state: 'running', undo: { kind: 'comment', ids: ['c'] } },
  ]
  assert.deepEqual(actionSteps(steps).map((s) => s.id), ['1'])
  assert.equal(undoHint({ kind: 'move', job_id: 'j', items: [{ candidate_id: 'a', name: 'Priya' }] }), 'Move Priya back')
  assert.equal(undoHint({ kind: 'reject', job_id: 'j', items: [{ candidate_id: 'a', name: 'P' }, { candidate_id: 'b', name: 'L' }] }), 'Restore 2 people and cancel the emails')
  assert.equal(undoHint({ kind: 'tag', tag_id: 't', tag: 'Strong', candidate_ids: ['a'] }), 'Take the Strong tag off')
})

test('a Gio ATS page sends its address so Gio knows the job and candidate', () => {
  assert.deepEqual(pageContext('https://app.gogio.io/jobs/abc/candidates/def', 'Gio', null, null), { page_kind: 'gio', page_title: 'Gio', page_url: 'https://app.gogio.io/jobs/abc/candidates/def' })
})
