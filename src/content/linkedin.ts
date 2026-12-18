// Gio Helper's LinkedIn content script: reads the profile on the page when the
// worker asks, and fetches a file the page is allowed to fetch (a Save-to-PDF
// link) so the worker never needs file:// access. It changes nothing on the
// page except expanding "...more" folds before reading.
import { MIN_PAGE_TEXT, PROFILE_SECTIONS, assembleText, clean, dropEchoedLines, isFoldLabel, type PageRead } from '@/lib/pageText'

declare global {
  interface Window {
    __gioHelperContent?: boolean
  }
}

type Message =
  | { type: 'gio.ping' }
  | { type: 'gio.readPage' }
  | { type: 'gio.fetchFile'; url: string }

function sectionOf(doc: Document, id: string): HTMLElement | null {
  const anchor = doc.getElementById(id)
  if (!anchor) return null
  // LinkedIn puts the anchor inside its section; a layout that puts it just before is read the same.
  const next = anchor.nextElementSibling
  const section = anchor.closest('section') ?? (next && next.tagName === 'SECTION' ? next : null)
  return (section as HTMLElement | null) ?? null
}

function sectionText(doc: Document, id: string): string | null {
  const section = sectionOf(doc, id)
  if (!section) return null
  return dropEchoedLines(clean(section.innerText))
}

/**
 * Opens the "...more" folds inside the sections Gio reads (About, Experience,
 * ...) so the whole text is on the page. Never the top card or the Activity
 * section: a post preview's "...more" opens the post and leaves the profile.
 * A button that sits inside a link is a link, left alone.
 */
function expandFolds(doc: Document): number {
  let clicked = 0
  for (const id of PROFILE_SECTIONS) {
    const section = sectionOf(doc, id)
    if (!section) continue
    const buttons = Array.from(section.querySelectorAll<HTMLButtonElement>('button'))
      .filter((b) => isFoldLabel(b.innerText) && b.offsetParent !== null && !b.closest('a'))
      .slice(0, 12)
    for (const b of buttons) {
      try {
        b.click()
        clicked += 1
      } catch {
        /* a fold that refuses stays folded */
      }
    }
  }
  return clicked
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

function collectText(doc: Document): { text: string; sections: string[] } {
  const main = doc.querySelector('main') ?? doc.body
  const parts: Array<{ heading: string; text: string | null }> = []
  const sections: string[] = []
  // The top card: the first section of the page, with the name, headline and place.
  const top = main.querySelector('section')
  if (top) {
    parts.push({ heading: 'profile', text: dropEchoedLines(clean((top as HTMLElement).innerText)) })
    sections.push('profile')
  }
  for (const id of PROFILE_SECTIONS) {
    const text = sectionText(doc, id)
    if (text) {
      parts.push({ heading: id, text })
      sections.push(id)
    }
  }
  // An open Contact info box (or any dialog) carries the email and phone.
  const dialog = doc.querySelector<HTMLElement>('[role="dialog"]')
  if (dialog && dialog.offsetParent !== null) {
    parts.push({ heading: 'contact_info', text: dropEchoedLines(clean(dialog.innerText)) })
    sections.push('contact_info')
  }
  let text = assembleText(parts)
  if (text.length < 200) {
    // A layout the anchors don't describe: the whole main column, capped.
    text = assembleText([{ heading: 'page', text: dropEchoedLines(clean((main as HTMLElement).innerText)) }])
    sections.push('page')
  }
  return { text, sections }
}

async function readPage(): Promise<PageRead> {
  const doc = document
  const before = location.href
  if (expandFolds(doc) > 0) await wait(350)
  let read = collectText(doc)
  // LinkedIn still drawing the profile (a fresh tab, a page just navigated to): one more try.
  if (read.text.length < MIN_PAGE_TEXT || location.href !== before) {
    await wait(900)
    read = collectText(doc)
  }
  return { url: location.href, title: doc.title, text: read.text, sections: read.sections }
}

function toBase64(bytes: Uint8Array): string {
  let bin = ''
  const step = 0x8000
  for (let i = 0; i < bytes.length; i += step) bin += String.fromCharCode(...bytes.subarray(i, i + step))
  return btoa(bin)
}

async function fetchFile(url: string): Promise<{ base64: string; size: number; type: string }> {
  const res = await fetch(url, { credentials: 'include' })
  if (!res.ok) throw new Error(`The file could not be fetched (${res.status}).`)
  const buf = new Uint8Array(await res.arrayBuffer())
  return { base64: toBase64(buf), size: buf.length, type: res.headers.get('content-type') ?? '' }
}

if (!window.__gioHelperContent) {
  window.__gioHelperContent = true
  chrome.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
    if (!message || typeof message !== 'object') return false
    if (message.type === 'gio.ping') {
      sendResponse({ ok: true })
      return false
    }
    if (message.type === 'gio.readPage') {
      readPage()
        .then((page) => sendResponse({ ok: true, page }))
        .catch((err: unknown) => sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }))
      return true
    }
    if (message.type === 'gio.fetchFile') {
      fetchFile(message.url)
        .then((file) => sendResponse({ ok: true, file }))
        .catch((err: unknown) => sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }))
      return true
    }
    return false
  })
}
