import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pageKind } from '../src/sidepanel/useActivePage.ts'

test('LinkedIn profiles and the rest of LinkedIn', () => {
  assert.equal(pageKind('https://www.linkedin.com/in/priya-raman/'), 'linkedin_profile')
  assert.equal(pageKind('https://www.linkedin.com/in/priya-raman/overlay/contact-info/'), 'linkedin_profile')
  assert.equal(pageKind('https://linkedin.com/in/x'), 'linkedin_profile')
  assert.equal(pageKind('https://www.linkedin.com/search/results/people/?keywords=x'), 'linkedin_other')
  assert.equal(pageKind('https://www.linkedin.com/feed/'), 'linkedin_other')
})

test('Gio, other sites, no tab', () => {
  assert.equal(pageKind('https://app.gogio.io/jobs'), 'gio')
  assert.equal(pageKind('https://example.com/in/x'), 'other')
  assert.equal(pageKind(null), 'none')
  assert.equal(pageKind('chrome://extensions'), 'other')
})
