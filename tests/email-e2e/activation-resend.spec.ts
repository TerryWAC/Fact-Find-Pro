import { test, expect } from '@playwright/test'

const mock = 'http://127.0.0.1:45439'

/**
 * Replacing expired activation links when the mail provider misbehaves.
 * A fresh link whose email was never accepted must not leave the adviser
 * showing as invited: it is withdrawn, and the next run emails them.
 */
test('a fresh link whose email is refused is withdrawn, so the adviser is emailed on the next run', async ({ page, request }) => {
  await request.post(`${mock}/test/reset-activation`)
  await request.post(`${mock}/test/email-scenario`, { data: {} })
  await page.goto('/login?redirectTo=%2Fadmin%2Fimports')
  await page.getByLabel('Email address', { exact: true }).fill('admin@example.test')
  await page.getByLabel('Password', { exact: true }).fill('PreviewOnly!')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()

  // The first invitation goes out, then runs out unused.
  await page.getByTestId('invite-all').click()
  await page.getByTestId('confirm-invite-all').click()
  await expect(page.getByRole('dialog')).toContainText('Finished. 1 sent of 1.')
  await page.getByRole('button', { name: 'Close and refresh' }).click()
  await request.post(`${mock}/test/expire-activations`)

  const adviser = page.getByRole('link', { name: /Morgan Prepared/ })
  const runFreshLinks = async () => {
    await page.reload()
    await expect(adviser).toContainText('Link expired')
    await page.getByTestId('reinvite-expired').click()
    await page.getByTestId('confirm-reinvite-expired').click()
  }

  // The provider refuses the email outright.
  await request.post(`${mock}/test/email-scenario`, { data: { failActivation: true } })
  await runFreshLinks()
  await expect(page.getByRole('dialog')).toContainText('Finished. 0 sent, 1 need attention of 1.')
  await expect(page.getByRole('dialog')).toContainText('Morgan Prepared')
  await page.getByRole('button', { name: 'Close and refresh' }).click()
  // The undelivered link was withdrawn: still expired, still on the list.
  await expect(adviser).toContainText('Link expired')
  await expect(page.getByTestId('expired-links-note')).toContainText('1 adviser has not activated and their link has expired')

  // The provider rate limits: the run stops instead of pushing on.
  await request.post(`${mock}/test/email-scenario`, { data: { throttleActivation: true } })
  await runFreshLinks()
  await expect(page.getByRole('dialog')).toContainText('Stopped early.')
  await expect(page.getByRole('dialog')).toContainText('1 adviser still needs a fresh link')
  await page.getByRole('button', { name: 'Close and refresh' }).click()
  await expect(adviser).toContainText('Link expired')

  // The provider recovers: exactly one email, to the right person, with a working link address.
  await request.post(`${mock}/test/email-scenario`, { data: {} })
  await runFreshLinks()
  await expect(page.getByRole('dialog')).toContainText('Finished. 1 sent of 1.')
  await page.getByRole('button', { name: 'Close and refresh' }).click()
  await expect(adviser).toContainText('Invited')
  await expect(page.getByTestId('reinvite-expired')).toHaveCount(0)

  const state = await (await request.get(`${mock}/test/email-state`)).json()
  const delivered = (state.mail as { subject?: string; to?: string[]; text?: string }[]).filter((item) => /account is ready/i.test(item.subject ?? ''))
  expect(delivered).toHaveLength(1)
  expect(delivered[0].to).toEqual(['prepared@example.test'])
  expect(delivered[0].text).toMatch(/http:\/\/localhost:3008\/activate\/[A-Za-z0-9_-]{40,}/)
})
