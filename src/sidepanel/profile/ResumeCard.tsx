import { useEffect, useRef, useState } from 'react'
import { Button } from '@/ui/Button'
import { StatusLine } from '@/ui/Field'
import { RESUME_CAUGHT, askWorker, type PendingResume } from '@/lib/messages'
import type { CandidateView } from '@/lib/api'

interface Props {
  candidate: CandidateView
  profileKey: string
  onSaved: (candidate: CandidateView | null, fileName: string) => void
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => {
      const s = String(r.result ?? '')
      resolve(s.slice(s.indexOf(',') + 1))
    }
    r.onerror = () => reject(new Error('The file could not be read.'))
    r.readAsDataURL(file)
  })
}

/**
 * The candidate's resume from LinkedIn: Save to PDF on the profile and Gio
 * catches the download; or drop a PDF here. Gio re-reads it and re-scores.
 */
export function ResumeCard({ candidate, profileKey, onSaved }: Props) {
  const [pending, setPending] = useState<PendingResume | null>(null)
  const [saving, setSaving] = useState(false)
  const [line, setLine] = useState<{ text: string; tone: 'muted' | 'danger' | 'ok' } | null>(null)
  const [over, setOver] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void askWorker<PendingResume | null>({ type: 'resume.pending' }).then((res) => {
      if (res.ok) setPending(res.data)
    })
    const onMessage = (message: { type?: string; resume?: PendingResume }) => {
      if (message?.type === RESUME_CAUGHT && message.resume) setPending(message.resume)
    }
    chrome.runtime.onMessage.addListener(onMessage)
    return () => chrome.runtime.onMessage.removeListener(onMessage)
  }, [])

  // A PDF caught on another profile isn't this person's.
  const forThisProfile = pending && (!pending.profileUrl || pending.profileUrl.startsWith(profileKey.replace(/\/$/, '')))

  const save = async (filename: string, base64: string) => {
    setSaving(true)
    setLine(null)
    const res = await askWorker<{ attachment_id: string; file_name: string; replaced: boolean }>({
      type: 'api',
      action: 'resume',
      body: { candidate_id: candidate.id, filename, file_base64: base64 },
    })
    setSaving(false)
    if (!res.ok) {
      setLine({ text: res.error, tone: 'danger' })
      return
    }
    setPending(null)
    setLine({ text: `${res.data.file_name} saved${res.data.replaced ? ', replacing the old resume' : ''}. Gio is reading it.`, tone: 'ok' })
    onSaved(null, res.data.file_name)
  }

  const takeCaught = async () => {
    setSaving(true)
    setLine(null)
    const res = await askWorker<{ filename: string; base64: string; size: number }>({ type: 'resume.take' })
    if (!res.ok) {
      setSaving(false)
      setLine({ text: res.error, tone: 'danger' })
      return
    }
    await save(res.data.filename, res.data.base64)
  }

  const fromFile = async (file: File | undefined) => {
    if (!file) return
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      setLine({ text: 'Only PDF resumes can be added from here.', tone: 'danger' })
      return
    }
    if (file.size > 15 * 1024 * 1024) {
      setLine({ text: 'The file is over 15 MB.', tone: 'danger' })
      return
    }
    try {
      await save(file.name, await readFile(file))
    } catch (err) {
      setLine({ text: err instanceof Error ? err.message : 'The file could not be read.', tone: 'danger' })
    }
  }

  return (
    <div
      className={`rounded-lg border border-dashed p-3 transition-colors ${over ? 'border-virgilio-purple bg-[#F7F3FF]' : 'border-virgilio-border'}`}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        void fromFile(e.dataTransfer.files?.[0])
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[13px] font-medium">Resume</div>
          <div className="text-[12px] text-virgilio-muted">
            {candidate.resume
              ? `${candidate.resume.file_name} is on the profile.`
              : 'On LinkedIn: More › Save to PDF. Gio catches the download. Or drop a PDF here.'}
          </div>
        </div>
        <Button variant="secondary" className="h-8 shrink-0 px-3 text-[12px]" onClick={() => fileRef.current?.click()} disabled={saving}>
          {candidate.resume ? 'Replace' : 'Choose PDF'}
        </Button>
        <input ref={fileRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => void fromFile(e.target.files?.[0])} />
      </div>
      {pending && forThisProfile && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-md bg-[#F4F3EF] px-2.5 py-2">
          <span className="min-w-0 truncate text-[12px]">
            Caught <span className="font-medium">{pending.filename}</span>
          </span>
          <div className="flex shrink-0 gap-1">
            <Button className="h-7 px-2.5 text-[12px]" loading={saving} onClick={() => void takeCaught()}>
              Save to Gio
            </Button>
            <Button
              variant="ghost"
              className="h-7 px-2 text-[12px]"
              disabled={saving}
              onClick={() => {
                void askWorker({ type: 'resume.clear' })
                setPending(null)
              }}
            >
              Not this one
            </Button>
          </div>
        </div>
      )}
      <StatusLine tone={line?.tone ?? 'muted'}>{line?.text ?? (saving && !pending ? 'Saving…' : null)}</StatusLine>
    </div>
  )
}
