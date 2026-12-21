import { activationState, latestActivation } from '@/lib/activation-token'

/** What an admin needs to know about one prepared adviser's activation. */
export interface ProfileActivation {
  /** False once the account has been activated. */
  importPending: boolean
  latest: { sent_at: string; expires_at: string; used_at: string | null } | null
}

export interface ActivationSummary {
  activated: number
  invited: number
  /** Prepared, still pending, never sent a link. */
  waiting: number
  /** Counted within `invited`: still pending, and their most recent link ran out unused. */
  expired: number
  byProfile: Map<string, ProfileActivation>
}

/** True when an adviser is still waiting to activate and their most recent link ran out unused. */
export function needsFreshLink(entry: ProfileActivation | undefined, now: number = Date.now()): boolean {
  return Boolean(entry?.importPending && entry.latest && activationState(entry.latest, now) === 'expired')
}

/** Rolls the raw profile and activation rows up into counts and a per-profile view. */
export function summariseActivation(
  preparedIds: readonly string[],
  profiles: readonly { id: string; import_pending: boolean }[],
  activations: readonly { profile_id: string; sent_at: string; expires_at: string; used_at: string | null }[],
  now: number = Date.now(),
): ActivationSummary {
  const pendingById = new Map(profiles.map((row) => [row.id, row.import_pending]))
  const rowsByProfile = new Map<string, typeof activations>()
  for (const row of activations) rowsByProfile.set(row.profile_id, [...(rowsByProfile.get(row.profile_id) ?? []), row])

  const byProfile = new Map<string, ProfileActivation>()
  let activated = 0
  let invited = 0
  let waiting = 0
  let expired = 0
  for (const id of preparedIds) {
    const importPending = pendingById.get(id) ?? true
    const latest = latestActivation(rowsByProfile.get(id) ?? [])
    const entry = { importPending, latest }
    byProfile.set(id, entry)
    if (!importPending) activated++
    else if (latest) invited++
    else waiting++
    if (needsFreshLink(entry, now)) expired++
  }
  return { activated, invited, waiting, expired, byProfile }
}

/**
 * Prepared advisers who should be sent a fresh link: still waiting to activate,
 * with a most recent link that ran out unused. Keeps the order of `preparedIds`.
 * Anyone activated, never invited, or still holding a working link is left out.
 */
export function expiredInviteIds(
  preparedIds: readonly string[],
  profiles: readonly { id: string; import_pending: boolean }[],
  activations: readonly { profile_id: string; sent_at: string; expires_at: string; used_at: string | null }[],
  now: number = Date.now(),
): string[] {
  const { byProfile } = summariseActivation(preparedIds, profiles, activations, now)
  return preparedIds.filter((id) => needsFreshLink(byProfile.get(id), now))
}

export interface ActivationBadge {
  label: string
  tone: 'success' | 'secondary' | 'outline' | 'destructive'
}

/** The badge shown next to a prepared adviser in the directory. */
export function activationLabel(entry: ProfileActivation | undefined, now: number = Date.now()): ActivationBadge | null {
  if (!entry) return null
  if (!entry.importPending) return { label: 'Activated', tone: 'success' }
  if (!entry.latest) return { label: 'Not invited', tone: 'secondary' }
  const state = activationState(entry.latest, now)
  if (state === 'expired') return { label: 'Link expired', tone: 'destructive' }
  return { label: 'Invited', tone: 'outline' }
}
