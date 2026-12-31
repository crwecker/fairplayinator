import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useApp } from '../app/session';
import { cardsById as deckById } from '../data/cards';
import type { Card } from '../data/types';
import { changedDetails, detailsOf } from '../domain/familyDeck';
import { CardForm } from '../components/CardForm';
import { isDeletedCard, isInPlay } from '../domain/accounting';
import { ageFit, ageOf, isKidRole } from '../domain/age';
import { FREQUENCY_LABEL, fmtDate, fmtDateTime, fmtHours, fmtMoney } from '../domain/format';
import { effectiveCpe, effectiveMsc, textToStore } from '../domain/cardText';
import { effectivePay, payLabel } from '../domain/pay';
import { prefOf } from '../domain/prefs';
import { PrefButtons } from '../components/PrefButtons';
import { useCardDelete } from '../components/useCardDelete';
import { DETAIL_KEYS, MAX_PAY_CENTS, MAX_TEXT } from '../domain/validation';
import { SUIT_BY_ID } from '../domain/suits';
import type { CardEvent, CpePart, Member, Repo } from '../repo/types';
import { Avatar, Empty, MemberChip, Section, SuitBadge } from '../components/bits';

export function CardDetailPage() {
  const { id = '' } = useParams();
  const { cardsById } = useApp();
  const card = cardsById[id];
  if (!card) {
    return (
      <div className="space-y-3">
        <h1 className="h-page">Card not found</h1>
        <Link to="/cards" className="btn-secondary">
          Back to cards
        </Link>
      </div>
    );
  }
  return <CardDetail key={card.id} card={card} />;
}

