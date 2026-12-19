import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  needsBrowse,
  personForSave,
  saveProgressText,
  saveSummaryText,
  commonMiss,
  type SaveOutcome,
  SAVE_PDF_WORDS,
  sameLabel,
  adoptsTab,
  cutText,
  gioChangesData,
  browserProgress,
  elementLabel,
  isCheckpoint,
  isFilterAction,
  isSearchField,
  isWriteLabel,
  openableUrl,
  pageKindOf,
  pauseFor,
  pauseKindFor,
  roleOf,
  workTabLine,
  type BrowserCall,
} from '../src/lib/browser.ts'
import { rowOutcomeText } from '../src/lib/thread.ts'

const call = (name: BrowserCall['name'], input: Record<string, unknown> = {}): BrowserCall => ({ id: 'c1', name, input })

test('only LinkedIn and Gio open, over https, without the hash', () => {
  assert.equal(openableUrl('https://www.linkedin.com/in/priya#top'), 'https://www.linkedin.com/in/priya')
  assert.equal(openableUrl('https://linkedin.com/search/results/people/?keywords=designer'), 'https://linkedin.com/search/results/people/?keywords=designer')
  assert.equal(openableUrl('https://mx.linkedin.com/in/priya'), 'https://mx.linkedin.com/in/priya')
  assert.equal(openableUrl('https://app.gogio.io/jobs/j1'), 'https://app.gogio.io/jobs/j1')
  assert.equal(openableUrl('http://www.linkedin.com/in/priya'), null)
  assert.equal(openableUrl('https://evil-linkedin.com/in/priya'), null)
  assert.equal(openableUrl('https://www.google.com'), null)
  assert.equal(openableUrl(42), null)
  assert.equal(openableUrl('not a url'), null)
})

test('page kinds', () => {
  assert.equal(pageKindOf('https://www.linkedin.com/in/priya/'), 'profile')
  assert.equal(pageKindOf('https://www.linkedin.com/talent/hire/123/profile/abc'), 'recruiter')
  assert.equal(pageKindOf('https://www.linkedin.com/search/results/people/?keywords=x'), 'search')
  assert.equal(pageKindOf('https://www.linkedin.com/feed/'), 'linkedin')
  assert.equal(pageKindOf('https://app.gogio.io/candidates'), 'gio')
  assert.equal(pageKindOf('https://example.com'), 'other')
  assert.equal(pageKindOf(null), 'other')
})

test('labels that write to someone are refused to the generic click', () => {
  for (const label of ['Connect', 'Message', 'Send', 'Send invitation', 'Follow', 'Like', 'Comment', 'Repost', 'Invite Priya to connect', 'Conectar', 'Enviar mensaje', 'Seguir', 'Pending', 'More actions, send InMail']) {
    assert.equal(isWriteLabel(label), true, label)
  }
  for (const label of ['Show all 24 messages', 'See more', 'Experience', 'Priya Raman', 'Contact info', 'Messaging', 'View full profile', 'About', 'Skills', '']) {
    assert.equal(isWriteLabel(label), false, label)
  }
  assert.equal(isWriteLabel('Show more and connect'), true)
})

test('a checkpoint is noticed from the address, the title or the words', () => {
  assert.equal(isCheckpoint('https://www.linkedin.com/checkpoint/challenge/x', 'LinkedIn', ''), true)
  assert.equal(isCheckpoint('https://www.linkedin.com/authwall?trk=x', '', ''), true)
  assert.equal(isCheckpoint('https://www.linkedin.com/in/priya', 'Security Verification | LinkedIn', ''), true)
  assert.equal(isCheckpoint('https://www.linkedin.com/in/priya', 'Priya Raman | LinkedIn', "We noticed some unusual activity. Let's do a quick security check."), true)
  assert.equal(isCheckpoint('https://www.linkedin.com/in/priya', 'Priya Raman | LinkedIn', 'Head of Design at Acme'), false)
})

