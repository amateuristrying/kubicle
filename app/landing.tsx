'use client'

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import {
  ArrowUpRight,
  ArrowUp,
  CalendarDays,
  Mail,
  NotebookPen,
  Bookmark,
  Menu,
  X,
  Plus,
} from 'lucide-react'
import { Brand } from './ui'
import { DotArt, MotionButton } from './art'

const navigation = [
  ['scan', 'How it works'],
  ['organize', 'Features'],
  ['faq', 'FAQs'],
  ['save', 'Privacy'],
]
export const publicRoutes = ['landing', 'top', ...navigation.map(([id]) => id)]
const cards = [
  [
    Mail,
    'Scanning',
    'Applications',
    'Review job emails and turn them into applications.',
  ],
  [
    CalendarDays,
    'Tracking',
    'Interviews',
    'Keep upcoming interviews and follow-ups in sight.',
  ],
  [
    Bookmark,
    'Saving',
    'Saved jobs',
    'Keep the posting and job description together.',
  ],
  [
    NotebookPen,
    'Preparing',
    'Private notes',
    'Collect questions and research for each company.',
  ],
] as const
const samples = {
  Timeline: [
    ['Applied', '04 Mar'],
    ['Reply received', '06 Mar'],
    ['Phone screen', '10 Mar'],
    ['Interview', '14 Mar'],
    ['Follow-up', '17 Mar'],
  ],
  Reminders: [
    ['Send portfolio', '09 Mar'],
    ['Prepare questions', '10 Mar'],
    ['Confirm interview', '12 Mar'],
    ['Review notes', '13 Mar'],
    ['Write follow-up', '17 Mar'],
  ],
  Companies: [
    ['Orbit Works', 'Interview'],
    ['Field Studio', 'Applied'],
    ['Northline', 'Screening'],
    ['Index Press', 'Saved'],
    ['Sora Labs', 'Interview'],
  ],
}
const questions = [
  [
    'Do I have to connect Gmail?',
    'No. Paste a single application email to preview it in your browser, or enter a company and role manually.',
  ],
  [
    'What can Kubicle read in Gmail?',
    'Connecting Gmail grants read-only access to the mailbox. Searches run on request and check up to 40 keyword matches from the last 90 days. You choose which details to import.',
  ],
  [
    'Will Kubicle send emails for me?',
    'No. You can draft a follow-up, save it to your notes or copy it into your email app to send yourself.',
  ],
  [
    'Can I take my data with me?',
    'Yes. In Profile, choose Export data and confirm your password to download your workspace as JSON.',
  ],
]
function Crosses() {
  return (
    <>
      <i className="cross" />
      <i className="cross end" />
    </>
  )
}
function Band({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children: ReactNode
}) {
  return (
    <section className="sheet feature" id={id}>
      <div className="band-head">
        <h2>{title}</h2>
        <span className="rule" />
        <Crosses />
      </div>
      <div className="band-body">{children}</div>
    </section>
  )
}
function SampleTimeline() {
  const [selected, set] = useState<keyof typeof samples>('Timeline')
  const list = useRef<HTMLUListElement>(null)
  useLayoutEffect(() => {
    const mm = gsap.matchMedia()
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.from(list.current!.children, {
        opacity: 0,
        y: 8,
        stagger: 0.045,
        duration: 0.37,
        ease: 'power2.out',
      })
    })
    return () => mm.revert()
  }, [selected])
  return (
    <div className="organizer" role="group" aria-label="Sample workspace">
      <div>
        {(Object.keys(samples) as (keyof typeof samples)[]).map((key) => (
          <button
            key={key}
            aria-pressed={key === selected}
            onClick={() => set(key)}
          >
            {key}
          </button>
        ))}
      </div>
      <ul ref={list} aria-live="polite">
        {samples[selected].map(([name, value]) => (
          <li key={name}>
            {name}
            <span />
            {value}
          </li>
        ))}
      </ul>
    </div>
  )
}

