import { test, expect } from '@playwright/test'
test('Juice page, reduced motion, FAQ, sign in and registration routes', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page).toHaveTitle('Kubicle — Your job search, in focus.')
  await expect(
    page.getByRole('banner').getByRole('link', { name: 'Kubicle home' }),
  ).toHaveText('Kubicle')
  await expect(page.locator('footer .giant')).toHaveText('Kubicle')
  await expect(
    page.getByRole('heading', { name: 'Your job search, in focus.' }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Pause illustrations' }),
  ).toHaveCount(0)
  const menu = page.getByRole('button', { name: 'Open menu' })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('navigation').getByText('Features').click()
  await page.getByRole('button', { name: 'Reminders' }).click()
  await expect(page.getByText('Send portfolio')).toBeVisible()
  await page.getByText('Do I have to connect Gmail?').click()
  await expect(page.getByText(/Paste a single application/)).toBeVisible()
  await page.getByRole('banner').getByText('Sign in').click()
  await expect(
    page.getByRole('heading', { name: 'Welcome back' }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: 'Kubicle home' })).toHaveText(
    'Kubicle',
  )
  await page.reload()
  await expect(page.getByLabel('Email address')).toBeVisible()
  await page.getByText('Forgot password?').click()
  await expect(page.getByLabel('Local recovery key')).toBeVisible()
  await page.getByRole('link', { name: 'Back to site' }).click()
  await page.getByRole('main').getByText('Get started').first().click()
  await expect(
    page.getByRole('heading', { name: 'Create your account' }),
  ).toBeVisible()
  expect(errors).toEqual([])
})