test('a human pace: longer before a profile, one scroll at a time', () => {
  assert.equal(pauseFor('action', 0), 1500)
  assert.ok(pauseFor('action', 0.999) <= 4000 && pauseFor('action', 0.999) > 3900)
  assert.equal(pauseFor('profile', 0), 6000)
  assert.ok(pauseFor('profile', 0.999) <= 10000 && pauseFor('profile', 0.999) > 9900)
  assert.equal(pauseFor('scroll', 0.5), 1350)
  assert.equal(pauseFor('type', 0.5), 1000)
  assert.ok(pauseFor('action') >= 1500 && pauseFor('action') <= 4000)
  assert.equal(pauseKindFor(call('open_page'), true), 'profile')
  assert.equal(pauseKindFor(call('open_page'), false), 'action')
  assert.equal(pauseKindFor(call('scroll'), false), 'scroll')
  assert.equal(pauseKindFor(call('type_text'), false), 'type')
  assert.equal(pauseKindFor(call('click'), false), 'action')
  assert.equal(pauseKindFor(call('send_connection'), false), 'action')
})

test('roles and labels the model reads', () => {
  assert.equal(roleOf('a', null, null, false), 'link')
  assert.equal(roleOf('button', null, null, false), 'button')
  assert.equal(roleOf('input', 'search', null, false), 'searchbox')
  assert.equal(roleOf('input', 'text', null, false), 'textbox')
  assert.equal(roleOf('div', null, 'combobox', false), 'combobox')
  assert.equal(roleOf('div', null, null, true), 'textbox')
  assert.equal(roleOf('div', null, null, false), 'element')
  assert.equal(elementLabel({ aria: ' Search ', text: 'x' }), 'Search')
  assert.equal(elementLabel({ aria: '', text: '  Priya   Raman ' }), 'Priya Raman')
  assert.equal(elementLabel({ placeholder: 'Search by title' }), 'Search by title')
  assert.equal(elementLabel({ text: 'a'.repeat(100) }).length, 80)
  assert.equal(elementLabel({}), '')
})

test('typing goes only into search boxes', () => {
  assert.equal(isSearchField({ role: 'searchbox' }), true)
  assert.equal(isSearchField({ role: 'combobox' }), true)
  assert.equal(isSearchField({ role: 'textbox', type: 'search' }), true)
  assert.equal(isSearchField({ role: 'textbox', placeholder: 'Search by title, skill or company' }), true)
  assert.equal(isSearchField({ role: 'textbox', aria: 'Buscar' }), true)
  assert.equal(isSearchField({ role: 'textbox', inSearchForm: true }), true)
  assert.equal(isSearchField({ role: 'textbox', placeholder: 'Add a note' }), false)
  assert.equal(isSearchField({ role: 'textbox', aria: 'Write a message' }), false)
  assert.equal(isSearchField({ role: 'button', placeholder: 'search' }), false)
})

test('progress words and the working-tab line', () => {
  assert.equal(browserProgress(call('open_page'), 'pause'), 'Pausing, as a person would\u2026')
  assert.equal(browserProgress(call('open_page'), 'run'), 'Opening the page\u2026')
  assert.equal(browserProgress(call('click'), 'run'), 'Clicking\u2026')
  assert.equal(browserProgress(call('send_connection'), 'run'), 'Sending the connection request\u2026')
  assert.equal(browserProgress(call('read_page'), 'read'), 'Reading the page\u2026')
  assert.equal(workTabLine(null, false), null)
  assert.equal(workTabLine({ title: 'Priya', url: 'https://www.linkedin.com/in/priya' }, true), null)
  assert.equal(workTabLine({ title: 'Priya', url: 'https://www.linkedin.com/in/priya' }, false), 'Gio is working in another tab on LinkedIn')
  assert.equal(workTabLine({ title: null, url: 'https://www.linkedin.com/talent/search' }, false), 'Gio is working in another tab on LinkedIn Recruiter')
  assert.equal(workTabLine({ title: null, url: 'https://app.gogio.io/jobs' }, false), 'Gio is working in another tab on Gio ATS')
})

