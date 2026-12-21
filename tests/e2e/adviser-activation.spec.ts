import { test, expect } from '@playwright/test'

/**
 * Activation of a prepared adviser, end to end against the isolated preview:
 * an admin issues the link, the adviser activates with it, lands signed in on
 * their dashboard, and the link cannot be used twice.
 */
test('admin invites a prepared adviser and the adviser activates with the one-time link', async ({ page, browser }, testInfo) => {
  // The desktop and mobile projects share one preview server; start from a prepared, uninvited adviser.
  await page.request.post('http://127.0.0.1:45439/test/reset-activation')
  await page.goto('/login?redirectTo=/admin/imports')
  await page.getByLabel('Email', { exact: false }).fill('admin@example.test')
  await page.getByLabel('Password', { exact: true }).fill('PreviewOnly!')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()

  // Directory shows what is waiting and offers the bulk invite.
  const panel = page.getByTestId('activation-panel')
  await expect(panel).toContainText('1 prepared adviser has not been invited yet')
  await expect(page.getByTestId('invite-all')).toBeEnabled()
  await expect(page.getByRole('link', { name: /Morgan Prepared/ })).toContainText('Not invited')

  // Issue one link from the adviser's page.
  await page.getByRole('link', { name: /Morgan Prepared/ }).click()
  await expect(page.getByTestId('activation-card')).toContainText('No activation link has been sent')
  await page.getByTestId('invite-adviser').click()
  await expect(page.getByRole('dialog')).toContainText('prepared@example.test')
  await page.getByTestId('confirm-invite').click()
  const issued = page.getByTestId('activation-link')
  await expect(issued).toBeVisible()
  const activationUrl = (await issued.locator('p.font-mono').innerText()).trim()
  expect(activationUrl).toMatch(/^http:\/\/localhost:3008\/activate\/[A-Za-z0-9_-]{40,}$/)
  await page.reload()
  await expect(page.getByTestId('activation-card')).toContainText('Activation link sent')
  await expect(page.getByTestId('invite-adviser')).toHaveText(/Send a new activation link/)

  // The adviser opens the link in their own browser, with no admin session.
  const adviserContext = await browser.newContext()
  const adviser = await adviserContext.newPage()
  await adviser.goto(activationUrl)
  await expect(adviser.getByRole('heading', { name: 'Activate your FactFind Pro v2 account' })).toBeVisible()
  await expect(adviser.getByLabel('Full name')).toHaveValue('Morgan Prepared')
  await expect(adviser.getByLabel('Company name')).toHaveValue('Morgan Financial')
  await expect(adviser.getByLabel('Email address')).toHaveValue('prepared@example.test')
  await expect(adviser.getByAltText('Supplied adviser photo')).toBeVisible()

  // Terms are required and passwords must match before anything happens.
  await adviser.getByLabel('Password', { exact: true }).fill('Activate-Me-2026')
  await adviser.getByLabel('Confirm password').fill('Activate-Me-2027')
  await adviser.getByRole('button', { name: 'Activate my account' }).click()
  await expect(adviser.getByText('Passwords do not match')).toBeVisible()
  await expect(adviser.getByText('You must accept the terms to activate your account')).toBeVisible()

  // A rejected submission clears the password boxes, as on any sign-up form.
  await adviser.getByLabel('Password', { exact: true }).fill('Activate-Me-2026')
  await adviser.getByLabel('Confirm password').fill('Activate-Me-2026')
  await adviser.getByLabel('Business location').fill('Leeds and remote')
  await adviser.getByLabel(/Send the client a PDF copy/).check()
  await adviser.getByLabel(/I confirm I am an FCA-authorised adviser/).check()
  await adviser.screenshot({ path: testInfo.outputPath('activation-form.png'), fullPage: true, animations: 'disabled' })
  await adviser.getByRole('button', { name: 'Activate my account' }).click()

  // Signed in and live, with the four links now public.
  await adviser.waitForURL(/\/dashboard/)
  await adviser.goto('/links')
  await expect(adviser.getByText(/\/f\/mortgage\/reservedmock/)).toBeVisible()
  await expect(adviser.getByText('Active').first()).toBeVisible()

  // The link is single use.
  await adviser.goto(activationUrl)
  await expect(adviser.getByRole('heading', { name: 'This account has already been activated' })).toBeVisible()
  await adviserContext.close()

  // The admin sees the result without doing anything else.
  await page.goto('/admin/imports')
  await expect(page.getByRole('link', { name: /Morgan Prepared/ })).toContainText('Activated')
  await expect(page.getByTestId('invite-all')).toBeDisabled()
  await expect(page.getByTestId('activation-panel')).toContainText('Every prepared adviser has been sent an activation link')
})

