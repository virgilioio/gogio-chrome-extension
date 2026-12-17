import { useState } from 'react'
import { Button } from '@/ui/Button'
import { StatusLine } from '@/ui/Field'
import { askWorker } from '@/lib/messages'
import { foundList, lookupErrorText, lookupState, type CandidateView, type ContactDetailsResponse } from '@/lib/api'

interface Props {
  candidate: CandidateView
  onChanged: (candidate: CandidateView | null) => void
}

/**
 * Find contact details (as the profile's Details card): the email, title and
 * work history for 1 credit, then the phone for up to 9 more. The provider is
 * never named.
 */
export function ContactDetailsRow({ candidate, onChanged }: Props) {
  const [busy, setBusy] = useState(false)
  const [line, setLine] = useState<{ text: string; tone: 'muted' | 'danger' | 'ok' } | null>(null)
  const state = lookupState(candidate)
  if (!candidate.can_find_contact_details || !state) return null

  const run = async () => {
    setBusy(true)
    setLine(null)
    const res = await askWorker<ContactDetailsResponse>({ type: 'api', action: 'contact_details', body: { candidate_id: candidate.id, phone: state === 'phone' } })
    setBusy(false)
    if (!res.ok) {
      setLine({ text: res.error, tone: 'danger' })
      return
    }
    const { result, candidate: fresh } = res.data
    if (result.error_code || res.data.status >= 400) {
      setLine({ text: lookupErrorText(result), tone: 'danger' })
      return
    }
    const r = result.results?.[0]
    if (state === 'phone') {
      setLine({ text: r?.phone_requested ? 'Looking for a phone. It arrives on the profile in a few minutes.' : 'No phone was found.', tone: r?.phone_requested ? 'ok' : 'muted' })
    } else if (r?.success) {
      const found = foundList(r.found)
      setLine({ text: found ? `Found ${found}.` : 'Found nothing new.', tone: 'ok' })
    } else {
      setLine({ text: 'Nobody matched this profile. No credit was spent.', tone: 'muted' })
    }
    if (fresh) onChanged(fresh)
  }

  return (
    <div className="rounded-lg border border-virgilio-border p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[13px] font-medium">{state === 'details' ? 'Find contact details' : 'Find phone'}</div>
          <div className="text-[12px] text-virgilio-muted">
            {state === 'details' ? 'Email, title and work history from their LinkedIn · 1 credit' : 'Up to 9 credits'}
          </div>
        </div>
        <Button variant="secondary" className="h-8 shrink-0 px-3 text-[12px]" loading={busy} onClick={() => void run()}>
          Find
        </Button>
      </div>
      <StatusLine tone={line?.tone ?? 'muted'}>{line?.text}</StatusLine>
    </div>
  )
}
