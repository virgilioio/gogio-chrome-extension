import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checksLine, criteriaLine, foundText } from '../src/lib/find.ts'
import { askPresets, readLine } from '../src/lib/ask.ts'

test('what a search found, never naming the provider', () => {
  assert.equal(foundText({ gio: 2, pdl: 1, apollo: 40, total: 43 }), '43 people: 2 already in Gio, 1 new from LinkedIn data and 40 new.')
  assert.equal(foundText({ gio: 0, pdl: 0, apollo: 1, total: 1 }), '1 person: 1 new.')
  assert.equal(foundText({ gio: 0, pdl: 0, apollo: 0, total: 0 }), 'Nobody matched yet.')
})

test('the criteria in one line', () => {
  assert.equal(
    criteriaLine({ title_keywords: ['Senior Product Designer', 'Product Designer', 'UX Designer'], locations: ['Mexico'], seniorities: ['c_suite'], keywords: ['Figma'] }),
    'Senior Product Designer / Product Designer \u00b7 Mexico \u00b7 c suite \u00b7 Figma',
  )
})

test('an Apollo preview says what was checked', () => {
  assert.equal(checksLine({ title: 'yes', place: 'apollo', seniority: null, skills: 'later', company: null }), 'Title matches \u00b7 place filtered \u00b7 skills checked once added')
  assert.equal(checksLine(null), null)
})

test('ready questions follow the situation', () => {
  const person = { name: 'Priya Raman' } as Parameters<typeof askPresets>[1]
  assert.deepEqual(askPresets(null, person), ['Which of my open jobs fit them?', "Summarise Priya's profile in three lines", "What's missing from this profile?"])
  const candidate = {
    jobs: [
      { job_title: 'Old job', fit_score: 90, status: 'rejected' },
      { job_title: 'Senior Designer', fit_score: 72, status: 'active' },
    ],
  } as unknown as Parameters<typeof askPresets>[0]
  assert.equal(askPresets(candidate, person)[0], 'Why 72 for Senior Designer?')
  assert.equal(readLine({ profile: true, in_gio: true, dossiers: 1, open_jobs: 3 }), 'Gio read the profile, 1 Gio Fit dossier, 3 open jobs.')
  assert.equal(readLine({ profile: true, in_gio: true, dossiers: 0, open_jobs: 1 }), 'Gio read the profile, their Gio record, 1 open job.')
})
