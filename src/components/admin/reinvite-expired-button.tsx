'use client'

import { useState } from 'react'
import { Loader2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'
import { reinviteExpiredBatchAction } from '@/app/(dashboard)/admin/imports/actions'

interface ReinviteExpiredButtonProps {
  /** Prepared advisers still waiting to activate whose most recent link ran out unused. */
  expired: number
}

/**
 * Sends a fresh activation link to every prepared adviser whose earlier link
 * expired before they used it, in short batches so progress is visible and no
 * single request runs long. Advisers who have activated, or who still hold a
 * working link, are never emailed by this.
 *
 * The button only shows while someone's link has expired, but the component
 * itself stays mounted: the page revalidates after every batch, and the count
 * reaching zero mid-run must not take the progress dialog away with it.
 */
export function ReinviteExpiredButton({ expired }: ReinviteExpiredButtonProps) {
  const [open, setOpen] = useState(false)
  const [running, setRunning] = useState(false)
  const [done, setDone] = useState(false)
  const [sent, setSent] = useState(0)
  const [failed, setFailed] = useState(0)
  const [notes, setNotes] = useState<string[]>([])
  const [stopped, setStopped] = useState<string | null>(null)
  // The page revalidates after every batch, so `expired` falls while the run is
  // in progress; the figure shown is the one captured when the run started.
  const [planned, setPlanned] = useState(0)
  const total = running || done ? planned : expired
  const processed = sent + failed

  async function run() {
    setPlanned(expired)
    setRunning(true)
    setDone(false)
    setStopped(null)
    let totalSent = 0
    let totalFailed = 0
    const allNotes: string[] = []
    // Advisers that failed in this run are skipped by later batches, so the run
    // moves through everyone once instead of retrying the same few.
    const attempted: string[] = []
    try {
      for (let guard = 0; guard < 100; guard++) {
        const result = await reinviteExpiredBatchAction(attempted)
        if (!result.ok) {
          toast.error(result.error ?? 'Sending stopped unexpectedly')
          break
        }
        totalSent += result.sent
        totalFailed += result.failed
        attempted.push(...result.failedIds)
        allNotes.push(...result.notes)
        setSent(totalSent)
        setFailed(totalFailed)
        setNotes([...allNotes])
        if (result.throttled) {
          const left = result.remaining + result.failed
          setStopped(`The mail provider is refusing further emails for now (rate or quota limit). ${left} ${left === 1 ? 'adviser still needs' : 'advisers still need'} a fresh link. Run this again later and only they will be emailed.`)
          break
        }
        if (result.remaining === 0 || result.sent + result.failed === 0) break
      }
      setDone(true)
      if (totalFailed) toast.warning(`${totalSent} sent, ${totalFailed} need attention`)
      else toast.success(`${totalSent} fresh activation ${totalSent === 1 ? 'link' : 'links'} sent`)
    } finally {
      setRunning(false)
    }
  }

  return (
    <>
      {expired > 0 && (
        <Button variant="outline" onClick={() => setOpen(true)} disabled={running} data-testid="reinvite-expired">
          <RefreshCw className="h-4 w-4" />
          {`Send fresh links to ${expired} ${expired === 1 ? 'adviser' : 'advisers'} whose link expired`}
        </Button>
      )}

      <Dialog open={open} onOpenChange={(next) => !running && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Email fresh activation links to {total} {total === 1 ? 'adviser' : 'advisers'}?</DialogTitle>
            <DialogDescription>
              Each adviser whose earlier link expired before they used it receives one email with a new personal
              link to set a password, check their details and switch on their four FactFind links. Links work
              once and expire in 14 days. Advisers who have activated, or who still hold a working link, are not
              emailed.
            </DialogDescription>
          </DialogHeader>

          {(running || done) && (
            <div className="space-y-2" aria-live="polite">
              <Progress value={total ? Math.round((processed / total) * 100) : 100} aria-label="Fresh link progress" />
              <p className="text-sm">
                {done ? (stopped ? 'Stopped early.' : 'Finished.') : 'Sending…'} {sent} sent{failed ? `, ${failed} need attention` : ''} of {total}.
              </p>
              {stopped && <p className="text-sm text-destructive" role="alert">{stopped}</p>}
              {notes.length > 0 && (
                <ul className="max-h-40 space-y-1 overflow-auto rounded-md bg-muted/40 p-2 text-xs text-muted-foreground">
                  {notes.map((note, index) => (
                    <li key={index}>{note}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <DialogFooter>
            {done ? (
              <Button onClick={() => window.location.reload()}>Close and refresh</Button>
            ) : (
              <>
                <Button variant="outline" onClick={() => setOpen(false)} disabled={running}>
                  Cancel
                </Button>
                <Button onClick={run} disabled={running} data-testid="confirm-reinvite-expired">
                  {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  {running ? 'Sending…' : `Send ${total} ${total === 1 ? 'email' : 'emails'}`}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