function CardDetail({ card }: { card: Card }) {
  const { state, me, memberById, run, familyFeatures } = useApp();
  const { requestDelete, dialog } = useCardDelete();
  const suit = SUIT_BY_ID[card.suit];
  const cs = state.cardStates[card.id];
  const owner = cs?.ownerId ? (memberById[cs.ownerId] ?? null) : null;
  const inPlay = isInPlay(card, cs);
  const [dealOpen, setDealOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const original = deckById[card.id];
  const events = state.events.filter((e) => e.cardId === card.id);
  const isWild = card.suit === 'wild';
  const pay = effectivePay(card, cs);
  const msc = effectiveMsc(card, cs);
  const deleted = isDeletedCard(cs);
  const deletedBy = cs?.deletedBy ? memberById[cs.deletedBy] : null;

  return (
    <div className="space-y-5">
      <Link to="/cards" className="text-sm font-semibold text-muted hover:text-ink">
        &lsaquo; All cards
      </Link>

      {deleted && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          <span>
            <strong>Deleted</strong>
            {deletedBy ? ` by ${deletedBy.name}` : ''}
            {cs?.deletedAt ? ` on ${fmtDate(cs.deletedAt)}` : ''}. It&apos;s hidden for the whole family and doesn&apos;t count anywhere.
          </span>
          <button className="btn-secondary ml-auto px-3 py-1.5" onClick={() => run((r) => r.restoreCard(card.id, me.id), `${card.name} restored`)}>
            Restore
          </button>
        </div>
      )}

      <header className="card-surface relative overflow-hidden p-5 sm:p-6">
        <div className="absolute inset-x-0 top-0 h-1.5" style={{ background: suit.color }} aria-hidden />
        <div className="flex flex-wrap items-center gap-2">
          <SuitBadge suit={card.suit} />
          {card.dailyGrind && <span className="chip bg-orange-50 text-orange-800">Daily grind</span>}
          {card.expected && <span className="chip bg-sky-50 text-sky-800">Expected of everyone</span>}
          {card.happyHand && <span className="chip bg-yellow-50 text-yellow-800">Happy Hand</span>}
          {!inPlay && <span className="chip bg-stone-100 text-muted">{isWild ? 'Not active' : 'Not in play'}</span>}
          <span className="ml-auto">
            {!deleted && <PrefButtons card={card} size="md" />}
          </span>
        </div>
        <h1 className="h-page mt-2">{card.name}</h1>
        {familyFeatures && prefOf(state, me.id, card.id) === 'hidden' && (
          <p className="mt-1 text-sm text-muted">
            Hidden for you{owner?.id === me.id ? ", but it's yours, so it still shows in your hand" : ': it stays out of your card list'}.
          </p>
        )}
        <p className="mt-1 max-w-2xl text-muted">{card.summary}</p>

        <dl className="mt-4 grid grid-cols-3 gap-2 sm:max-w-md">
          <Stat label="Per week" value={fmtHours(card.hoursPerWeek)} />
          <Stat label="Allowance" value={card.expected ? 'Expected' : pay.weekly > 0 ? `${fmtMoney(pay.weekly)}/wk` : 'Unpaid'} />
          <Stat label="How often" value={FREQUENCY_LABEL[card.frequency] ?? card.frequency} />
        </dl>

        {pay.weekly > 0 && (
          <p className="mt-3 text-sm">
            <span className="font-semibold text-emerald-800">Allowance: {pay.label}</span>{' '}
            <span className="text-muted">for a kid who owns the whole card and meets the agreed standard.</span>
          </p>
        )}

        {deleted ? null : card.expected ? (
          <p className="mt-5 rounded-xl bg-sky-50 px-4 py-3 text-sm text-sky-950">
            <strong>Expected of everyone.</strong> This is a personal responsibility: each person owns their own version of it,
            so it isn&apos;t dealt to one owner, isn&apos;t paid, and doesn&apos;t count in workload totals.
          </p>
        ) : (
        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted">Owner</span>
            <MemberChip member={owner} />
            {cs?.ownedSince && owner && <span className="text-xs text-muted">since {fmtDate(cs.ownedSince)}</span>}
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:ml-auto sm:flex sm:w-auto sm:flex-wrap">
            {owner?.id !== me.id && (
              <button className="btn-primary" onClick={() => run((r) => r.dealCard(card.id, me.id, me.id), `You now own ${card.name}`)}>
                Take this card
              </button>
            )}
            <button className="btn-secondary" onClick={() => setDealOpen((o) => !o)} aria-expanded={dealOpen}>
              Deal to…
            </button>
            {owner && (
              <button className="btn-danger" onClick={() => run((r) => r.releaseCard(card.id, me.id), `${card.name} released`)}>
                Release
              </button>
            )}
            <button
              className="btn-ghost flex-1 border border-line sm:flex-none"
              onClick={() => run((r) => r.setInPlay(card.id, !inPlay, me.id), inPlay ? 'Marked out of play' : isWild ? 'Wild card activated' : 'Back in play')}
            >
              {isWild ? (inPlay ? 'Deactivate' : 'Activate wild card') : inPlay ? 'Mark not in play' : 'Put back in play'}
            </button>
          </div>
        </div>
        )}
        {dealOpen && !card.expected && !deleted && (
          <div className="mt-3 rounded-xl bg-cream p-3">
            <p className="mb-2 text-sm font-semibold">Deal the whole card (all of CPE) to:</p>
            <div className="flex flex-wrap gap-2">
              {state.members.map((m) => (
                <DealButton key={m.id} member={m} card={card} current={owner?.id === m.id} onDone={() => setDealOpen(false)} />
              ))}
            </div>
          </div>
        )}
        {familyFeatures && !deleted && (
          <div className="mt-4 flex justify-end gap-1">
            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setEditing(true)}>
              Edit card
            </button>
            <Link to={`/cards/new?from=${card.id}`} className="btn-ghost px-2 py-1 text-xs">
              Duplicate card
            </Link>
            <button className="btn-ghost px-2 py-1 text-xs text-rose-700 hover:bg-rose-50" onClick={() => requestDelete(card)}>
              Delete card
            </button>
          </div>
        )}
      </header>
      {dialog}

      {editing && !deleted && (
        <Section title="Edit card">
          <CardForm
            initial={detailsOf(card)}
            original={original && cs?.details ? detailsOf(original) : undefined}
            owned={!!owner}
            payCents={me.role === 'parent' ? Math.round(pay.weekly * 100) : undefined}
            submitLabel="Save"
            onCancel={() => setEditing(false)}
            onSubmit={async (d, payCents) => {
              const changes = original ? changedDetails(original, d) : d;
              const now = detailsOf(card);
              const save = async (r: Repo) => {
                if (DETAIL_KEYS.some((k) => d[k] !== now[k])) await r.setCardDetails(card.id, changes, d.expected, me.id);
                if (payCents !== null) await r.setCardPay(card.id, payCents, me.id);
              };
              if (await run(save, 'Card saved')) setEditing(false);
            }}
          />
        </Section>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Section title="Conception, Planning, Execution">
            <p className="mb-3 text-sm text-muted">Owning a card means holding all three. Whoever holds it doesn&apos;t need reminders.</p>
            <div className="grid gap-3 md:grid-cols-3">
              <Cpe card={card} part="conception" title="Conception" color={suit.color} readOnly={deleted || !familyFeatures} />
              <Cpe card={card} part="planning" title="Planning" color={suit.color} readOnly={deleted || !familyFeatures} />
              <Cpe card={card} part="execution" title="Execution" color={suit.color} readOnly={deleted || !familyFeatures} />
            </div>
          </Section>

          <Section title="Minimum standard of care">
            <p className="mb-2 text-sm text-muted">
              {msc.edited
                ? 'Our agreed standard.'
                : msc.items.length > 0
                  ? 'Suggested standard. Agree on it together, then edit it to fit our family.'
                  : 'What does "done" look like for our family? Agree on it together, then write it here.'}
            </p>
            <InlineEdit
              name="minimum standard"
              value={msc.items.join('\n')}
              deckText={card.mscExamples.join('\n')}
              edited={msc.edited}
              hint="One point per line."
              onSave={(t) => run((r) => r.updateMsc(card.id, t, me.id), t ? 'Standard saved' : original ? 'Back to the suggested standard' : 'Standard cleared')}
              readOnly={deleted}
            >
              <ul className="space-y-1.5">
                {msc.items.map((m, i) => (
                  <li key={i} className="flex gap-2 text-sm">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: suit.color }} />
                    <span className="min-w-0 break-words">{m}</span>
                  </li>
                ))}
              </ul>
            </InlineEdit>
          </Section>

          <Section title="Notes">
            <EditableText
              label="Family notes"
              placeholder="Logins, where supplies live, the pediatrician's number…"
              value={cs?.notes ?? ''}
              onSave={(t) => run((r) => r.updateNotes(card.id, t, me.id), 'Notes saved')}
              readOnly={deleted}
            />
          </Section>

          {card.implementation.length > 0 && (
            <Section title="Tips for running it well">
              <ul className="space-y-2">
                {card.implementation.map((t) => (
                  <li key={t} className="flex gap-2 text-sm">
                    <span className="text-brand">&#10148;</span>
                    {t}
                  </li>
                ))}
              </ul>
              {card.notes && <p className="mt-3 text-sm text-muted">{card.notes}</p>}
            </Section>
          )}
        </div>

        <div className="space-y-5">
          {!card.expected && card.suit !== 'unicorn' && (
            <Section title="Allowance">
              <AllowanceBlock card={card} readOnly={deleted} />
            </Section>
          )}

          <Section title="Age fit">
            <p className="mb-2 text-sm text-muted">
              Can own from age {card.minOwnerAge >= 18 ? '18 (adults)' : card.minOwnerAge}
              {card.minHelperAge !== undefined ? `; can help from ${card.minHelperAge}` : ''}.
            </p>
            <AgeFitList card={card} members={state.members} />
            {card.ageNotes && <p className="mt-2 text-xs text-muted">{card.ageNotes}</p>}
          </Section>

          <Section title="History">
            <History events={events} memberById={memberById} />
          </Section>
        </div>
      </div>
    </div>
  );
}