const pixels = [
  '......111111111.....',
  '......1111111111....',
  '......1111111111....',
  '......1111111111....',
  '......1111111111....',
  '....221111111111....',
  '...2222111111111....',
  '...2222221111111....',
  '...2222222111111....',
  '....222222221111....',
  '.....222222222......',
  '......22222222......',
  '.......222222.......',
  '.......222222.......',
  '.......222222.......',
]
function DocumentArt() {
  return (
    <div className="doc-window" aria-hidden>
      <div className="doc-tools">
        <span>● ● ●</span>
        <Brand />
      </div>
      <svg viewBox="0 0 200 150" className="doc-art">
        {pixels.map((line, i) => (
          <g key={i}>
            {Array.from(line, (ch, j) =>
              ch === '.' ? null : (
                <rect
                  key={j}
                  x={10 * j + 1}
                  y={10 * i + 1}
                  width={8}
                  height={8}
                  fill={ch === '2' ? '#171717' : '#cdd9f6'}
                />
              ),
            )}
          </g>
        ))}
      </svg>
    </div>
  )
}
export function Landing({
  signedIn,
  route,
  paused,
  toggle,
}: {
  signedIn: boolean
  route: string
  paused: boolean
  toggle: () => void
}) {
  const root = useRef<HTMLDivElement>(null)
  const [menu, open] = useState(false)
  const signIn = signedIn ? '#home' : '#signin',
    start = signedIn ? '#home' : '#signup'
  useLayoutEffect(() => {
    gsap.registerPlugin(ScrollTrigger)
    const mm = gsap.matchMedia()
    mm.add(
      '(prefers-reduced-motion: no-preference)',
      () => {
        const intro = gsap.timeline({ defaults: { ease: 'power3.out' } })
        intro
          .from('.mast .brand circle', {
            scale: 0,
            transformOrigin: 'center',
            stagger: 0.025,
            duration: 0.42,
          })
          .from('.hero-rule', { scaleX: 0, duration: 0.9 }, 0)
          .from(
            '.headline-line',
            {
              yPercent: 112,
              stagger: 0.105,
              duration: 0.88,
              ease: 'power4.out',
            },
            0.04,
          )
          .from(
            '.intro-copy > *',
            { y: 15, opacity: 0, duration: 0.7, stagger: 0.12 },
            0.32,
          )
        for (const band of root.current!.querySelectorAll('.feature')) {
          const tl = gsap.timeline({
            scrollTrigger: { trigger: band, start: 'top 94%', once: true },
          })
          tl.from(band.querySelector('.rule'), {
            scaleX: 0,
            duration: 0.9,
            ease: 'power3.out',
          })
            .from(
              band.querySelector('h2'),
              { y: 12, opacity: 0, duration: 0.59 },
              0,
            )
            .from(
              band.querySelectorAll(
                'article,.copy,.organizer,.doc-window,details',
              ),
              {
                y: 24,
                opacity: 0,
                duration: 0.76,
                ease: 'power3.out',
                stagger: 0.08,
              },
              0.16,
            )
        }
        gsap.from('.doc-art g', {
          opacity: 0,
          x: 5,
          duration: 0.4,
          stagger: 0.045,
          scrollTrigger: {
            trigger: '.doc-window',
            start: 'top 75%',
            once: true,
          },
        })
        gsap.from('.final-invite > :not(canvas)', {
          y: 20,
          opacity: 0,
          duration: 0.75,
          stagger: 0.13,
          scrollTrigger: {
            trigger: '.final-invite',
            start: 'top 80%',
            once: true,
          },
        })
        gsap.from('.giant span', {
          yPercent: 33,
          stagger: 0.04,
          ease: 'none',
          scrollTrigger: {
            trigger: '.giant',
            start: 'top bottom',
            end: 'bottom bottom',
            scrub: 0.4,
          },
        })
      },
      root,
    )
    return () => mm.revert()
  }, [])
  const cta = (
    <a className="jet" href={start}>
      {signedIn ? 'Open workspace' : 'Get started'}
      <ArrowUpRight />
    </a>
  )
  return (
    <div
      ref={root}
      className="juice"
      id="top"
      onKeyDown={(e) => {
        if (e.key === 'Escape') open(false)
      }}
    >
      <header className="mast">
        <div className="sheet mast-row">
          <a href="#top" aria-label="Kubicle home" onClick={() => open(false)}>
            <Brand />
          </a>
          <div
            className={'site-links' + (menu ? ' expanded' : '')}
            id="public-links"
            role="navigation"
            aria-label="Explore Kubicle"
          >
            {navigation.map(([key, name]) => (
              <a
                href={'#' + key}
                key={key}
                onClick={() => open(false)}
                aria-current={route === key ? 'location' : undefined}
              >
                {name}
              </a>
            ))}
          </div>
          <a className="jet enter-site" href={signIn}>
            {signedIn ? 'Open workspace' : 'Sign in'}
          </a>
          <button
            className="site-menu"
            aria-controls="public-links"
            aria-expanded={menu}
            aria-label={menu ? 'Close menu' : 'Open menu'}
            onClick={() => open(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      <main>
        <section className="sheet lead">
          <span className="hero-rule" />
          <span className="hero-rule bottom-rule" />
          <Crosses />
          <h1 aria-label="Your job search, in focus.">
            {['Your job', 'search,', 'in focus.'].map((line) => (
              <span className="headline-mask" key={line}>
                <span className="headline-line">{line}</span>
              </span>
            ))}
          </h1>
          <div className="intro-copy">
            <p>
              Track applications, prepare for interviews and keep every
              follow-up in sight.
            </p>
            {cta}
          </div>
          <div className="fig">
            <DotArt scene="portrait" paused={paused} />
            <MotionButton {...{ paused, toggle }} />
          </div>
        </section>
        <Band id="scan" title="Scan">
          <div className="scan-grid">
            {cards.map(([Icon, verb, name, copy]) => (
              <article key={name}>
                <span>
                  <Icon />
                </span>
                <small>{verb}</small>
                <h3>{name}</h3>
                <p>{copy}</p>
              </article>
            ))}
          </div>
          <div className="scan-view">
            <div className="copy">
              <p>Start with an email.</p>
              <small>
                Review a match, confirm the role and see each reply on the same
                timeline.
              </small>
            </div>
            <DotArt scene="landscape" paused={paused} />
          </div>
        </Band>
        <Band id="organize" title="Organize">
          <div className="copy">
            <p>Turn your job search into a clear timeline.</p>
            <small>
              Follow each application from the first reply to your next
              interview. Switch views to check reminders or revisit a company.
            </small>
          </div>
          <div className="sample">
            <SampleTimeline />
          </div>
        </Band>
        <Band id="save" title="Save">
          <div className="copy">
            <p>Your search stays private.</p>
            <small>
              Keep the emails you choose. Disconnect Gmail any time, export your
              workspace or delete your account from Profile.
            </small>
          </div>
          <div className="sample">
            <DocumentArt />
          </div>
        </Band>
        <Band id="faq" title="FAQs">
          <div className="copy">
            <p>Before you start.</p>
          </div>
          <div className="questions">
            {questions.map(([q, a]) => (
              <details key={q}>
                <summary>
                  {q}
                  <Plus />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </Band>
        <section className="sheet final-invite">
          <h2>
            Ready to bring focus
            <br />
            to your job search?
          </h2>
          {cta}
          <DotArt scene="wave" paused={paused} />
        </section>
      </main>
      <footer className="sheet">
        <div className="foot-grid">
          <a href="#top" aria-label="Return to top">
            <Brand />
          </a>
          <div>
            <h3>Explore</h3>
            {navigation.map(([id, name]) => (
              <a href={'#' + id} key={id}>
                {name}
              </a>
            ))}
          </div>
          <div>
            <h3>Workspace</h3>
            <a href={signIn}>{signedIn ? 'Open workspace' : 'Sign in'}</a>
            {!signedIn && <a href={start}>Create account</a>}
          </div>
          <div>
            <h3>Legal</h3>
            <a href="/privacy">Privacy policy</a>
            <a href="/terms">Terms of use</a>
          </div>
          <div>
            <a href="#top">
              Back to top <ArrowUp />
            </a>
            <small>© {new Date().getFullYear()} Kubicle</small>
          </div>
        </div>
        <div className="giant" aria-hidden>
          {Array.from('Kubicle', (c) => (
            <span key={c}>{c}</span>
          ))}
        </div>
      </footer>
    </div>
  )
}
