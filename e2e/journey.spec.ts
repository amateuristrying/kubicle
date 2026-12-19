import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'
test('sign up, apply, interview, refresh, sign out, sign back in', async ({
  page,
}) => {
  const email = randomUUID() + '@example.test',
    password = randomUUID()
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })
  const nav = (name: string) =>
    page.getByRole('navigation').getByRole('link', { name, exact: true })
  const field = (name: string) => page.getByLabel(name, { exact: true })
  const fillLogin = async () => {
    await field('Email address').fill(email)
    await field('Password').fill(password)
  }
  await page.goto('/')
  await page
    .getByRole('main')
    .getByRole('link', { name: 'Get started' })
    .first()
    .click()
  await expect(page.getByText('Local workspace')).toBeVisible()
  await fillLogin()
  await button('Create account').click()
  await expect(page.getByRole('link', { name: 'Connect Gmail' })).toBeVisible()
  await button('Add manually').click()
  await field('Company').fill('Orbit Works')
  await field('Job title').fill('Product Designer')
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Add application' })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Product Designer' }),
  ).toBeVisible()
  await nav('Applications').click()
  await page.getByRole('link', { name: /Product Designer Orbit Works/ }).click()
  await button('Change stage').click()
  await page
    .getByRole('combobox', { name: 'New stage' })
    .selectOption('INTERVIEW')
  await button('Update stage').click()
  await expect(button('Change stage')).toContainText('Interview')
  await button('Set reminder').click()
  await field('Description').fill('Portfolio review')
  await button('Save reminder').click()
  await expect(
    page.getByText('Portfolio review', { exact: true }),
  ).toBeVisible()
  await nav('Home').click()
  const verify = async () => {
    await expect(
      page.getByText('Portfolio review', { exact: true }),
    ).toBeVisible()
    await expect(
      page.getByText('Applied → Interview', { exact: true }),
    ).toBeVisible()
    await expect(
      page.getByRole('link', {
        name: 'Product Designer Orbit Works Interview',
      }),
    ).toBeVisible()
    expect(
      await page.evaluate(() => document.body.scrollWidth <= window.innerWidth),
    ).toBeTruthy()
  }
  await verify()
  await page.reload()
  await verify()
  await nav('Profile').click()
  await button('Sign out').click()
  await expect(
    page.getByRole('heading', { name: 'Welcome back' }),
  ).toBeVisible()
  await fillLogin()
  await button('Sign in').click()
  await verify()
  await page
    .getByRole('link', { name: 'Product Designer Orbit Works Interview' })
    .click()
  await button('Complete').click()
  await expect(page.getByText('No reminders scheduled.')).toBeVisible()
  await nav('Profile').click()
  await button('Delete account').click()
  await field('Current password').fill(password)
  await field('Type DELETE to confirm').fill('DELETE')
  await button('Permanently delete account').click()
  await expect(button('Create account')).toBeVisible()
})

test('Email review, timeline, follow-up draft and company search', async ({
  page,
}) => {
  await page.goto('/')
  await page
    .getByRole('main')
    .getByRole('link', { name: 'Get started' })
    .first()
    .click()
  const field = (name: string) => page.getByLabel(name, { exact: true })
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })
  const email = randomUUID() + '@example.test',
    password = randomUUID()
  await field('Email address').fill(email)
  await field('Password').fill(password)
  await button('Create account').click()
  const paste = async (subject: string, body: string) => {
    await page.getByRole('link', { name: 'Connect Gmail' }).click()
    await button('Paste an email').click()
    await field('Subject').fill(subject)
    await field('Email text').fill(body)
    await button('Preview match').click()
  }
  await paste(
    'Your application for Designer at Orbit Works',
    'Thanks for applying.\nJob description: Design maps.',
  )
  await expect(field('Company')).toHaveValue('Orbit Works')
  await expect(field('Job title')).toHaveValue('Designer')
  await button('Import application').click()
  await expect(page.getByText('Awaiting further response')).toBeVisible()
  await page.getByRole('navigation').getByText('Home').click()
  await paste(
    'Re: Your application for Designer at Orbit Works',
    'The hiring team would like to see a portfolio.',
  )
  await button('Add to timeline').click()
  await expect(
    page.getByText('Reply received', { exact: false }).first(),
  ).toBeVisible()
  await page.reload()
  await page.getByText('Request a follow-up').click()
  await expect(field('Follow-up draft')).toHaveValue(/Orbit Works/)
  await button('Save to notes').click()
  await expect(page.getByText('Saved to private notes.')).toBeVisible()
  expect(
    await page.evaluate(() => document.body.scrollWidth <= window.innerWidth),
  ).toBeTruthy()
  await page.getByRole('navigation').getByText('Companies').click()
  await field('Search').fill('maps')
  await page.getByRole('link', { name: /Orbit Works/ }).click()
  await page.getByText('Designer · Pasted email').click()
  await expect(page.getByText('Design maps.', { exact: true })).toBeVisible()
  await page.getByRole('navigation').getByText('Profile').click()
  await button('Delete account').click()
  await field('Current password').fill(password)
  await field('Type DELETE to confirm').fill('DELETE')
  await button('Permanently delete account').click()
  await expect(button('Create account')).toBeVisible()
})
