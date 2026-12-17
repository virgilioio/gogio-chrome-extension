import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseHandoff } from '../src/lib/oauthRedirect.ts'

const cb = 'https://nhkooggcjgdckjlpbogeanhohjkndhcj.chromiumapp.org/provider_cb'

test('reads the one-time code from the hash', () => {
  assert.deepEqual(parseHandoff(`${cb}#token_hash=abc123&token=eyJ`), { tokenHash: 'abc123', accessToken: 'eyJ' })
})

test('an old-style hand-off has only the access token', () => {
  assert.deepEqual(parseHandoff(`${cb}#token=eyJ.x.y`), { tokenHash: null, accessToken: 'eyJ.x.y' })
})

test('nothing in the hash, or not a URL, is nothing', () => {
  assert.deepEqual(parseHandoff(cb), { tokenHash: null, accessToken: null })
  assert.deepEqual(parseHandoff(`${cb}#`), { tokenHash: null, accessToken: null })
  assert.deepEqual(parseHandoff('not a url'), { tokenHash: null, accessToken: null })
})

test('a code in the query string is ignored: it would have reached a server', () => {
  assert.deepEqual(parseHandoff(`${cb}?token_hash=leak`), { tokenHash: null, accessToken: null })
})
