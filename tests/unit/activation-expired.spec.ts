import { test, expect } from '@playwright/test'
import { expiredInviteIds, needsFreshLink, summariseActivation } from '../../src/lib/activation-status'

const now = new Date('2026-12-21T12:00:00Z').getTime()
const expiredLink = { sent_at: '2026-11-04T12:30:00Z', expires_at: '2026-11-18T12:30:00Z', used_at: null }
const workingLink = { sent_at: '2026-12-15T09:00:00Z', expires_at: '2026-12-29T09:00:00Z', used_at: null }
const usedLink = { sent_at: '2026-11-04T12:30:00Z', expires_at: '2026-11-18T12:30:00Z', used_at: '2026-11-06T10:00:00Z' }

test('only an adviser still waiting, whose newest link ran out unused, needs a fresh link', () => {
  expect(needsFreshLink({ importPending: true, latest: expiredLink }, now)).toBe(true)
  expect(needsFreshLink({ importPending: true, latest: workingLink }, now)).toBe(false)
  expect(needsFreshLink({ importPending: true, latest: usedLink }, now)).toBe(false)
  expect(needsFreshLink({ importPending: true, latest: null }, now)).toBe(false)
  expect(needsFreshLink({ importPending: false, latest: expiredLink }, now)).toBe(false)
  expect(needsFreshLink(undefined, now)).toBe(false)
  // A link is expired from the instant it runs out, matching what the adviser's page shows.
  expect(needsFreshLink({ importPending: true, latest: workingLink }, new Date(workingLink.expires_at).getTime())).toBe(true)
})

test('the fresh-link list names exactly the advisers whose links expired, in directory order', () => {
  const prepared = ['activated', 'expired-1', 'working', 'never-invited', 'expired-then-working', 'working-then-expired', 'expired-2', 'no-profile-row']
  const profiles = [
    { id: 'activated', import_pending: false },
    { id: 'expired-1', import_pending: true },
    { id: 'working', import_pending: true },
    { id: 'never-invited', import_pending: true },
    { id: 'expired-then-working', import_pending: true },
    { id: 'working-then-expired', import_pending: true },
    { id: 'expired-2', import_pending: true },
  ]
  const activations = [
    { profile_id: 'activated', ...usedLink },
    { profile_id: 'expired-1', ...expiredLink },
    { profile_id: 'working', ...workingLink },
    // An old expired link followed by a newer working one: the newest decides, so no email.
    { profile_id: 'expired-then-working', ...expiredLink },
    { profile_id: 'expired-then-working', ...workingLink },
    // A link that was replaced and has since run out: only the newest matters, and it is expired.
    { profile_id: 'working-then-expired', sent_at: '2026-11-04T12:30:00Z', expires_at: '2026-11-17T09:00:00Z', used_at: null },
    { profile_id: 'working-then-expired', sent_at: '2026-11-17T09:00:00Z', expires_at: '2026-12-01T09:00:00Z', used_at: null },
    { profile_id: 'expired-2', ...expiredLink },
    // Rows for someone outside the prepared list are ignored.
    { profile_id: 'someone-else', ...expiredLink },
  ]

  expect(expiredInviteIds(prepared, profiles, activations, now)).toEqual(['expired-1', 'working-then-expired', 'expired-2'])

  const summary = summariseActivation(prepared, profiles, activations, now)
  expect(summary.activated).toBe(1)
  expect(summary.waiting).toBe(2)
  expect(summary.invited).toBe(5)
  expect(summary.expired).toBe(3)
  expect(summary.activated + summary.invited + summary.waiting).toBe(prepared.length)
})

test('once a fresh link is issued the adviser leaves the list, and returns to it if that link is withdrawn', () => {
  const prepared = ['a']
  const profiles = [{ id: 'a', import_pending: true }]
  expect(expiredInviteIds(prepared, profiles, [{ profile_id: 'a', ...expiredLink }], now)).toEqual(['a'])

  const fresh = { profile_id: 'a', sent_at: '2026-12-21T11:59:00Z', expires_at: '2027-01-04T11:59:00Z', used_at: null }
  expect(expiredInviteIds(prepared, profiles, [{ profile_id: 'a', ...expiredLink }, fresh], now)).toEqual([])

  // Withdrawn because its email was not accepted: closed at the moment of withdrawal.
  const withdrawn = { ...fresh, expires_at: '2026-12-21T11:59:30Z' }
  expect(expiredInviteIds(prepared, profiles, [{ profile_id: 'a', ...expiredLink }, withdrawn], now)).toEqual(['a'])

  // And nothing is listed after they activate.
  expect(expiredInviteIds(prepared, [{ id: 'a', import_pending: false }], [{ profile_id: 'a', ...expiredLink }], now)).toEqual([])
})

test('nobody is listed when nothing has expired', () => {
  expect(expiredInviteIds([], [], [], now)).toEqual([])
  expect(expiredInviteIds(['a'], [{ id: 'a', import_pending: true }], [], now)).toEqual([])
  expect(summariseActivation(['a'], [{ id: 'a', import_pending: true }], [{ profile_id: 'a', ...workingLink }], now).expired).toBe(0)
})