test('bulk invite works through everyone waiting and reports the planned total throughout', async ({ page }) => {
  await page.request.post('http://127.0.0.1:45439/test/reset-activation')
  await page.goto('/login?redirectTo=/admin/imports')
  await page.getByLabel('Email', { exact: false }).fill('admin@example.test')
  await page.getByLabel('Password', { exact: true }).fill('PreviewOnly!')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()

  await page.getByTestId('invite-all').click()
  await expect(page.getByRole('dialog')).toContainText('Email activation links to 1 advisers?')
  await page.getByTestId('confirm-invite-all').click()
  // The page revalidates mid-run; the dialog keeps the total it started with.
  await expect(page.getByRole('dialog')).toContainText('Finished. 1 sent of 1.')
  await page.getByRole('button', { name: 'Close and refresh' }).click()
  await expect(page.getByTestId('activation-panel')).toContainText('Every prepared adviser has been sent an activation link')
  await expect(page.getByRole('link', { name: /Morgan Prepared/ })).toContainText('Invited')
})

test('a malformed or unknown activation link explains itself without touching any account', async ({ page }) => {
  await page.goto('/activate/not-a-real-token')
  await expect(page.getByRole('heading', { name: 'This activation link is not valid' })).toBeVisible()
  await page.goto(`/activate/${'a'.repeat(43)}`)
  await expect(page.getByRole('heading', { name: 'This activation link is not valid' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Go to sign in' })).toBeVisible()
})

test('expired links are replaced in bulk, only for advisers whose link ran out, and the fresh link works', async ({ page, browser }) => {
  await page.request.post('http://127.0.0.1:45439/test/reset-activation')
  await page.goto('/login?redirectTo=/admin/imports')
  await page.getByLabel('Email', { exact: false }).fill('admin@example.test')
  await page.getByLabel('Password', { exact: true }).fill('PreviewOnly!')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()

  // Nobody has been invited, so there is nothing to replace.
  await expect(page.getByTestId('activation-panel')).toContainText('1 prepared adviser has not been invited yet')
  await expect(page.getByTestId('reinvite-expired')).toHaveCount(0)

  // Invite once. A working link is not offered a replacement.
  await page.getByTestId('invite-all').click()
  await page.getByTestId('confirm-invite-all').click()
  await expect(page.getByRole('dialog')).toContainText('Finished. 1 sent of 1.')
  await page.getByRole('button', { name: 'Close and refresh' }).click()
  await expect(page.getByRole('link', { name: /Morgan Prepared/ })).toContainText('Invited')
  await expect(page.getByTestId('reinvite-expired')).toHaveCount(0)
  await expect(page.getByTestId('expired-links-note')).toHaveCount(0)

  // The 14 days pass without the adviser activating.
  await page.request.post('http://127.0.0.1:45439/test/expire-activations')
  await page.reload()
  await expect(page.getByRole('link', { name: /Morgan Prepared/ })).toContainText('Link expired')
  await expect(page.getByTestId('expired-links-note')).toContainText('1 adviser has not activated and their link has expired')
  // First invitations stay as they were: everyone has had one.
  await expect(page.getByTestId('invite-all')).toBeDisabled()
  await expect(page.getByTestId('activation-panel')).toContainText('Every prepared adviser has been sent an activation link')

  // Nothing is sent until the admin confirms.
  const before = await (await page.request.get('http://127.0.0.1:45439/test/email-state')).json()
  const activationEmails = (state: { emailLog: { template_key: string }[] }) => state.emailLog.filter((row) => row.template_key === 'adviser_activation').length
  await page.getByTestId('reinvite-expired').click()
  await expect(page.getByRole('dialog')).toContainText('Email fresh activation links to 1 adviser?')
  await page.getByRole('button', { name: 'Cancel' }).click()
  const afterCancel = await (await page.request.get('http://127.0.0.1:45439/test/email-state')).json()
  expect(activationEmails(afterCancel)).toBe(activationEmails(before))

  // Confirmed: one fresh link, one email, and the adviser shows as invited again.
  await page.getByTestId('reinvite-expired').click()
  await page.getByTestId('confirm-reinvite-expired').click()
  await expect(page.getByRole('dialog')).toContainText('Finished. 1 sent of 1.')
  await page.getByRole('button', { name: 'Close and refresh' }).click()
  await expect(page.getByRole('link', { name: /Morgan Prepared/ })).toContainText('Invited')
  await expect(page.getByTestId('reinvite-expired')).toHaveCount(0)
  const afterSend = await (await page.request.get('http://127.0.0.1:45439/test/email-state')).json()
  expect(activationEmails(afterSend)).toBe(activationEmails(before) + 1)

  // The adviser's page shows a live link again, and a newly issued link opens the activation form.
  await page.getByRole('link', { name: /Morgan Prepared/ }).click()
  await expect(page.getByTestId('activation-card')).toContainText('Activation link sent')
  await page.getByTestId('invite-adviser').click()
  await page.getByTestId('confirm-invite').click()
  const activationUrl = (await page.getByTestId('activation-link').locator('p.font-mono').innerText()).trim()
  expect(activationUrl).toMatch(/^http:\/\/localhost:3008\/activate\/[A-Za-z0-9_-]{40,}$/)
  const adviserContext = await browser.newContext()
  const adviser = await adviserContext.newPage()
  await adviser.goto(activationUrl)
  await expect(adviser.getByRole('heading', { name: 'Activate your FactFind Pro v2 account' })).toBeVisible()
  await adviserContext.close()
})

test('a prepared adviser who tries to sign up again is told to use their activation link', async ({ page }) => {
  await page.request.post('http://127.0.0.1:45439/test/reset-activation')
  const fillSignup = async (email: string) => {
    await page.goto('/signup')
    await page.getByLabel('Full name', { exact: true }).fill('Morgan Prepared')
    await page.getByLabel('Company name', { exact: true }).fill('Morgan Financial')
    await page.getByLabel('Email address', { exact: true }).fill(email)
    await page.getByLabel('Phone number', { exact: true }).fill('07700900123')
    await page.getByLabel('Password', { exact: true }).fill('Activate-Me-2026')
    await page.getByLabel('Confirm password', { exact: true }).fill('Activate-Me-2026')
    await page.getByRole('checkbox').check()
    await page.getByRole('button', { name: /Create (my )?account/i }).click()
  }

  // Their account is already waiting: the form says what to do instead of failing obscurely.
  await fillSignup('  Prepared@Example.Test ')
  const message = page.getByText(/has already been set up for you/)
  await expect(message).toBeVisible()
  await expect(message).toContainText('Open the activation email we sent to this address')
  await expect(message).toContainText('we will send you a fresh one')
  await expect(page).toHaveURL(/\/signup$/)

  // Anyone else goes down the ordinary sign-up path and never sees that message.
  await fillSignup('someone.new@example.test')
  await expect(page.getByText(/has already been set up for you/)).toHaveCount(0)
})
