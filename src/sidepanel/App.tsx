import { Button } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { useAuth } from './useAuth'
import { pageKind, useActivePage } from './useActivePage'
import { AccountMenu } from './AccountMenu'
import { ProfileView } from './profile/ProfileView'
import type { SignedIn } from '@/lib/messages'
import { FindBox } from './find/FindBox'
import { FindResults } from './find/FindResults'
import { AgentCard } from './agent/AgentCard'

function Header({ me, onSignOut }: { me?: SignedIn; onSignOut?: () => void }) {
  return (
    <header className="flex h-14 items-center gap-3 border-b border-virgilio-border bg-virgilio-cream px-4">
      <img src="/brand/gio-helper-wordmark-black.svg" alt="Gio Helper" className="h-6 w-auto" draggable={false} />
      <span className="flex-1" />
      {me && onSignOut && <AccountMenu me={me} onSignOut={onSignOut} />}
    </header>
  )
}

function Skeleton() {
  return (
    <div className="space-y-3 p-4" aria-busy="true" aria-label="Loading">
      <div className="gio-shimmer h-[72px] rounded-xl" />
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

function ThisPage({ url }: { url: string | null }) {
  const kind = pageKind(url)
  const hint =
    kind === 'linkedin_other'
      ? 'Or open a LinkedIn profile to see whether they are in Gio and add them to a job.'
      : kind === 'gio'
        ? 'You are in Gio. Open a LinkedIn profile to add someone from there.'
        : 'Or open a LinkedIn profile to see whether they are in Gio and add them to a job.'
  return (
    <div className="gio-arrive space-y-3 p-4">
      <FindBox hint={hint} />
      <AgentCard person={null} candidate={null} url={null} onProfile={false} />
      <FindResults />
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

export default function App() {
  const { auth, signingIn, signInError, signIn, signOut, refresh } = useAuth()
  const page = useActivePage()

  const me = auth.kind === 'ready' && auth.status === 'signed_in' ? auth.me : undefined
  const kind = pageKind(page.url)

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
  else if (kind === 'linkedin_profile') body = <ProfileView tabId={page.tabId} url={page.url} title={page.title} />
  else body = <ThisPage url={page.url} />

  return (
    <div className="flex min-h-full flex-col bg-virgilio-cream">
      <Header me={me} onSignOut={() => void signOut()} />
      <main className="flex-1">{body}</main>
    </div>
  )
}
