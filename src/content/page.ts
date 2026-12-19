// Gio Helper's content script, on LinkedIn (Recruiter included) and Gio ATS.
// Phase 1: reads the profile on the page when the worker asks, and fetches a
// file the page is allowed to fetch (a Save-to-PDF link). Phase 2 (2026-12-18):
// Gio's hands in the recruiter's own tab (since 2026-12-18; before, a hidden tab
// of its own): reads any page as text with numbered
// elements, clicks, types into search boxes, scrolls, and sends a connection
// request or a message once the recruiter said so, under a drawn cursor so
// the recruiter sees what Gio does. The generic click refuses anything that
// writes to someone; only the send steps, which carry the recruiter's word,
// reach Connect and Message, and they send only the text they were given.
import { MIN_PAGE_TEXT, PROFILE_SECTIONS, assembleText, clean, dropEchoedLines, isFoldLabel, type PageRead } from '@/lib/pageText'
import { BROW_TEXT, ELEMENTS_MAX, profileAddress, resultDetails, resultName, type CollectedPerson, SAVE_PDF_WORDS, isFilterAction, sameLabel, LABEL_MAX, PAGE_TEXT_MAX, cutText, elementLabel, gioChangesData, isCheckpoint, isSearchField, isWriteLabel, pageKindOf, roleOf, type PageElement, type PageState } from '@/lib/browser'

declare global {
  interface Window {
    __gioHelperContent?: boolean
    /** The message handler, for tests that load the script as a plain page script. */
    __gioHelperHandle?: (message: Message) => Promise<unknown>
  }
}

type Message =
  | { type: 'gio.ping' }
  | { type: 'gio.readPage' }
  | { type: 'gio.fetchFile'; url: string }
  | { type: 'gio.pageState' }
  | { type: 'gio.click'; ref: number; expect?: string | null }
  | { type: 'gio.type'; ref: number; text: string; submit: boolean; expect?: string | null }
  | { type: 'gio.scroll'; direction: 'down' | 'up' | 'end' | 'top' }
  | { type: 'gio.cursor'; op: 'show' | 'hide' }
  | { type: 'gio.control'; on: boolean }
  | { type: 'gio.send'; action: 'connect' | 'message'; text: string }
  | { type: 'gio.savePdf' }
  | { type: 'gio.collect' }

// ---------- the profile reader (phase 1) ----------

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

// ---------- the cursor (phase 2) ----------

const CURSOR_ID = 'gio-helper-cursor'
let cursorHost: HTMLElement | null = null
let cursorDot: HTMLElement | null = null
let cursorX = 0
let cursorY = 0

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/** A purple pointer labelled Gio, in its own shadow root, over everything, never in the way of a click. */
function ensureCursor(): HTMLElement {
  if (cursorHost && cursorHost.isConnected) return cursorHost
  const host = document.createElement('div')
  host.id = CURSOR_ID
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none;'
  const root = host.attachShadow({ mode: 'closed' })
  const style = document.createElement('style')
  style.textContent = [
    '.c{position:fixed;left:0;top:0;transform:translate(-9999px,-9999px);will-change:transform;}',
    '.c.move{transition:transform 480ms cubic-bezier(0.23,1,0.32,1);}',
    '.c.still{transition:none;}',
    '.arrow{display:block;filter:drop-shadow(0 1px 2px rgba(13,13,9,.35));}',
    '.tag{position:absolute;left:14px;top:16px;background:#6F3FF5;color:#fff;font:600 11px/16px Poppins,Inter,system-ui,sans-serif;padding:1px 7px;border-radius:999px;white-space:nowrap;box-shadow:0 1px 2px rgba(13,13,9,.2);}',
    '.ring{position:absolute;left:-10px;top:-10px;width:24px;height:24px;border-radius:999px;border:2px solid #6F3FF5;opacity:0;transform:scale(.6);}',
    '.ring.press{animation:gio-press 420ms cubic-bezier(0.23,1,0.32,1) both;}',
    '@keyframes gio-press{0%{opacity:.9;transform:scale(.6)}100%{opacity:0;transform:scale(1.5)}}',
    '@media (prefers-reduced-motion: reduce){.c.move{transition:none}.ring.press{animation:none}}',
  ].join('')
  const dot = document.createElement('div')
  dot.className = 'c still'
  dot.innerHTML =
    '<div class="ring"></div>' +
    '<svg class="arrow" width="18" height="22" viewBox="0 0 18 22" fill="none"><path d="M2 2l5.2 16.4 2.9-6.3 6.6-2.1L2 2z" fill="#6F3FF5" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>' +
    '<span class="tag">Gio</span>'
  root.append(style, dot)
  ;(document.body ?? document.documentElement).appendChild(host)
  cursorHost = host
  cursorDot = dot
  return host
}

