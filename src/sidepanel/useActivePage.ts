import { useEffect, useState } from 'react'
import { pageKind, type PageKind } from '../lib/pageKind'

export { pageKind, type PageKind }

export interface ActivePage {
  tabId: number | null
  url: string | null
  title: string | null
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