test('Gio works in the tab you are on when it is LinkedIn, Gio ATS or empty', () => {
  assert.equal(adoptsTab('https://www.linkedin.com/in/priya'), true)
  assert.equal(adoptsTab('https://www.linkedin.com/talent/search'), true)
  assert.equal(adoptsTab('https://app.gogio.io/jobs'), true)
  assert.equal(adoptsTab('chrome://newtab/'), true)
  assert.equal(adoptsTab('about:blank'), true)
  assert.equal(adoptsTab(undefined), true)
  assert.equal(adoptsTab('https://mail.google.com/mail/u/0'), false)
  assert.equal(adoptsTab('https://evil.example/linkedin.com'), false)
})

test('in Gio ATS, Gio follows links, tabs and menus but never presses a button that changes data', () => {
  assert.equal(gioChangesData('link', 'Open job'), false)
  assert.equal(gioChangesData('tab', 'Scorecards'), false)
  assert.equal(gioChangesData('searchbox', 'Search'), false)
  assert.equal(gioChangesData('button', 'Reject'), true)
  assert.equal(gioChangesData('button', 'Save'), true)
  assert.equal(gioChangesData('button', 'Next'), false)
  assert.equal(gioChangesData('button', 'Back'), false)
})

test('cutText never leaves half a character', () => {
  const s = 'ab\u{1F600}cd'
  for (let n = 0; n <= s.length; n++) {
    const out = cutText(s, n)
    assert.ok(out.length <= n)
    assert.ok(!/[\uD800-\uDBFF]$/.test(out))
  }
  assert.equal(cutText('hello', 10), 'hello')
})

test('a click goes only where Gio read it: the label must still match', () => {
  assert.equal(sameLabel('Ashish Yakri • 2nd SMB Outbound SDR', 'Ashish Yakri • 2nd SMB Outbound SDR'), true)
  assert.equal(sameLabel('Ashish Yakri • 2nd SMB Outbound SDR (NAMER) at Rippling', 'Ashish Yakri • 2nd SMB Outbound SDR…'), true)
  assert.equal(sameLabel('  show ALL 4 experiences ', 'Show all 4 experiences'), true)
  assert.equal(sameLabel('Skip to aside', 'Khadir Mohammed • 2nd SDR - APAC at Deel'), false)
  assert.equal(sameLabel('Home, new feed updates', 'Ravinder Singh'), false)
})

test('filters: their own fields take typing, writing fields never do (2026-12-18)', () => {
  assert.equal(isSearchField({ role: 'textbox', placeholder: 'Add a location', tag: 'INPUT' }), true)
  assert.equal(isSearchField({ role: 'textbox', placeholder: 'Add a company', tag: 'INPUT' }), true)
  assert.equal(isSearchField({ role: 'textbox', placeholder: 'Add candidate job titles', tag: 'INPUT' }), true)
  assert.equal(isSearchField({ role: 'textbox', aria: 'Agregar una ubicación', tag: 'INPUT' }), true)
  assert.equal(isSearchField({ role: 'textbox', placeholder: 'Enter keywords', tag: 'TEXTAREA' }), true)
  assert.equal(isSearchField({ role: 'textbox', placeholder: 'Add a location', tag: 'TEXTAREA' }), false)
  assert.equal(isSearchField({ role: 'textbox', placeholder: 'Add a note', tag: 'INPUT' }), false)
  assert.equal(isSearchField({ role: 'combobox', aria: 'Write a message' }), false)
  assert.equal(isSearchField({ role: 'textbox', placeholder: 'Add a comment', tag: 'INPUT' }), false)
})

test('a filter\'s Show results is no write on a search page; Recruiter\'s own writes are (2026-12-18)', () => {
  assert.equal(isWriteLabel('Apply current filter to show results', 'search'), false)
  assert.equal(isWriteLabel('Apply current filter to show results'), true)
  assert.equal(isWriteLabel('Apply', 'recruiter'), false)
  assert.equal(isWriteLabel('Apply', 'linkedin'), true)
  assert.equal(isWriteLabel('Easy Apply', 'search'), true)
  assert.equal(isWriteLabel('Show results', 'search'), false)
  for (const label of ['Save search', 'Save to project', 'Add to project', 'Add to pipeline', 'Hide', 'Archive', 'Agregar al proyecto', 'Message', 'Connect']) {
    assert.equal(isWriteLabel(label, 'recruiter'), true, label)
  }
  for (const label of ['Locations', 'Current company', 'Past company', 'Connections', '2nd', 'Open to work', 'Job titles', 'Mexico City']) {
    assert.equal(isWriteLabel(label, 'search'), false, label)
  }
  assert.equal(isFilterAction('Mostrar resultados'), true)
  assert.equal(isFilterAction('Apply'), false)
  assert.equal(isFilterAction('Apply', true), true)
})

