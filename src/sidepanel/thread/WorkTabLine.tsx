import { useEffect, useState } from 'react'
import { askWorker, BROWSER_TAB, type WorkTabInfo } from '@/lib/messages'
import { workTabLine } from '@/lib/browser'
import { PanelRight } from '@/ui/icons'

interface Props {
  /** The tab the panel sits beside. */
  activeTabId: number | null
  /** Gio is working: the line shows only then, so a tab left behind does not nag. */
  working: boolean
}

/**
 * One line above the box while Gio works in a tab the recruiter is not
 * looking at: "Gio is working in another tab on LinkedIn · Show". Show brings
 * the tab to the front. Reserved height, so nothing jumps when it appears.
 */
export function WorkTabLine({ activeTabId, working }: Props) {
  const [tab, setTab] = useState<WorkTabInfo | null>(null)
  useEffect(() => {
    let alive = true
    void askWorker<WorkTabInfo | null>({ type: 'browser.status' }).then((res) => {
      if (alive && res.ok) setTab(res.data)
    })
    const onMessage = (message: { type?: string; tab?: WorkTabInfo | null }) => {
      if (message?.type === BROWSER_TAB) setTab(message.tab ?? null)
    }
    chrome.runtime.onMessage.addListener(onMessage)
    return () => {
      alive = false
      chrome.runtime.onMessage.removeListener(onMessage)
    }
  }, [])
  const text = working ? workTabLine(tab, !!tab && tab.tabId === activeTabId) : null
  if (!text) return null
  return (
    <div className="gio-arrive flex items-center gap-2 border-t border-virgilio-border bg-virgilio-cream px-4 py-1.5 text-[12px] leading-[18px] text-virgilio-muted" data-work-tab>
      <PanelRight className="h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{text}</span>
      <button type="button" className="shrink-0 font-medium text-virgilio-text underline-offset-2 hover:underline" onClick={() => void askWorker({ type: 'browser.show' })}>
        Show
      </button>
    </div>
  )
}
