import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Button } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { Plus } from '@/ui/icons'
import { GioIdle } from '@/ui/GioIdle'
import { Toaster, showToast } from '@/ui/Toast'
import { useAuth } from './useAuth'
import { pageKind, useActivePage } from './useActivePage'
import { AccountMenu } from './AccountMenu'
import { NOTE_LIMIT_KEY, type SignedIn } from '@/lib/messages'
import type { CandidateView, LinkedinPerson } from '@/lib/api'
import { COMPOSE_EVENT, composerPlaceholder, pageContext, pendingNeedsYou, suggestions, type TurnJob } from '@/lib/thread'
import { useProfile } from './profile/useProfile'
import { useThread } from './thread/useThread'
import { ContextStrip } from './thread/ContextStrip'
import { Conversation } from './thread/Conversation'
import { Composer } from './thread/Composer'
import { RecentMenu } from './thread/RecentMenu'
import { WorkTabLine } from './thread/WorkTabLine'

/** The account's LinkedIn note limit, once a send has seen the invite box (300 with Premium, 200 without). */
function useNoteLimit(): number | null {
  const [limit, setLimit] = useState<number | null>(null)
  useEffect(() => {
    let live = true
    void chrome.storage.local.get(NOTE_LIMIT_KEY).then((got) => {
      if (live && typeof got[NOTE_LIMIT_KEY] === 'number') setLimit(got[NOTE_LIMIT_KEY] as number)
    })
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && changes[NOTE_LIMIT_KEY] && typeof changes[NOTE_LIMIT_KEY].newValue === 'number') setLimit(changes[NOTE_LIMIT_KEY].newValue as number)
    }
    chrome.storage.onChanged.addListener(onChanged)
    return () => {
      live = false
      chrome.storage.onChanged.removeListener(onChanged)
    }
  }, [])
  return limit
}

const FIT_POLL_MS = 6000
const FIT_POLL_LIMIT_MS = 5 * 60_000

function Skeleton() {
  return (
    <div className="space-y-3 p-4" aria-busy="true" aria-label="Loading">
      <div className="gio-shimmer h-[40px] rounded-xl" />
      <div className="gio-shimmer h-[112px] rounded-xl" />
    </div>
  )
}

function SignedOut({ onSignIn, loading, error }: { onSignIn: () => void; loading: boolean; error: string | null }) {
  return (
    <div className="gio-arrive p-4">
      <Card className="p-5">
        <h1 className="font-poppins text-[17px] font-semibold tracking-[-0.02em]">
          Sign in to Gio<span className="text-lilac">.</span>
        </h1>
        <p className="mt-1 text-virgilio-muted">
          Gio opens your Gio ATS sign-in in a window. Once you're in, the panel stays signed in on this computer.
        </p>
        <Button className="mt-4 w-full" onClick={onSignIn} loading={loading}>
          Sign in with Gio ATS
        </Button>
        <p className="mt-2 min-h-[18px] text-[12px] text-danger" role="status">
          {error ?? ''}
        </p>
      </Card>
    </div>
  )
}

function Notice({ title, body, action }: { title: string; body: string; action?: { label: string; onClick: () => void } }) {
  return (
    <div className="gio-arrive p-4">
      <Card className="p-5">
        <h1 className="font-poppins text-[15px] font-semibold tracking-[-0.01em]">{title}</h1>
        <p className="mt-1 text-virgilio-muted">{body}</p>
        {action && (
          <Button variant="secondary" className="mt-4" onClick={action.onClick}>
            {action.label}
          </Button>
        )}
      </Card>
    </div>
  )
}

/** An empty conversation: Gio idling over the question, the suggestions and the box below (Allan, 2026-12-19). */
function EmptyThread() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-6 pb-8 text-center" data-empty-thread>
      <GioIdle className="text-[#0d0d09]" />
      <h2 className="m-0 mt-1.5 text-[16px] font-medium leading-snug text-[#0d0d09]">Who are we looking for today?</h2>
      <p className="m-0 text-[13px] text-[#5A6072]">Search, shortlist and reach out, right here.</p>
    </div>
  )
}

/** The round + beside the clock: a brand new conversation. */
function NewConversationButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="New conversation"
      title="New conversation"
      onClick={onClick}
      data-new-conversation
      className="gio-pressable flex h-8 w-8 items-center justify-center rounded-full text-virgilio-muted hover:bg-[#F1F0EC] hover:text-virgilio-text"
    >
      <Plus className="h-[18px] w-[18px]" />
    </button>
  )
}

function Header({ me, onSignOut, extra }: { me?: SignedIn; onSignOut?: () => void; extra?: ReactNode }) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-1 border-b border-virgilio-border bg-virgilio-cream px-4">
      <img src="/brand/gio-helper-wordmark-black.svg" alt="Gio Helper" className="h-6 w-auto" draggable={false} />
      <span className="flex-1" />
      {extra}
      {me && onSignOut && <AccountMenu me={me} onSignOut={onSignOut} />}
    </header>
  )
}

interface ChatProps {
  me: SignedIn
  onSignOut: () => void
  tabId: number | null
  url: string | null
  title: string | null
}

