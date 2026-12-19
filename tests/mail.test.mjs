import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detect, query, nextStep } from '../lib/mail.ts'

test('Finds applications and labelled descriptions without quoted text', () => {
  const m = detect(
    'Your application for Product Designer at Orbit Works',
    'Thank you for applying.\nJob description: Design maps\nOn Tue Alex wrote:\nOld news',
  )
  assert.equal(m.company, 'Orbit Works')
  assert.equal(m.title, 'Product Designer')
  assert.equal(m.signal, 'Applied')
  assert.equal(m.description, 'Design maps')
  assert.doesNotMatch(m.excerpt, /Old news/)
  assert.equal(nextStep('APPLIED'), 'Awaiting further response')
  assert.match(query, /newer_than:90d/)
})
test('Recognizes LinkedIn confirmations and later updates', () => {
  assert.equal(
    detect(
      'Your application was sent to Orbit Works',
      'Role: Engineer',
      'LinkedIn',
    ).company,
    'Orbit Works',
  )
  for (const [subject, signal] of [
    ['Interview invitation', 'Interview'],
    ['Your application', 'Reply received'],
    ['Job offer', 'Offer received'],
    ['Your application was unsuccessful', 'Rejection'],
  ]) {
    assert.equal(
      detect(subject, 'Thanks for your interest in this position.').signal,
      signal,
    )
  }
})
test('Skips non-job mail and promotional listings', () => {
  for (const subject of [
    'Your application for a credit card',
    'Thank you for applying for a scholarship',
    'Your application status',
    'Job alert: interview invitation tips',
    'Lunch?',
  ]) {
    assert.equal(detect(subject, 'Here is your latest update.'), undefined)
  }
})
