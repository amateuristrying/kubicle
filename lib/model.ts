export const stages = [
  'SAVED',
  'APPLIED',
  'ACKNOWLEDGED',
  'SCREENING',
  'INTERVIEW',
  'ASSESSMENT',
  'OFFER',
  'ACCEPTED',
  'REJECTED',
  'WITHDRAWN',
] as const
export type Stage = (typeof stages)[number]
export const closed = (s: string) =>
  ['ACCEPTED', 'REJECTED', 'WITHDRAWN'].includes(s)
export const consequential = (s: string) => closed(s) || s === 'OFFER'
export const label = (s: string) => s[0] + s.slice(1).toLowerCase()
const regular = [
  'SCREENING',
  'INTERVIEW',
  'ASSESSMENT',
  'OFFER',
  'REJECTED',
  'WITHDRAWN',
]
export function destinations(s: Stage) {
  if (closed(s)) return []
  if (s === 'OFFER') return ['ACCEPTED', 'REJECTED', 'WITHDRAWN', 'INTERVIEW']
  if (s === 'SAVED')
    return ['APPLIED', 'SCREENING', 'INTERVIEW', 'ASSESSMENT', 'WITHDRAWN']
  return [
    ...(s === 'APPLIED' ? ['ACKNOWLEDGED'] : []),
    ...regular.filter((v) => v !== s),
  ]
}
export type Company = {
  overview: string | null
  id: string
  name: string
  industry: string | null
  location: string | null
  website: string | null
  notes: string | null
}
export type Job = {
  id: string
  company_id: string
  title: string
  url: string | null
  description: string | null
  location: string | null
  employment: string | null
  salary: string | null
  currency: string | null
  period: string | null
  source: string | null
}
export type Application = {
  id: string
  job_id: string
  stage: Stage
  applied_on: string | null
  archived_at: string | null
  updated_at: string
  created_at: string
}
export type Reminder = {
  id: string
  application_id: string
  description: string
  kind: string
  due_at: string
  status: string
}
export type Activity = {
  id: string
  application_id: string
  actor: string
  kind: string
  detail: string
  previous_stage: string | null
  next_stage: string | null
  created_at: string
}
export type Profile = {
  display_name: string | null
  location: string | null
  time_zone: string
  skills: string | null
  salary: string | null
  interests: string | null
  experience: string | null
}
export type Note = {
  id: string
  kind: string
  content: string
  done: boolean
  application_id: string
  created_at: string
}
export type Workspace = {
  gmail: { configured: boolean; email: string | null }
  mail: import('./mail').Mail[]
  filesEnabled: boolean
  documents: {
    id: string
    application_id: string
    name: string
    created_at: string
  }[]
  notes: Note[]
  saved: { id: string; job_id: string }[]
  contacts: { application_id: string; contact: string }[]
  conversations: { application_id: string; draft: string }[]
  user: { id: string; email: string }
  revision: number
  profile: Profile | null
  companies: Company[]
  jobs: Job[]
  applications: Application[]
  events: Activity[]
  reminders: Reminder[]
}
export type Reply = {
  workspace: Workspace | null
  local: boolean
  id?: string
  key?: string
  verify?: boolean
  download?: string
}
