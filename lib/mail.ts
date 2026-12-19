export const phrases = [
  'thank you for applying',
  'thanks for applying',
  'application received',
  'your application',
  'application submitted',
  'application for',
  'interview invitation',
  'invite you to interview',
  'interview request',
  'technical assessment',
  'job offer',
]
export const query =
  'newer_than:90d -in:sent -in:drafts -category:promotions {' +
  phrases.map((p) => '"' + p + '"').join(' ') +
  '}'
export const signals = [
  'Applied',
  'Reply received',
  'Screening',
  'Interview',
  'Assessment',
  'Offer received',
  'Rejection',
] as const
export type Signal = (typeof signals)[number]
export type Match = {
  source_key: string
  thread_key: string | null
  subject: string
  sender: string
  excerpt: string
  signal: Signal
  received_at: string
}
export type Suggestion = Match & {
  company: string
  title: string
  description: string
  proof?: string
}
export type Mail = Match & { application_id: string }
export function detect(subject: string, body: string, sender = '') {
  const excerpt = body
    .replace(/\r/g, '')
    .split(
      /\n(?:On .{1,240} wrote:|>|-{2,}\s*Original Message|Unsubscribe\b)/i,
    )[0]
    .trim()
  const text = (subject + '\n' + excerpt.slice(0, 4000)).replace(/[ \t]+/g, ' ')
  const lead = text.slice(0, 750)
  if (!phrases.some((p) => text.toLowerCase().includes(p))) return
  if (
    /\b(?:job alerts?|jobs for you|recommended jobs|jobs you may|credit card|visa|scholarship|loan|mortgage|admissions?|rental|university admission|insurance claim|application fee|grant application|application for a grant)\b/i.test(
      lead,
    )
  )
    return
  const pair = text.match(
    /(?:applying (?:for |to )?|application (?:for |to )?|interview (?:for |invitation[: –-]+)|position[: ]+|role[: ]+|assessment for |job offer[: –-]+)(?:the )?([^!?\n|]{2,125}?) (?:at|with|@) ([^\n!?|]{2,120}?)(?=[.!](?:\s|$)|, | [–—-] |\n|$)/i,
  )
  const company = (
    text.match(/^(?:company|employer):\s*([^\n]+)/im)?.[1] ||
    pair?.[2] ||
    text.match(
      /(?:application (?:was sent to|at|with|to)|applying to|interview with) ([^\n!?|]{2,120}?)(?=[.!](?:\s|$)|, | [–—-] |\n|$)/i,
    )?.[1] ||
    ''
  )
    .trim()
    .slice(0, 140)
  const title = (
    text.match(/^(?:role|position|job title):\s*([^\n]+)/im)?.[1] ||
    pair?.[1] ||
    text.match(
      /(?:application for|applied for|for the) (?:the )?([^\n!?.]{2,115}?) (?:role|position)\b/i,
    )?.[1] ||
    ''
  )
    .replace(/ (?:role|position)$/i, '')
    .trim()
    .slice(0, 160)
  if (
    !pair &&
    !/\b(?:applying|recruit(?:ing|er|ment)|hiring|position|role|job|interview|assessment|careers|talent|candidate|applicant)\b/i.test(
      lead + ' ' + sender,
    ) &&
    !/your application was sent to/i.test(lead)
  )
    return
  const signal: Signal =
    /(?:not (?:be )?(?:moving|move|proceed|selected)|other candidates|decided against|unsuccessful|regret to inform)/i.test(
      lead,
    )
      ? 'Rejection'
      : /(?:job offer|pleased to offer|offer letter)/i.test(lead)
        ? 'Offer received'
        : /(?:interview (?:invitation|request|confirmation|scheduled)|(?:invite|inviting|schedule|arrange|confirm|book|join|available for).{0,65}\binterview\b)/i.test(
              lead,
            )
          ? 'Interview'
          : /(?:technical assessment|complete.{0,32}assessment|coding challenge)/i.test(
                lead,
              )
            ? 'Assessment'
            : /(?:phone screen|screening call)/i.test(lead)
              ? 'Screening'
              : /(?:applying|application (?:was sent to|submitted|received|has been submitted)|received your application)/i.test(
                    lead,
                  )
                ? 'Applied'
                : 'Reply received'
  const description =
    excerpt
      .match(
        /(?:^|\n)(?:job description|about the role|role description)[:\s]+([\s\S]{1,4000})/i,
      )?.[1]
      .split(
        /\n(?:best(?: regards)?|regards|sincerely|thanks|privacy policy|unsubscribe)\b/i,
      )[0]
      .trim() || ''
  return {
    subject: subject.trim().slice(0, 250) || 'Application update',
    sender: sender.trim().slice(0, 250),
    excerpt: excerpt.slice(0, 600),
    company,
    title,
    description,
    signal,
  }
}
export function nextStep(stage: string) {
  switch (stage) {
    case 'APPLIED':
    case 'ACKNOWLEDGED':
      return 'Awaiting further response'
    case 'SCREENING':
      return 'Prepare for screening'
    case 'INTERVIEW':
      return 'Confirm your interview details'
    case 'ASSESSMENT':
      return 'Check the assessment deadline'
    case 'OFFER':
      return 'Review the offer'
    default:
      return ''
  }
}

export const mailStage = {
  Applied: 'APPLIED',
  'Reply received': 'ACKNOWLEDGED',
  Screening: 'SCREENING',
  Interview: 'INTERVIEW',
  Assessment: 'ASSESSMENT',
  'Offer received': 'OFFER',
  Rejection: 'REJECTED',
} as const