test('a full save: who is opened, the person it stores, its words', () => {
  const row = { key: 'k1', name: 'Ana Torres', linkedin_url: 'https://www.linkedin.com/in/ana/', title: 'SDR', company: 'Rappi', location: 'Mexico City', candidate_id: null }
  assert.equal(needsBrowse(row), true)
  assert.equal(needsBrowse({ ...row, candidate_id: 'c1' }), false)
  assert.equal(needsBrowse({ ...row, linkedin_url: null }), false)
  const p = personForSave(row, { name: '', headline: 'Senior SDR', about: 'Ten years in sales', positions: [{ title: 'SDR' }], skills: [], linkedin_url: 'https://www.linkedin.com/in/ana-other/' })
  assert.equal(p.name, 'Ana Torres')
  assert.equal(p.headline, 'Senior SDR')
  assert.equal(p.current_company, 'Rappi')
  assert.equal(p.linkedin_url, 'https://www.linkedin.com/in/ana/')
  assert.equal('skills' in p && (p.skills as unknown[]).length, false)
  assert.deepEqual(personForSave(row, null).current_title, 'SDR')
  assert.equal(saveProgressText('open', 'Ana Torres', 2, 8), "Opening Ana Torres's profile \u00b7 2 of 8")
  assert.equal(saveProgressText('pdf', 'Ana', 1, 1), "Getting Ana's resume from LinkedIn")
  assert.equal(saveProgressText('save', ' ', 1, 1), 'Saving this person')
  const base = { name: 'x', browsed: true, error: null }
  assert.equal(
    saveSummaryText([
      { ...base, key: 'a', status: 'saved', resume: 'stored' },
      { ...base, key: 'b', status: 'saved', resume: 'none' },
      { ...base, key: 'c', status: 'already', resume: 'kept' },
      { ...base, key: 'd', status: 'failed', resume: null },
      { ...base, key: 'e', status: 'not_run', resume: null },
    ], 'SDR \u00b7 Screening'),
    'Saved 2 to SDR \u00b7 Screening \u00b7 1 already there \u00b7 1 without a resume \u00b7 1 could not be saved \u00b7 1 not reached',
  )
  assert.equal(saveSummaryText([], 'the talent pool'), 'Nothing saved to the talent pool')
  for (const w of ['save to pdf', 'guardar como pdf', 'descargar pdf', 'salvar como pdf', 'baixar pdf']) assert.ok(SAVE_PDF_WORDS.test(w), w)
  assert.ok(!SAVE_PDF_WORDS.test('save'))
})

test('a save says why people came without their PDF (1.3.10)', () => {
  const base = { key: 'x', name: 'X', browsed: true, error: null }
  const outcomes: SaveOutcome[] = [
    { ...base, key: 'a', status: 'saved', resume: 'none', resume_miss: 'no_download' },
    { ...base, key: 'b', status: 'saved', resume: 'none', resume_miss: 'no_download' },
    { ...base, key: 'c', status: 'saved', resume: 'none', resume_miss: 'no_item' },
    { ...base, key: 'd', status: 'saved', resume: 'stored' },
  ]
  assert.equal(commonMiss(outcomes), 'no download came')
  assert.equal(saveSummaryText(outcomes, 'SDR'), 'Saved 4 to SDR \u00b7 3 without a resume (no download came)')
  assert.equal(commonMiss([{ ...base, status: 'saved', resume: 'none' }]), null)
  assert.equal(saveSummaryText([{ ...base, status: 'saved', resume: 'none' }], 'SDR'), 'Saved 1 to SDR \u00b7 1 without a resume')
  assert.equal(rowOutcomeText({ ...base, status: 'saved', resume: 'none', resume_miss: 'no_more' }), 'Saved \u00b7 no resume (no More menu on the profile)')
})
