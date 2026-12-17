import { useEffect, useState } from 'react'

export interface ActivePage {
  tabId: number | null
  url: string | null
  title: string | null
}

/** What LinkedIn page this is, if any. */
export type PageKind = 'linkedin_profile' | 'linkedin_other' | 'gio' | 'other' | 'none'

export function pageKind(url: string | null): PageKind {
  if (!url) return 'none'
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^www\./, '')
    if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
      return /^\/in\/[^/]+\/?/.test(u.pathname) ? 'linkedin_profile' : 'linkedin_other'
    }
    if (host === 'app.gogio.io') return 'gio'
    return 'other'
  } catch {
    return 'none'
  }
}

/** The tab the panel sits beside, kept current as it navigates or the person switches tabs. */
export function useActivePage(): ActivePage {
  const [page, setPage] = useState<ActivePage>({ tabId: null, url: null, title: null })

  useEffect(() => {
    let alive = true
    const read = async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      if (alive) setPage({ tabId: tab?.id ?? null, url: tab?.url ?? null, title: tab?.title ?? null })
    }
    void read()
    const onActivated = () => void read()
    const onUpdated = (_id: number, change: chrome.tabs.OnUpdatedInfo, tab: chrome.tabs.Tab) => {
      if (tab.active && (change.url || change.title || change.status === 'complete')) void read()
    }
    chrome.tabs.onActivated.addListener(onActivated)
    chrome.tabs.onUpdated.addListener(onUpdated)
    return () => {
      alive = false
      chrome.tabs.onActivated.removeListener(onActivated)
      chrome.tabs.onUpdated.removeListener(onUpdated)
    }
  }, [])

  return page
}