/** The chat: the strip, the conversation and the composer. */
function Chat({ me, onSignOut, tabId, url, title }: ChatProps) {
  const onProfile = pageKind(url) === 'linkedin_profile'
  const { key, entry, reread, setCandidate, refreshCandidate } = useProfile(tabId, onProfile ? url : null)
  const { state, send, queue, unqueue, takeBack, sendQueued, answer, answerSend, answerReject, answerCriteria, undo, stop, retry, note, fresh, open, loadRecent, remove } = useThread()
  const [stripOpen, setStripOpen] = useState(false)

  const read = entry?.read ?? null
  const lookup = entry?.lookup ?? null
  const person: LinkedinPerson | null = onProfile && read?.phase === 'ready' ? read.person : null
  const candidate: CandidateView | null = onProfile && lookup?.phase === 'ready' ? lookup.candidate : null

  // Follow Gio Fit and the résumé read while something is in flight.
  const inFlight = !!candidate && (candidate.jobs.some((j) => j.fit_state === 'queued') || candidate.enrichment_status === 'processing')
  useEffect(() => {
    if (!inFlight) return
    const started = Date.now()
    const t = setInterval(() => {
      if (Date.now() - started > FIT_POLL_LIMIT_MS) return
      void refreshCandidate()
    }, FIT_POLL_MS)
    return () => clearInterval(t)
  }, [inFlight, refreshCandidate])

  const noteLimit = useNoteLimit()
  const context = useCallback(() => ({ ...pageContext(url, title, person, candidate), ...(noteLimit ? { note_limit: noteLimit } : {}) }), [url, title, person, candidate, noteLimit])
  const chips = useMemo(() => suggestions({ onProfile, person, candidate }), [onProfile, person, candidate])

  const thread = state.thread
  const working = state.busy || thread?.status === 'running' || !!state.starting
  const name = person?.name ?? candidate?.name ?? null
  const first = name?.trim().split(/\s+/)[0] ?? null

  // While Gio works, a message waits for its next step (1.4.1).
  const onSend = (text: string, jobs: TurnJob[]) => (working ? queue(text, context(), jobs) : void send(text, context(), jobs))
  const waitingOnYou = pendingNeedsYou(thread?.pending) && thread?.status === 'waiting'
  const onListSaved = (text: string) => void note(text)

  return (
    <>
      <Header
        me={me}
        onSignOut={onSignOut}
        extra={
          <>
            <NewConversationButton onClick={fresh} />
            <RecentMenu recent={state.recent} error={state.recentError} currentId={thread?.id ?? null} onOpen={() => void loadRecent()} onPick={(id) => void open(id)} onRemove={(id) => void remove(id)} />
          </>
        }
      />
      <ContextStrip
        onProfile={onProfile}
        url={url}
        title={title}
        profileKey={key}
        read={read}
        lookup={lookup}
        open={stripOpen}
        onOpenChange={setStripOpen}
        onReread={reread}
        setCandidate={setCandidate}
        refreshCandidate={refreshCandidate}
      />
      <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto" data-conversation>
        <Conversation
          run={thread}
          starting={state.starting}
          busy={state.busy}
          error={state.error}
          empty={<EmptyThread />}
          onAnswer={(yes, text, choice) => void answer(yes, text, choice)}
          onSend={(send, text) => void answerSend(send, text)}
          onReject={(yes, a) => void answerReject(yes, a)}
          onCriteria={(a) => void answerCriteria(a)}
          onUndo={(stepId) => void undo(stepId).then((r) => { if (!r.ok && r.error) showToast({ text: r.error }) })}
          onRetry={() => void retry()}
          onListSaved={onListSaved}
          progress={state.progress}
          queue={state.queue}
          waitingOnYou={!!waitingOnYou}
          onEditQueued={(id) => {
            const item = takeBack(id)
            if (item) window.dispatchEvent(new CustomEvent(COMPOSE_EVENT, { detail: { text: item.text, jobs: item.jobs, replace: true } }))
          }}
          onUnqueue={unqueue}
          onSendQueued={() => void sendQueued()}
        />
      </div>
      <Toaster />
      </div>
      <WorkTabLine activeTabId={tabId} working={working} />
      <Composer
        working={working}
        placeholder={composerPlaceholder(working, !!waitingOnYou, first, onProfile)}
        suggestions={thread || state.starting ? [] : chips}
        onSend={onSend}
        onStop={() => void stop()}
        onNewThread={fresh}
        onAttachResume={candidate ? () => setStripOpen(true) : null}
      />
    </>
  )
}

export default function App() {
  const { auth, signingIn, signInError, signIn, signOut, refresh } = useAuth()
  const page = useActivePage()

  const me = auth.kind === 'ready' && auth.status === 'signed_in' ? auth.me : undefined

  let body: JSX.Element
  if (auth.kind === 'loading') body = <Skeleton />
  else if (auth.kind === 'error') body = <Notice title="Gio is not answering." body={auth.message} action={{ label: 'Retry', onClick: () => void refresh() }} />
  else if (auth.status === 'signed_out') body = <SignedOut onSignIn={() => void signIn()} loading={signingIn} error={signInError} />
  else if (auth.status === 'refused')
    body = (
      <Notice
        title="Gio can't open for this account."
        body={auth.reason}
        action={{ label: 'Sign out', onClick: () => void signOut() }}
      />
    )
  else if (me) {
    return (
      <div className="flex h-full flex-col bg-virgilio-cream">
        <Chat me={me} onSignOut={() => void signOut()} tabId={page.tabId} url={page.url} title={page.title} />
      </div>
    )
  } else body = <Skeleton />

  return (
    <div className="flex h-full flex-col bg-virgilio-cream">
      <Header />
      <main className="flex min-h-0 flex-1 flex-col">{body}</main>
    </div>
  )
}
