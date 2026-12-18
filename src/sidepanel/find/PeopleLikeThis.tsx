import { Card } from '@/ui/Card'
import { Users } from '@/ui/icons'
import type { CandidateView, LinkedinPerson } from '@/lib/api'
import { useFindSearch } from './useFindSearch'

/** One row on a profile: start a Find seeded from this person. */
export function PeopleLikeThis({ person, candidate }: { person: LinkedinPerson | null; candidate: CandidateView | null }) {
  const { state, start } = useFindSearch()
  const name = candidate?.name ?? person?.name ?? null
  const first = name?.split(/\s+/)[0] ?? 'this person'
  const title = candidate?.title ?? person?.current_title ?? person?.headline ?? null
  const busy = state.phase === 'creating' || state.phase === 'running'
  const ready = !!title && (!!candidate || !!person)

  return (
    <Card className="p-0">
      <button
        type="button"
        disabled={!ready || busy}
        className="gio-pressable flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left hover:bg-[#FAFAF8] disabled:cursor-default disabled:opacity-60"
        onClick={() => void start({ mode: 'similar', candidate_id: candidate?.id, person: candidate ? undefined : (person ?? undefined), label: `People like ${first}` })}
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EDE4FF] text-virgilio-purple">
          <Users className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-medium">People like {first}</span>
          <span className="block truncate text-[12px] text-virgilio-muted">{title ? `${title}, same country and level, in Gio and beyond` : 'Needs a title on the profile'}</span>
        </span>
        <span className="text-[12px] text-virgilio-muted">Find</span>
      </button>
    </Card>
  )
}