function showCursorAt(x: number, y: number, animate: boolean) {
  ensureCursor()
  if (!cursorDot) return
  cursorDot.className = animate && !reducedMotion() ? 'c move' : 'c still'
  cursorDot.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
  cursorX = x
  cursorY = y
}

function hideCursor() {
  if (cursorHost) cursorHost.remove()
  cursorHost = null
  cursorDot = null
}

/** Glides the cursor to the element's middle; the first move comes from off screen without a glide. */
async function cursorTo(el: Element): Promise<void> {
  const r = el.getBoundingClientRect()
  const x = r.left + Math.min(r.width / 2, 40)
  const y = r.top + r.height / 2
  const first = !cursorHost || !cursorHost.isConnected || (cursorX === 0 && cursorY === 0)
  if (first) showCursorAt(x + 60, y + 40, false)
  await wait(30)
  showCursorAt(x, y, true)
  await wait(reducedMotion() ? 60 : 520)
}

function cursorPress() {
  const ring = cursorDot?.querySelector<HTMLElement>('.ring')
  if (!ring) return
  ring.classList.remove('press')
  void ring.offsetWidth
  ring.classList.add('press')
}

// ---------- Gio in control: the frame and the brow (2026-12-18, after Claude in Chrome) ----------
// While Gio drives the tab, a glowing purple frame runs around the page and a brow on its top
// edge says "Gio is working here" with Stop. Clicking or typing on the page yourself takes over:
// Gio pauses and says so. Gio's own clicks are synthetic (isTrusted false), so they never count.

const FRAME_ID = 'gio-helper-frame'
let frameHost: HTMLElement | null = null
let tookOver = false

function tellWorker(type: 'browser.userStop' | 'browser.userTookOver') {
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) void chrome.runtime.sendMessage({ type }).catch(() => undefined)
  } catch {
    // The extension was reloaded under the page: nothing to tell.
  }
  window.dispatchEvent(new CustomEvent('gio-helper', { detail: type }))
}

