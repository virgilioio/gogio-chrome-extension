import { test } from 'node:test'
import assert from 'node:assert/strict'
import { profileKey } from '../src/lib/pageText.ts'
import { fitLabel, lookupState, lookupErrorText, foundList, roleLine } from '../src/lib/api.ts'

test('profileKey names one profile whatever the address', () => {
  assert.equal(profileKey('https://www.linkedin.com/in/priya-raman/'), 'https://www.linkedin.com/in/priya-raman/')
  assert.equal(profileKey('https://www.linkedin.com/in/priya-raman/overlay/contact-info/?x=1'), 'https://www.linkedin.com/in/priya-raman/')
  assert.equal(profileKey('https://mx.linkedin.com/in/priya-raman'), 'https://www.linkedin.com/in/priya-raman/')
  assert.equal(profileKey('https://www.linkedin.com/feed/'), null)
  assert.equal(profileKey(null), null)
})

test('fit bands are the ATS bands', () => {
  assert.equal(fitLabel(80), 'Excellent fit')
  assert.equal(fitLabel(65), 'Strong fit')
  assert.equal(fitLabel(50), 'Good fit')
  assert.equal(fitLabel(40), 'Fair fit')
  assert.equal(fitLabel(10), 'Lower fit')
})

test('the contact lookup offers details, then the phone, then nothing', () => {
  assert.equal(lookupState({ apollo_collected_at: null, linkedin_url: 'x', phone: null, has_provider_id: false }), 'details')
  assert.equal(lookupState({ apollo_collected_at: '2026-12-01', linkedin_url: 'x', phone: null, has_provider_id: false }), 'phone')
  assert.equal(lookupState({ apollo_collected_at: '2026-12-01', linkedin_url: 'x', phone: '+52 1', has_provider_id: false }), null)
  assert.equal(lookupState({ apollo_collected_at: null, linkedin_url: null, phone: null, has_provider_id: false }), null)
})

test('words for the lookup', () => {
  assert.equal(lookupErrorText({ error_code: 'CREDITS_EXHAUSTED', cycle_end: '2026-12-19T00:00:00Z' }), 'No credits left until Dec 19')
  assert.equal(lookupErrorText({ error_code: 'FAILED' }), 'Couldn\u2019t find contact details')
  assert.equal(foundList({ email: true, title: true, work_history: true }), 'an email, a title and work history')
  assert.equal(foundList({}), null)
  assert.equal(roleLine('Head of Design', 'Clera'), 'Head of Design at Clera')
  assert.equal(roleLine(null, 'Clera'), 'Clera')
})