function AllowanceBlock({ card, readOnly = false }: { card: Card; readOnly?: boolean }) {
  const { state, me, run } = useApp();
  const cs = state.cardStates[card.id];
  const pay = effectivePay(card, cs);
  const [editing, setEditing] = useState(false);
  const [dollars, setDollars] = useState('');
  const isParent = me.role === 'parent' && !readOnly;
  const defaultText = payLabel(card) || 'unpaid';

  async function save(cents: number | null, text: string) {
    if (await run((r) => r.setCardPay(card.id, cents, me.id), text)) setEditing(false);
  }

  const cents = Math.round(Number(dollars) * 100);
  const valid = dollars.trim() !== '' && Number.isFinite(cents) && cents >= 0 && cents <= MAX_PAY_CENTS;

  return (
    <div className="space-y-2 text-sm">
      <p>
        {pay.weekly > 0 ? (
          <span className="font-semibold text-emerald-800">{pay.label}</span>
        ) : (
          <span className="font-semibold text-muted">Unpaid</span>
        )}
        {pay.source === 'override' && <span className="text-muted"> (set by a parent; default {defaultText})</span>}
      </p>
      <p className="text-xs text-muted">
        Earned by a teen or child who owns the whole card. Adults holding it aren&apos;t paid. Hours count the same either way.
      </p>
      {me.role !== 'parent' && !readOnly && (
        <p className="text-xs text-muted">
          Only people with the parent role can change this; {me.name}&apos;s role is {me.role}. Roles are on the Family page.
        </p>
      )}
      {isParent &&
        (editing ? (
          <div className="space-y-2 rounded-xl bg-cream p-3">
            <label className="label" htmlFor={`pay-${card.id}`}>
              Weekly allowance ($)
            </label>
            <input
              id={`pay-${card.id}`}
              className="input"
              type="number"
              inputMode="decimal"
              min={0}
              max={MAX_PAY_CENTS / 100}
              step="0.5"
              value={dollars}
              onChange={(e) => setDollars(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary" disabled={!valid} onClick={() => save(cents, 'Allowance saved')}>
                Save
              </button>
              <button className="btn-secondary" onClick={() => save(0, 'Marked unpaid')}>
                Unpaid
              </button>
              <button className="btn-secondary" onClick={() => save(null, 'Back to the default')} disabled={cs?.payCents == null}>
                Reset to default
              </button>
              <button className="btn-ghost" onClick={() => setEditing(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button className="btn-ghost px-2 py-1 text-xs" onClick={() => {
              // Start from the current amount each time, rounded to cents (3 × 0.2 is 0.6000000000000001).
              setDollars(pay.weekly > 0 ? String(Math.round(pay.weekly * 100) / 100) : '');
              setEditing(true);
            }}>
            Edit allowance
          </button>
        ))}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-cream px-3 py-2">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</dt>
      <dd className="font-display text-base font-bold sm:text-lg">{value}</dd>
    </div>
  );
}

function Cpe({ card, part, title, color, readOnly }: { card: Card; part: CpePart; title: string; color: string; readOnly: boolean }) {
  const { state, me, run } = useApp();
  const { text, edited } = effectiveCpe(card, state.cardStates[card.id], part);
  return (
    <div className="rounded-xl border border-line bg-white p-3">
      <div className="mb-1.5 flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg font-display font-bold text-white" style={{ background: color }}>
          {title[0]}
        </span>
        <h3 className="font-semibold">{title}</h3>
      </div>
      <InlineEdit
        name={part}
        value={text}
        deckText={card[part]}
        edited={edited}
        onSave={(t) => run((r) => r.updateCpe(card.id, part, t, me.id), t ? `${title} saved` : card[part] ? `${title} back to the original` : `${title} cleared`)}
        readOnly={readOnly}
      >
        <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">{text}</p>
      </InlineEdit>
    </div>
  );
}

/**
 * Shows card text with an Edit button that swaps it for a textarea holding the same text.
 * onSave gets '' when the text should go back to the deck's own wording.
 */
function InlineEdit({
  name,
  value,
  deckText,
  edited,
  hint,
  onSave,
  readOnly,
  children,
}: {
  name: string;
  value: string;
  deckText: string;
  edited: boolean;
  hint?: string;
  onSave: (t: string) => Promise<boolean>;
  readOnly: boolean;
  children: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(text: string) {
    setBusy(true);
    const ok = await onSave(text);
    setBusy(false);
    if (ok) setEditing(false);
  }

  if (!editing || readOnly) {
    return (
      <>
        {value ? children : <p className="text-sm text-muted italic">Nothing yet.</p>}
        {!readOnly && (
          <button
            className="btn-ghost mt-1 -ml-2 px-2 py-1 text-xs"
            aria-label={`${value ? 'Edit' : 'Add'} ${name}`}
            onClick={() => {
              setDraft(value);
              setEditing(true);
            }}
          >
            {value ? 'Edit' : 'Add'}
          </button>
        )}
      </>
    );
  }
  const next = textToStore(draft, deckText);
  return (
    <div>
      <textarea
        className="input field-sizing-content min-h-32"
        aria-label={`Edit ${name}`}
        autoFocus
        maxLength={MAX_TEXT}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          className="btn-primary px-3 py-1.5"
          disabled={busy || draft.trim() === ''}
          onClick={() => (draft.trim() === value.trim() ? setEditing(false) : void save(next))}
        >
          Save
        </button>
        <button className="btn-ghost px-3 py-1.5" disabled={busy} onClick={() => setEditing(false)}>
          Cancel
        </button>
        {edited && (
          <button className="btn-ghost px-3 py-1.5" disabled={busy} onClick={() => void save('')}>
            {deckText ? 'Reset to original' : 'Clear'}
          </button>
        )}
      </div>
    </div>
  );
}

function DealButton({ member, card, current, onDone }: { member: Member; card: Card; current: boolean; onDone: () => void }) {
  const { run, me } = useApp();
  const fit = ageFit(card, member);
  return (
    <button
      className={`btn-secondary ${current ? 'ring-2 ring-brand' : ''}`}
      disabled={current}
      onClick={async () => {
        if (await run((r) => r.dealCard(card.id, member.id, me.id), `${card.name} dealt to ${member.name}`)) onDone();
      }}
      title={fit === 'own' ? undefined : fit === 'help' ? 'Young for this card: can help, not own' : 'Too young for this card (or no birth year yet)'}
    >
      <Avatar member={member} size={20} />
      {member.name}
      {fit !== 'own' && <span className="text-xs font-normal text-amber-700">{fit === 'help' ? '(helper age)' : '(too young)'}</span>}
    </button>
  );
}

function AgeFitList({ card, members }: { card: Card; members: Member[] }) {
  const kids = members.filter((m) => m.birthYear !== null || isKidRole(m.role));
  if (kids.length === 0) return <p className="text-sm text-muted">No kids on the roster.</p>;
  const label = { own: 'Can own', help: 'Can help', 'not-yet': 'Not yet' } as const;
  const style = { own: 'bg-emerald-50 text-emerald-800', help: 'bg-sky-50 text-sky-800', 'not-yet': 'bg-stone-100 text-muted' } as const;
  return (
    <ul className="space-y-1.5">
      {kids.map((m) => {
        const fit = ageFit(card, m);
        return (
          <li key={m.id} className="flex items-center gap-2 text-sm">
            <Avatar member={m} size={22} />
            <span className="font-medium">{m.name}</span>
            <span className="text-muted">{ageOf(m) === null ? 'no birth year' : `about ${ageOf(m)}`}</span>
            <span className={`chip ml-auto ${style[fit]}`}>{label[fit]}</span>
          </li>
        );
      })}
    </ul>
  );
}

function EditableText({
  label,
  value,
  placeholder,
  onSave,
  readOnly = false,
}: {
  label: string;
  value: string;
  placeholder: string;
  onSave: (t: string) => Promise<boolean>;
  readOnly?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [busy, setBusy] = useState(false);
  if (!editing) {
    return (
      <div>
        <div className="label">{label}</div>
        {value ? (
          <p className="whitespace-pre-wrap rounded-xl bg-brand-soft/50 px-3 py-2 text-sm">{value}</p>
        ) : (
          <p className="text-sm italic text-muted">Nothing yet.</p>
        )}
        {!readOnly && (
        <button
          className="btn-ghost mt-1 px-2 py-1 text-xs"
          onClick={() => {
            setDraft(value);
            setEditing(true);
          }}
        >
          {value ? 'Edit' : 'Add'}
        </button>
        )}
      </div>
    );
  }
  return (
    <div>
      <label className="label">
        {label}
        <textarea className="input mt-1 min-h-24 font-normal normal-case tracking-normal" value={draft} placeholder={placeholder} onChange={(e) => setDraft(e.target.value)} />
      </label>
      <div className="mt-2 flex justify-end gap-2">
        <button className="btn-ghost" onClick={() => setEditing(false)}>
          Cancel
        </button>
        <button
          className="btn-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const ok = await onSave(draft.trim());
            setBusy(false);
            if (ok) setEditing(false);
          }}
        >
          Save
        </button>
      </div>
    </div>
  );
}

const KIND_TEXT: Record<CardEvent['kind'], string> = {
  taken: 'took the card',
  dealt: 'dealt the card',
  released: 'released the card',
  'in-play': 'put it in play',
  'out-of-play': 'took it out of play',
  'msc-updated': 'updated the agreed standard',
  'notes-updated': 'updated the notes',
  'cpe-updated': 'edited the CPE',
  'baseline-updated': 'updated who did it before',
  'pay-updated': 'changed the allowance',
  'card-added': 'added the card',
  'details-updated': 'edited the card details',
  deleted: 'deleted the card',
  restored: 'restored the card',
};

function History({ events, memberById }: { events: CardEvent[]; memberById: Record<string, Member> }) {
  if (events.length === 0) return <Empty>No changes yet.</Empty>;
  const name = (id: string | null) => (id ? (memberById[id]?.name ?? 'someone') : 'Someone');
  return (
    <ol className="space-y-2.5">
      {events.slice(0, 20).map((e) => (
        <li key={e.id} className="text-sm">
          <span className="font-semibold">{name(e.byId)}</span> {KIND_TEXT[e.kind]}
          {e.kind === 'dealt' && e.toId ? ` to ${name(e.toId)}` : ''}
          {e.kind === 'released' && e.fromId && e.fromId !== e.byId ? ` from ${name(e.fromId)}` : ''}
          <div className="text-xs text-muted">{fmtDateTime(e.at)}</div>
        </li>
      ))}
    </ol>
  );
}
