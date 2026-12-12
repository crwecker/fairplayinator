import { useEffect, type MouseEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { READ_RULES_KEY } from '../app/keys';

// All text on this page is our own explanation of how our family uses the system.
// Never copy or closely paraphrase the book here.

const TOC = [
  ['rules', 'The four rules'],
  ['cpe', 'Owning a whole card'],
  ['msc', 'Minimum standard of care'],
  ['grind', 'Daily grind cards'],
  ['deal', 'Dealing and re-dealing'],
  ['wild', 'Wild cards'],
  ['paid', 'Expected vs. paid cards'],
  ['unicorn', 'Unicorn space'],
  ['happy', 'Starting with a Happy Hand'],
  ['checkin', 'The weekly check-in'],
  ['app', 'How this app maps to it'],
] as const;

export function PlaybookPage() {
  useEffect(() => {
    localStorage.setItem(READ_RULES_KEY, '1');
  }, []);

  return (
    <div className="space-y-5">
      <div className="card-surface overflow-hidden">
        <div className="bg-gradient-to-br from-amber-100 via-orange-50 to-rose-50 p-5 sm:p-7">
          <p className="text-sm font-semibold text-brand-dark">Playbook</p>
          <h1 className="h-page mt-1">How we play</h1>
          <p className="mt-2 max-w-2xl text-ink/80">
            Running a seven-person home is a lot of invisible work. This is our plain-language guide to sharing it fairly, using
            the system from{' '}
            <a href="https://www.fairplaylife.com" target="_blank" rel="noreferrer" className="font-semibold text-brand underline-offset-2 hover:underline">
              <cite>Fair Play</cite> by Eve Rodsky (2019)
            </a>
            .
          </p>
          <p className="mt-3 rounded-xl bg-white/70 px-3 py-2 text-sm text-ink/80">
            Based on <cite>Fair Play</cite> by Eve Rodsky (2019). This is an unofficial family tool: the explanations and card
            descriptions here are our own, not the book&apos;s. Read the book for the real thing.
          </p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[14rem_1fr]">
        <nav className="card-surface h-fit p-3 text-sm lg:sticky lg:top-20" aria-label="Playbook sections">
          <ol className="grid grid-cols-2 gap-x-2 gap-y-0.5 lg:grid-cols-1">
            {TOC.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`} onClick={(e) => jump(e, id)} className="block rounded-lg px-2 py-1.5 font-medium text-muted hover:bg-brand-soft hover:text-ink">
                  {label}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <article className="prose-fp space-y-5">
          <Chapter id="rules" title="The four rules">
            <p className="text-sm text-muted">The book frames the system around four rules; here they are in our words.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Rule n={1} title="Every hour counts the same">
                An hour spent on a school form is worth exactly as much as an hour at a paying job or an hour at practice. Nobody&apos;s
                time is the &quot;flexible&quot; time that soaks up whatever is left over.
              </Rule>
              <Rule n={2} title="Everyone gets time of their own">
                Everyone in the house, grown-ups and kids, deserves protected time for something that is theirs alone. We call it
                unicorn space, and it is a goal of the system, not a reward for finishing chores.
              </Rule>
              <Rule n={3} title="Begin from today, no blame">
                No guilt about how things got lopsided. We record who does what today, honestly, and move forward from there. The
                baseline is a starting line.
              </Rule>
              <Rule n={4} title="Agree what good enough means">
                We decide together what matters to our family and what &quot;good enough&quot; looks like for each job. Then the
                owner meets that bar their own way.
              </Rule>
            </div>
          </Chapter>

          <Chapter id="cpe" title="Owning a whole card">
            <p>
              Every job in the house is a card. Holding a card means holding all of it, which we break into three parts:
            </p>
            <ul>
              <li>
                <strong>Conception</strong>: noticing that something needs doing and deciding what done looks like.
              </li>
              <li>
                <strong>Planning</strong>: the logistics. Supplies, schedules, sign-ups, coordinating with other people.
              </li>
              <li>
                <strong>Execution</strong>: actually doing it, start to finish.
              </li>
            </ul>
            <p>
              The point is to stop the &quot;just tell me what to do&quot; pattern, where one person carries all the remembering and
              everyone else helps on request. If you own the card, you notice, you plan, and you do. Nobody else has to keep it in
              their head, and nobody else gets to micromanage how you do it.
            </p>
          </Chapter>

          <Chapter id="msc" title="Minimum standard of care">
            <p>
              Before a card changes hands, the family agrees out loud on its minimum standard: the bar that counts as done. Keep it
              concrete and checkable (&quot;sheets washed every other Sunday&quot;), not a vibe (&quot;keep things nice&quot;).
            </p>
            <p>
              The standard is a floor, not a style guide. If the owner meets it, how they get there is up to them. If it keeps
              slipping, that&apos;s a topic for the check-in, not a reason to quietly take the card back.
            </p>
          </Chapter>

          <Chapter id="grind" title="Daily grind cards">
            <p>
              Some cards come up every single day on a fixed clock: dishes, dinner, school mornings, bedtime. They can&apos;t be put
              off, so they wear people down fastest. We flag them so we can see at a glance whether one person is stuck with most
              of them, and so they get split up first.
            </p>
          </Chapter>

          <Chapter id="deal" title="Dealing and re-dealing">
            <p>
              Cards are dealt at a family meeting, by agreement, never assigned by surprise. A good deal looks at hours, at who has
              the skills (or wants to learn them), at age, and at how many daily grind cards each person already carries.
            </p>
            <p>
              Nothing is permanent. A new job, a sport season, a teen getting a license, a hard month: when life changes, the deck
              gets re-dealt. Handing a card back is fine; dropping it silently is not.
            </p>
          </Chapter>

          <Chapter id="wild" title="Wild cards">
            <p>
              Wild cards are the big things that land without warning: a new baby, an illness, a move, a job loss. They start out
              of play and don&apos;t count toward anyone&apos;s load. When one hits, we activate it, deal it like any other card, and
              usually re-deal a few others to make room.
            </p>
          </Chapter>

          <Chapter id="paid" title="Expected vs. paid cards">
            <p>
              Some cards are just part of being a person in this house: your own room, your own laundry, your own plate, your own
              homework, your own body. Those are <strong>expected</strong>. Everyone holds their own copy, nobody deals them, and
              nobody gets paid for them.
            </p>
            <p>
              Everything beyond that is work done for the whole household, and those cards can carry an{' '}
              <strong>allowance</strong>. A kid earns it by owning the whole card (noticing, planning and doing, with no
              reminders) and meeting the standard the family agreed on. Helping out on someone else&apos;s card is welcome, but
              it isn&apos;t the same as owning it.
            </p>
            <p>
              Parents set the amounts and can change them on any card. Adults who hold paid cards aren&apos;t paid. And pay never
              changes the math on time: an hour is an hour, whether it earns money or not.
            </p>
          </Chapter>

          <Chapter id="unicorn" title="Unicorn space">
            <p>
              Unicorn space is time for the thing that makes you <em>you</em>: a sport, an instrument, a project, a friendship you
              invest in. It isn&apos;t self-care like a nap, and it isn&apos;t a chore. Every person in the family should hold at
              least one unicorn card, and the rest of us protect the time it needs.
            </p>
          </Chapter>

          <Chapter id="happy" title="Starting with a Happy Hand">
            <p>
              Dealing every card at once is overwhelming. We start with a small starter set (the Happy Hand) of the cards that
              cause the most friction day to day. Deal those, agree each standard, live with it for a few weeks, then add more.
            </p>
            <ol>
              <li>Read these rules together.</li>
              <li>Take out the cards that don&apos;t apply to us.</li>
              <li>Record the baseline: who does each card today.</li>
              <li>Deal the starter Happy Hand and agree each minimum standard.</li>
              <li>Hold a weekly check-in.</li>
              <li>Re-deal as life changes, and add cards over time.</li>
            </ol>
          </Chapter>

          <Chapter id="checkin" title="The weekly check-in">
            <p>Same time each week, about twenty minutes, everyone who holds cards. A simple agenda:</p>
            <ol>
              <li>
                <strong>Wins.</strong> Start with what went well and thank people by name.
              </li>
              <li>
                <strong>Look ahead.</strong> What&apos;s on the calendar this week that changes who can do what?
              </li>
              <li>
                <strong>Struggles.</strong> Any card that slipped below its standard? Talk about the card, not the person.
              </li>
              <li>
                <strong>Re-deals.</strong> Anything changing hands? Any wild card to activate?
              </li>
              <li>
                <strong>Unicorn check.</strong> Did everyone get their time? If not, what got in the way?
              </li>
            </ol>
          </Chapter>

          <Chapter id="app" title="How this app maps to it">
            <ul>
              <li>
                <Link to="/cards">Cards</Link>: the whole deck with our own descriptions, hours, and allowance amounts. Filter by
                suit, owner, daily grind, Happy Hand, and what you can own at your age.
              </li>
              <li>
                Card page: the three CPE parts, starting ideas for the standard, our agreed standard, notes, and buttons to take,
                deal, release, or mark a card in or out of play.
              </li>
              <li>
                <Link to="/baseline">Baseline</Link>: who does each card today, as percentages. Placeholder guesses are marked until
                we replace them.
              </li>
              <li>
                <Link to="/accounting">Balance</Link>: hours per person, today versus the new deal, each kid&apos;s potential
                allowance, and a unicorn check.
              </li>
              <li>
                <Link to="/check-ins">Check-ins</Link>: a log of each weekly meeting.
              </li>
              <li>
                <Link to="/family">Family</Link>: who is playing, with birth years for the age hints.
              </li>
            </ul>
          </Chapter>
        </article>
      </div>
    </div>
  );
}

function jump(e: MouseEvent, id: string) {
  // HashRouter owns the URL hash, so scroll manually instead of navigating.
  e.preventDefault();
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function Chapter({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="card-surface scroll-mt-20 p-5 sm:p-6">
      <h2 className="h-section mb-3 text-xl">{title}</h2>
      {children}
    </section>
  );
}

function Rule({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-white p-4">
      <div className="mb-1 flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand font-display text-sm font-bold text-white">{n}</span>
        <h3 className="font-semibold">{title}</h3>
      </div>
      <p className="mb-0 text-sm leading-relaxed">{children}</p>
    </div>
  );
}
