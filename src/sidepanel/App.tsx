import { Button } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { GioGlyph } from '@/ui/GioGlyph'
import { useAuth } from './useAuth'
import { pageKind, useActivePage } from './useActivePage'
import type { SignedIn } from '@/lib/messages'

function initials(email: string) {
  const name = email.split('@')[0] || '?'
  return name.slice(0, 1).toUpperCase()
}

function Header({ me, onSignOut }: { me?: SignedIn; onSignOut?: () => void }) {
  return (
    <header className="flex h-14 items-center gap-3 border-b border-virgilio-border bg-virgilio-cream px-4">
      <GioGlyph size={22} />
      <span className="font-poppins text-[15px] font-semibold tracking-[-0.02em]">
        Gio<span className="text-lilac">.</span>
      </span>
      <span className="flex-1" />
      {me && (
        <div className="flex items-center gap-2">
          <span className="min-w-0 max-w-[140px] truncate text-[12px] text-virgilio-muted">{me.email}</span>
          <span
            className="flex h-7 w-7 items-center justify-center rounded-full bg-noir font-poppins text-[12px] font-semibold text-white"
            aria-hidden="true"
          >
            {initials(me.email)}
          </span>
          <Button variant="ghost" className="h-7 px-2 text-[12px]" onClick={onSignOut}>
            Sign out
          </Button>
        </div>
      )}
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

function ThisPage({ url, title }: { url: string | null; title: string | null }) {
  const kind = pageKind(url)
  const line =
    kind === 'linkedin_profile'
      ? { head: 'LinkedIn profile', body: title?.replace(/\s*[|–-]\s*LinkedIn\s*$/i, '') || url || '' }
      : kind === 'linkedin_other'
        ? { head: 'LinkedIn', body: 'Open a profile to add someone to Gio.' }
        : kind === 'gio'
          ? { head: 'Gio ATS', body: 'You are in Gio. Open a LinkedIn profile to add someone from there.' }
          : { head: 'This page', body: 'Open a LinkedIn profile to add someone to Gio.' }
  return (
    <Card className="p-4">
      <div className="font-poppins text-[10.5px] font-semibold uppercase tracking-[0.06em] text-virgilio-muted">{line.head}</div>
      <div className="mt-1 line-clamp-2 break-words text-[13px]">{line.body}</div>
    </Card>
  )
}

function SignedInView({ me, page }: { me: SignedIn; page: { url: string | null; title: string | null } }) {
  return (
    <div className="gio-arrive space-y-3 p-4">
      <Card className="p-4">
        <div className="font-poppins text-[10.5px] font-semibold uppercase tracking-[0.06em] text-virgilio-muted">Workspace</div>
        <div className="mt-1 font-poppins text-[15px] font-semibold tracking-[-0.01em]">{me.tenantName ?? 'Gio'}</div>
        <div className="text-virgilio-muted">Signed in as {me.email}</div>
      </Card>
      <ThisPage url={page.url} title={page.title} />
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

  return (
    <div className="flex min-h-full flex-col bg-virgilio-cream">
      <Header me={me} onSignOut={signOut} />
      <main className="flex-1">
        {auth.kind === 'loading' && <Skeleton />}
        {auth.kind === 'error' && (
          <Notice title="Gio couldn't be reached." body={auth.message} action={{ label: 'Retry', onClick: refresh }} />
        )}
        {auth.kind === 'ready' && auth.status === 'signed_out' && (
          <SignedOut onSignIn={signIn} loading={signingIn} error={signInError} />
        )}
        {auth.kind === 'ready' && auth.status === 'refused' && (
          <Notice
            title="Gio can't open this workspace for you."
            body={`${auth.reason} (${auth.email})`}
            action={{ label: 'Sign out', onClick: signOut }}
          />
        )}
        {auth.kind === 'ready' && auth.status === 'signed_in' && <SignedInView me={auth.me} page={page} />}
      </main>
    </div>
  )
}
