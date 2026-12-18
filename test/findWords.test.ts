import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checksLine, criteriaLine, foundText } from '../src/lib/find.ts'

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
