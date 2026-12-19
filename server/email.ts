import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2'
import { hosted } from './environment'
let ses: SESv2Client
export async function sendMail(to: string, subject: string, text: string) {
  const { region, sender } = hosted()
  ses ??= new SESv2Client({ region, maxAttempts: 2 })
  const result = await ses.send(
    new SendEmailCommand({
      FromEmailAddress: sender,
      Destination: { ToAddresses: [to] },
      Content: {
        Simple: { Subject: { Data: subject }, Body: { Text: { Data: text } } },
      },
    }),
  )
  if (!result.MessageId) throw Error('SES did not acknowledge delivery')
}
export async function securityNotice(email: string, message: string) {
  try {
    await sendMail(
      email,
      'Kubicle account update',
      message + ' If you did not request this, contact support immediately.',
    )
  } catch {
    console.error(JSON.stringify({ event: 'account_notice_failed' }))
  }
}