function onUserInput(e: Event) {
  if (!frameHost || !e.isTrusted || tookOver) return
  if (e.composedPath().includes(frameHost)) return
  if (e instanceof KeyboardEvent && (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta')) return
  tookOver = true
  hideFrame()
  tellWorker('browser.userTookOver')
}

function showFrame() {
  tookOver = false
  if (frameHost && frameHost.isConnected) return
  const host = document.createElement('div')
  host.id = FRAME_ID
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483646;pointer-events:none;'
  const root = host.attachShadow({ mode: 'closed' })
  const style = document.createElement('style')
  style.textContent = [
    ':host{all:initial}',
    '.frame{position:fixed;inset:0;border:3px solid #6F3FF5;border-radius:6px;box-shadow:inset 0 0 18px 2px rgba(111,63,245,.45),0 0 0 1px rgba(111,63,245,.25);pointer-events:none;opacity:0;animation:gio-in 220ms cubic-bezier(0.23,1,0.32,1) forwards, gio-glow 2.4s ease-in-out 220ms infinite;}',
    '.brow{position:fixed;top:0;left:50%;transform:translate(-50%,-4px);display:flex;align-items:center;gap:10px;padding:6px 6px 7px 14px;background:#6F3FF5;color:#fff;border-radius:0 0 12px 12px;box-shadow:0 6px 18px -6px rgba(13,13,9,.35);font:600 13px/18px Poppins,Inter,system-ui,sans-serif;pointer-events:auto;opacity:0;animation:gio-drop 220ms cubic-bezier(0.23,1,0.32,1) forwards;white-space:nowrap;}',
    '.mark{display:inline-flex;align-items:center}',
    '.mark svg{display:block}',
    '.stop{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 12px;border:0;border-radius:8px;background:#0D0D09;color:#fff;font:600 12.5px/1 Poppins,Inter,system-ui,sans-serif;cursor:pointer;transition:transform 160ms cubic-bezier(0.23,1,0.32,1);}',
    '.stop:active{transform:scale(.97)}',
    '.stop:focus-visible{outline:2px solid #fff;outline-offset:2px}',
    '.stop span{display:block;width:9px;height:9px;border-radius:2px;background:#fff}',
    '@keyframes gio-in{to{opacity:1}}',
    '@keyframes gio-drop{to{opacity:1;transform:translate(-50%,0)}}',
    '@keyframes gio-glow{0%,100%{box-shadow:inset 0 0 18px 2px rgba(111,63,245,.45),0 0 0 1px rgba(111,63,245,.25)}50%{box-shadow:inset 0 0 28px 6px rgba(111,63,245,.30),0 0 0 1px rgba(111,63,245,.25)}}',
    '@media (prefers-reduced-motion: reduce){.frame{animation:gio-in 220ms linear forwards}.brow{transform:translate(-50%,0);animation:gio-in 220ms linear forwards}}',
  ].join('')
  const frame = document.createElement('div')
  frame.className = 'frame'
  const brow = document.createElement('div')
  brow.className = 'brow'
  brow.setAttribute('role', 'status')
  const mark = document.createElement('span')
  mark.className = 'mark'
  mark.setAttribute('aria-hidden', 'true')
  // The Gio Glyph (the panel's GioGlyph: dot over pill), in white on the purple.
  mark.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 27 20.4 29.7" width="11" height="16" fill="#fff" focusable="false"><circle cx="10.195" cy="37.191" r="9.895"/><rect x="6.863" y="47.578" width="13.231" height="8.832" rx="4.416"/></svg>'
  const words = document.createElement('span')
  words.textContent = BROW_TEXT
  const stop = document.createElement('button')
  stop.type = 'button'
  stop.className = 'stop'
  stop.setAttribute('aria-label', 'Stop Gio')
  stop.innerHTML = '<span></span>Stop'
  stop.addEventListener('click', (e) => {
    e.preventDefault()
    e.stopPropagation()
    hideFrame()
    hideCursor()
    tellWorker('browser.userStop')
  })
  brow.append(mark, words, stop)
  root.append(style, frame, brow)
  ;(document.body ?? document.documentElement).appendChild(host)
  frameHost = host
  window.addEventListener('pointerdown', onUserInput, true)
  window.addEventListener('keydown', onUserInput, true)
}

function hideFrame() {
  window.removeEventListener('pointerdown', onUserInput, true)
  window.removeEventListener('keydown', onUserInput, true)
  if (frameHost) frameHost.remove()
  frameHost = null
}

// ---------- the page as the model reads it (phase 2) ----------

const CLICKABLE = 'a[href], button, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="option"], [role="combobox"], [role="searchbox"], [role="textbox"], [role="checkbox"], [role="radio"], [role="switch"], input:not([type="hidden"]), textarea, select, [contenteditable="true"]'
const REF_ATTR = 'data-gio-ref'

function visible(el: Element): boolean {
  const h = el as HTMLElement
  if (h.getAttribute('aria-hidden') === 'true') return false
  if (h.closest('[aria-hidden="true"]')) return false
  const style = getComputedStyle(h)
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false
  const r = h.getBoundingClientRect()
  if (r.width < 4 || r.height < 4) return false
  if (r.bottom < -200 || r.top > window.innerHeight + 1200) return false
  return true
}

function labelOf(el: Element): string {
  const h = el as HTMLElement
  const img = h.querySelector<HTMLImageElement>('img[alt]')
  const field = h.tagName === 'INPUT' || h.tagName === 'TEXTAREA' || h.tagName === 'SELECT'
  // A filter's checkbox reads as its <label> ("Mexico City"), never its value ("on").
  const formLabel = field ? ((h as HTMLInputElement).labels?.[0]?.innerText ?? null) : null
  const type = (h.getAttribute('type') ?? '').toLowerCase()
  return elementLabel({
    aria: h.getAttribute('aria-label') ?? (h.getAttribute('aria-labelledby') ? labelledBy(h) : null) ?? formLabel,
    text: field ? null : h.innerText,
    placeholder: h.getAttribute('placeholder'),
    title: h.getAttribute('title'),
    alt: img?.alt ?? null,
    value: h.tagName === 'INPUT' && type !== 'checkbox' && type !== 'radio' ? (h as HTMLInputElement).value : null,
  })
}

function labelledBy(el: HTMLElement): string | null {
  const ids = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean)
  const texts = ids.map((id) => document.getElementById(id)?.innerText?.trim()).filter(Boolean)
  return texts.length ? texts.join(' ') : null
}

/** The clickable things on the page, numbered; a number sticks to its element until the next read. */
function collectElements(doc: Document): PageElement[] {
  for (const old of Array.from(doc.querySelectorAll(`[${REF_ATTR}]`))) old.removeAttribute(REF_ATTR)
  const out: PageElement[] = []
  const seen = new Set<Element>()
  const candidates = Array.from(doc.querySelectorAll(CLICKABLE))
  // Elements inside the main column first, then the rest, each in document order.
  const main = doc.querySelector('main')
  const ordered = main ? [...candidates.filter((e) => main.contains(e)), ...candidates.filter((e) => !main.contains(e))] : candidates
  let ref = 1
  for (const el of ordered) {
    if (seen.has(el) || !visible(el)) continue
    // A button inside a link (or a link inside a button) is one thing: keep the outer one.
    const outer = el.parentElement?.closest(CLICKABLE)
    if (outer && seen.has(outer)) continue
    seen.add(el)
    const h = el as HTMLElement
    const label = labelOf(h)
    const role = roleOf(h.tagName, h.getAttribute('type'), h.getAttribute('role'), h.isContentEditable)
    if (!label && role !== 'searchbox' && role !== 'textbox' && role !== 'combobox') continue
    const href = h.tagName === 'A' ? (h as HTMLAnchorElement).getAttribute('href') : null
    h.setAttribute(REF_ATTR, String(ref))
    const write = isWriteLabel(label, pageKindOf(location.href)) || isWriteControl(h, label) || (onGio() && gioChangesData(role, label))
    out.push({ ref, role, label: cutText(label, LABEL_MAX), href: href ? cutText(href, 300) : null, write })
    ref += 1
    if (out.length >= ELEMENTS_MAX) break
  }
  return out
}

const onGio = () => pageKindOf(location.href) === 'gio'

/** Send buttons without a label of their own (an icon), and submit buttons in a message form. */
function isWriteControl(el: HTMLElement, label = ''): boolean {
  const type = (el.getAttribute('type') ?? '').toLowerCase()
  const kind = pageKindOf(location.href)
  // A filter's own Show results / Apply on a search page submits the filter, not a message.
  const filterButton = (kind === 'search' || kind === 'recruiter') && isFilterAction(label, true)
  if (type === 'submit' && !filterButton && !el.closest('[role="search"], form[role="search"], .search-global-typeahead')) return true
  if (el.closest('.msg-form, .msg-form__footer, [class*="msg-form"]')) return true
  return false
}

function pageText(doc: Document): string {
  const main = (doc.querySelector('main') ?? doc.body) as HTMLElement
  let text = dropEchoedLines(clean(main.innerText))
  const dialog = doc.querySelector<HTMLElement>('[role="dialog"]')
  if (dialog && dialog.offsetParent !== null) text = `## dialog\n${dropEchoedLines(clean(dialog.innerText))}\n\n## page\n${text}`
  return text.length > PAGE_TEXT_MAX ? cutText(text, PAGE_TEXT_MAX) + '\n... [cut]' : text
}

function pageState(): PageState {
  const url = location.href
  const title = document.title
  const text = pageText(document)
  return {
    url,
    title,
    kind: pageKindOf(url),
    text,
    elements: collectElements(document),
    checkpoint: isCheckpoint(url, title, text),
    person: null,
  }
}

/** The page once it settled after an action: the address changed or LinkedIn drew something new. */
async function settle(ms = 900): Promise<void> {
  await wait(ms)
  if (document.readyState !== 'complete') await new Promise<void>((r) => window.addEventListener('load', () => r(), { once: true }))
}

function byRef(ref: number): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[${REF_ATTR}="${ref}"]`)
}

/** The [ref] still names what Gio read it as: a page that changed since its read refuses the step. */
function checkExpected(ref: number, el: HTMLElement, expect: string | null | undefined) {
  if (!expect) return
  const now = labelOf(el)
  if (!sameLabel(now, expect)) {
    throw new Error(`The page changed since Gio read it: [${ref}] is now "${cutText(now || 'something else', 60)}", not "${cutText(expect, 60)}". Read the page again and use the new numbers.`)
  }
}

async function clickRef(ref: number, expect?: string | null): Promise<{ page: PageState; note: string | null }> {
  const el = byRef(ref)
  if (!el) throw new Error(`There is no element [${ref}] on the page any more; read the page again.`)
  checkExpected(ref, el, expect)
  const label = labelOf(el)
  if (isWriteLabel(label, pageKindOf(location.href)) || isWriteControl(el, label)) {
    throw new Error(`"${label || 'This button'}" writes to someone; Gio does not click it. Use send_connection or send_message, which ask the recruiter first.`)
  }
  if (onGio() && gioChangesData(roleOf(el.tagName, el.getAttribute('type'), el.getAttribute('role'), el.isContentEditable), label)) {
    throw new Error(`"${label || 'This button'}" would change something in Gio ATS; Gio only browses here. Use your Gio tools (add_to_gio and the rest), which ask the recruiter when they need to.`)
  }
  el.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' })
  await wait(350)
  await cursorTo(el)
  cursorPress()
  el.focus?.()
  el.click()
  await settle()
  return { page: pageState(), note: `Clicked "${label}"` }
}

function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  if (setter) setter.call(el, value)
  else el.value = value
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

/** Types into a contenteditable box (LinkedIn's message form) the way a person would, so its editor notices. */
function typeIntoEditable(el: HTMLElement, text: string) {
  el.focus()
  const sel = window.getSelection()
  if (sel) {
    const range = document.createRange()
    range.selectNodeContents(el)
    sel.removeAllRanges()
    sel.addRange(range)
  }
  const inserted = document.execCommand && document.execCommand('insertText', false, text)
  if (!inserted) {
    el.textContent = text
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }))
  }
}

function pressEnter(el: HTMLElement) {
  for (const type of ['keydown', 'keypress', 'keyup'] as const) {
    el.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }))
  }
  const form = el.closest('form')
  if (form && typeof form.requestSubmit === 'function') form.requestSubmit()
}

async function typeRef(ref: number, text: string, submit: boolean, expect?: string | null): Promise<{ page: PageState; note: string | null }> {
  const el = byRef(ref)
  if (!el) throw new Error(`There is no element [${ref}] on the page any more; read the page again.`)
  checkExpected(ref, el, expect)
  const role = roleOf(el.tagName, el.getAttribute('type'), el.getAttribute('role'), el.isContentEditable)
  const ok = isSearchField({
    role,
    type: el.getAttribute('type'),
    placeholder: el.getAttribute('placeholder'),
    aria: el.getAttribute('aria-label'),
    name: el.getAttribute('name'),
    tag: el.tagName,
    inSearchForm: !!el.closest('[role="search"], form[role="search"], .search-global-typeahead'),
  })
  if (!ok) throw new Error('Gio types only into search boxes and filter fields. This field is not one.')
  el.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' })
  await wait(300)
  await cursorTo(el)
  cursorPress()
  el.focus()
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) setNativeValue(el, text)
  else if (el.isContentEditable) typeIntoEditable(el, text)
  else throw new Error('This search box cannot be typed into.')
  await wait(400)
  if (submit) pressEnter(el)
  await settle(submit ? 1500 : 500)
  return { page: pageState(), note: submit ? `Typed "${cutText(text, 60)}" and pressed Enter` : `Typed "${cutText(text, 60)}"` }
}

async function scrollPage(direction: 'down' | 'up' | 'end' | 'top'): Promise<{ page: PageState; note: string | null }> {
  const behavior: ScrollBehavior = reducedMotion() ? 'auto' : 'smooth'
  const before = window.scrollY
  if (direction === 'end') window.scrollTo({ top: document.documentElement.scrollHeight, behavior })
  else if (direction === 'top') window.scrollTo({ top: 0, behavior })
  else window.scrollBy({ top: (direction === 'up' ? -0.8 : 0.8) * window.innerHeight, behavior })
  await settle(1100)
  const moved = Math.abs(window.scrollY - before) > 4
  return { page: pageState(), note: moved ? null : direction === 'up' || direction === 'top' ? 'Already at the top' : 'Already at the end of the page' }
}

// ---------- sending, with the recruiter's word (phase 2b) ----------

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().toLowerCase()

/** A visible control whose text or label matches one of the words, in the top card first. */
function findControl(words: RegExp, within: ParentNode = document): HTMLElement | null {
  const all = Array.from(within.querySelectorAll<HTMLElement>('button, a[href], [role="button"], [role="menuitem"]')).filter(visible)
  const match = (el: HTMLElement) => words.test(norm(el.getAttribute('aria-label'))) || words.test(norm(el.innerText))
  const main = document.querySelector('main')
  const top = main?.querySelector('section')
  const inTop = top ? all.filter((el) => top.contains(el)).find(match) : null
  return inTop ?? all.find(match) ?? null
}

function waitFor<T>(find: () => T | null, timeoutMs = 4000, every = 120): Promise<T | null> {
  return new Promise((resolve) => {
    const started = Date.now()
    const tick = () => {
      const got = find()
      if (got) return resolve(got)
      if (Date.now() - started > timeoutMs) return resolve(null)
      setTimeout(tick, every)
    }
    tick()
  })
}

const openDialog = () => Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"], .artdeco-modal, .msg-overlay-conversation-bubble, .msg-convo-wrapper')).find(visible) ?? null

async function press(el: HTMLElement) {
  el.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' })
  await wait(300)
  await cursorTo(el)
  cursorPress()
  el.click()
}

/**
 * The connection request: Connect (or More > Connect), Add a note, the note
 * typed and checked character for character, Send. Only on a profile page;
 * answers what happened instead of guessing.
 */
/**
 * LinkedIn's note limit as the box shows it: its maxlength, else the "0/300" counter in the
 * dialog; 300 with Premium, 200 without. Null when the page says neither.
 */
function noteBoxLimit(box: HTMLTextAreaElement, dialog: ParentNode): number | null {
  const attr = Number(box.getAttribute('maxlength'))
  if (Number.isInteger(attr) && attr >= 100 && attr <= 400) return attr
  const text = dialog instanceof HTMLElement ? dialog.innerText : ''
  const m = /\b\d{1,3}\s*\/\s*(\d{3})\b/.exec(text)
  const n = m ? Number(m[1]) : NaN
  return n >= 100 && n <= 400 ? n : null
}

async function sendConnection(note: string): Promise<{ note: string; limit?: number }> {
  if (pageKindOf(location.href) !== 'profile') throw new Error('Gio connects only from a profile page.')
  const pendingBtn = findControl(/^(pending|pendiente|pendente)$/)
  if (pendingBtn) return { note: 'pending' }
  if (findControl(/^(message|mensaje|mensagem)$/) && !findControl(/^(connect|conectar|conectar-se)$/)) {
    // A first-degree connection has Message where Connect would be.
    const more = findControl(/^(more|m[aá]s|mais)( actions)?$/)
    if (!more) return { note: 'connected' }
  }
  let connect = findControl(/^(connect|conectar|conectar-se)$/)
  if (!connect) {
    const more = findControl(/^(more|m[aá]s|mais)( actions)?$/)
    if (more) {
      await press(more)
      connect = await waitFor(() => findControl(/^(connect|conectar|conectar-se)$/), 2500)
    }
  }
  if (!connect) return { note: 'no_button' }
  await press(connect)
  const dialog = await waitFor(openDialog, 4000)
  if (!dialog) return { note: 'no_button' }
  // "Add a note" opens the box; a dialog that already shows the box skips it. A box the
  // dialog holds but hides (the step before "Add a note") doesn't count: typing into it
  // would reach nobody.
  const noteBox = (within: ParentNode) => Array.from(within.querySelectorAll<HTMLTextAreaElement>('textarea')).find(visible) ?? null
  let box = noteBox(dialog)
  if (!box) {
    const addNote = findControl(/^(add a note|add note|a[nñ]adir (una )?nota|agregar (una )?nota|adicionar (uma )?nota)$/, dialog)
    if (!addNote) return { note: 'no_button' }
    await press(addNote)
    box = await waitFor(() => noteBox(dialog) ?? (openDialog() ? noteBox(openDialog()!) : null), 3000)
    if (!box) return { note: 'no_button' }
  }
  // LinkedIn's own limit; the box's maxlength only stops typing, never a value set by script.
  // Too long goes back with the limit, so Gio rewrites shorter and remembers this account's box.
  const seen = noteBoxLimit(box, openDialog() ?? dialog)
  const limit = seen ?? 300
  if (note.length > limit) {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }))
    return { note: `too_long:${limit}`, limit }
  }
  await cursorTo(box)
  box.focus()
  setNativeValue(box, note)
  await wait(500)
  if (box.value !== note) return { note: 'text_mismatch' }
  const current = openDialog() ?? dialog
  const send = await waitFor(() => findControl(/^(send|send invitation|send now|enviar|enviar invitaci[oó]n|enviar convite)$/, current), 3000)
  if (!send) return { note: 'no_button' }
  if (/without/i.test(norm(send.innerText))) return { note: 'no_button' }
  await press(send)
  await settle(1200)
  return seen ? { note: 'sent', limit: seen } : { note: 'sent' }
}

/**
 * The message: Message (or InMail), the text typed into the box and checked,
 * Send. Works where the page has such a button: first-degree connections,
 * open profiles, Recruiter.
 */
async function sendMessage(text: string): Promise<{ note: string }> {
  const kind = pageKindOf(location.href)
  if (kind !== 'profile' && kind !== 'recruiter') throw new Error('Gio messages only from a profile page.')
  const button = findControl(/^(message|send message|inmail|send inmail|mensaje|enviar mensaje|mensagem|enviar mensagem)$/)
  if (!button) return { note: 'no_button' }
  await press(button)
  const form = await waitFor(
    () => Array.from(document.querySelectorAll<HTMLElement>('[contenteditable="true"][role="textbox"], .msg-form__contenteditable, [role="dialog"] textarea, .msg-form textarea')).find(visible) ?? null,
    5000,
  )
  if (!form) return { note: 'no_button' }
  await cursorTo(form)
  if (form instanceof HTMLTextAreaElement) setNativeValue(form, text)
  else typeIntoEditable(form, text)
  await wait(600)
  const typed = form instanceof HTMLTextAreaElement ? form.value : form.innerText
  if (norm(typed) !== norm(text)) return { note: 'text_mismatch' }
  const scope = form.closest<HTMLElement>('form, [role="dialog"], .msg-overlay-conversation-bubble, .msg-convo-wrapper, .msg-form') ?? document
  const send = await waitFor(
    () =>
      Array.from(scope.querySelectorAll<HTMLElement>('button')).filter(visible).find((b) => /^(send|enviar)$/.test(norm(b.innerText)) || /^(send|enviar)/.test(norm(b.getAttribute('aria-label'))) || (b.getAttribute('type') === 'submit' && !(b as HTMLButtonElement).disabled)) ?? null,
    3000,
  )
  if (!send) return { note: 'no_button' }
  await press(send)
  await settle(1200)
  return { note: 'sent' }
}

// ---------- LinkedIn's Save to PDF (2026-12-18) ----------

/**
 * More > Save to PDF on a profile (LinkedIn's or Recruiter's): LinkedIn makes the PDF and
 * the browser downloads it, where the worker catches it. Answers clicked, no_more (no More
 * menu) or no_item (the menu has no Save to PDF); it never clicks anything else.
 */
async function savePdf(): Promise<{ note: string }> {
  const kind = pageKindOf(location.href)
  if (kind !== 'profile' && kind !== 'recruiter') throw new Error('Gio saves a PDF only from a profile page.')
  const item = () => findControl(SAVE_PDF_WORDS)
  let el = item()
  if (!el) {
    // The top card's More first, then any other (LinkedIn also draws one in a sticky bar).
    const mores = findControls(MORE_WORDS)
    if (!mores.length) return { note: 'no_more' }
    for (const more of mores) {
      await pressFully(more)
      el = await waitFor(item, 3000)
      if (el) break
      closeMenu()
    }
    if (!el) return { note: 'no_item' }
  }
  await pressFully(el)
  await settle(800)
  return { note: 'clicked' }
}

const MORE_WORDS = /^(more|more actions|more profile actions|m[aá]s|m[aá]s acciones|mais|mais a[cç][oõ]es|\u2026)$/

/** Every visible control that matches, the profile's top card first. */
function findControls(words: RegExp): HTMLElement[] {
  const all = Array.from(document.querySelectorAll<HTMLElement>('button, a[href], [role="button"], [role="menuitem"]')).filter(visible)
  const match = (el: HTMLElement) => words.test(norm(el.getAttribute('aria-label'))) || words.test(norm(el.innerText))
  const top = document.querySelector('main')?.querySelector('section')
  const hits = all.filter(match)
  return [...hits.filter((el) => top?.contains(el)), ...hits.filter((el) => !top?.contains(el))]
}

function closeMenu() {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }))
}

/**
 * A press as a person makes it (1.3.10): pointer and mouse down and up at the control, then
 * the click. Some of LinkedIn's menus open on the press, not on a bare click() alone.
 */
async function pressFully(el: HTMLElement) {
  el.scrollIntoView({ block: 'center', behavior: 'auto' })
  await wait(200)
  await cursorTo(el)
  cursorPress()
  const r = el.getBoundingClientRect()
  const at = { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0, view: window }
  el.dispatchEvent(new PointerEvent('pointerdown', { ...at, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 1 }))
  el.dispatchEvent(new MouseEvent('mousedown', { ...at, buttons: 1 }))
  el.focus?.({ preventScroll: true })
  el.dispatchEvent(new PointerEvent('pointerup', { ...at, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 0 }))
  el.dispatchEvent(new MouseEvent('mouseup', { ...at, buttons: 0 }))
  el.click()
}

// ---------- a search page's people (1.3.5, 2026-12-19) ----------

/** The box LinkedIn draws one search result in: its list item, else the nearest block with the result's text. */
function resultBox(link: HTMLElement): HTMLElement {
  const li = link.closest<HTMLElement>('li')
  if (li && li.innerText.length < 2000) return li
  let el: HTMLElement = link
  for (let i = 0; i < 6 && el.parentElement; i++) {
    el = el.parentElement
    if (el.innerText.length > 60 && el.querySelectorAll('a[href*="/in/"]').length <= 4) {
      const parent = el.parentElement
      if (!parent || parent.querySelectorAll('a[href*="/in/"]').length > 4) return el
    }
  }
  return el
}

/** The name on a result: LinkedIn's hidden-from-readers span inside the title link, else the link's own text. */
function nameIn(links: HTMLElement[]): string | null {
  for (const a of links) {
    const span = a.querySelector<HTMLElement>('span[aria-hidden="true"]')
    const n = resultName(span?.innerText) ?? resultName(a.innerText.split('\n')[0])
    if (n) return n
  }
  for (const a of links) {
    const n = resultName(a.getAttribute('aria-label'))
    if (n) return n
  }
  return null
}

/** LinkedIn's Next under the results, when it can still be pressed. */
function hasNextPage(): boolean {
  const next = Array.from(document.querySelectorAll<HTMLButtonElement>('button[aria-label], button')).find((b) => {
    const label = (b.getAttribute('aria-label') ?? b.innerText ?? '').trim().toLowerCase()
    return /^(next|siguiente|pr[o\u00f3]xima|avan[c\u00e7]ar)$/.test(label)
  })
  return !!next && !next.disabled && next.getAttribute('aria-disabled') !== 'true'
}

/**
 * The people on a LinkedIn people search page: each result's profile address, name, headline,
 * place and LinkedIn's line under them. Read from the page as drawn, never clicked.
 */
async function collectPeople(): Promise<{ people: CollectedPerson[]; next: boolean; checkpoint: boolean; url: string }> {
  const url = location.href
  if (isCheckpoint(url, document.title, (document.body?.innerText ?? '').slice(0, 4000))) return { people: [], next: false, checkpoint: true, url }
  if (pageKindOf(url) !== 'search') throw new Error('Gio reads people only from a LinkedIn people search.')
  const root = (document.querySelector('main') ?? document.body) as HTMLElement
  const links = () => Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href*="/in/"]')).filter((a) => profileAddress(a.getAttribute('href')))
  // LinkedIn draws the results after the page loads: wait for them, or for its "No results" note.
  await waitFor(() => (links().length || /no results found|sin resultados|nenhum resultado/i.test(root.innerText) ? true : null), 8000, 200)
  const byUrl = new Map<string, HTMLAnchorElement[]>()
  for (const a of links()) {
    const u = profileAddress(a.getAttribute('href'))!
    const list = byUrl.get(u) ?? []
    list.push(a)
    byUrl.set(u, list)
  }
  const people: CollectedPerson[] = []
  const claimed = new Set<HTMLElement>()
  for (const [linkedinUrl, anchors] of byUrl) {
    const box = resultBox(anchors[0])
    // A second profile link inside a result already read (a mutual connection) is not a result.
    if (claimed.has(box)) continue
    const name = nameIn(anchors)
    if (!name) continue
    claimed.add(box)
    const lines = (box.innerText ?? '').split('\n')
    people.push({ name, linkedin_url: linkedinUrl, ...resultDetails(name, lines) })
  }
  return { people, next: hasNextPage(), checkpoint: false, url }
}

// ---------- the handler ----------

async function handle(message: Message): Promise<unknown> {
  switch (message.type) {
    case 'gio.ping':
      return { ok: true }
    case 'gio.readPage':
      return { ok: true, page: await readPage() }
    case 'gio.fetchFile':
      return { ok: true, file: await fetchFile(message.url) }
    case 'gio.pageState':
      return { ok: true, page: pageState() }
    case 'gio.click':
      return { ok: true, ...(await clickRef(message.ref, message.expect)) }
    case 'gio.type':
      return { ok: true, ...(await typeRef(message.ref, message.text, message.submit, message.expect)) }
    case 'gio.scroll':
      return { ok: true, ...(await scrollPage(message.direction)) }
    case 'gio.cursor':
      if (message.op === 'hide') hideCursor()
      else ensureCursor()
      return { ok: true }
    case 'gio.control':
      if (message.on) {
        showFrame()
        ensureCursor()
      } else {
        hideFrame()
        hideCursor()
      }
      return { ok: true }
    case 'gio.savePdf':
      return { ok: true, ...(await savePdf()) }
    case 'gio.collect':
      return { ok: true, ...(await collectPeople()) }
    case 'gio.send':
      return { ok: true, ...(message.action === 'connect' ? await sendConnection(message.text) : await sendMessage(message.text)), page: pageState() }
    default:
      return { ok: false, error: 'Unknown message.' }
  }
}

if (!window.__gioHelperContent) {
  window.__gioHelperContent = true
  window.__gioHelperHandle = handle
  if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
      if (!message || typeof message !== 'object' || typeof message.type !== 'string' || !message.type.startsWith('gio.')) return false
      handle(message)
        .then((reply) => sendResponse(reply))
        .catch((err: unknown) => sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }))
      return true
    })
  }
}
