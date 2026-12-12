import { Link } from 'react-router';
import { useApp } from '../app/session';
import { cards } from '../data/cards';
import {
  baselineLedger,
  countsAsWork,
  isInPlay,
  ownershipLedger,
  potentialAllowance,
  sharePercent,
  unicornHoldings,
  UNOWNED,
  type Ledger,
} from '../domain/accounting';
import { fmtHours, fmtMoney, fmtPct } from '../domain/format';
import { Avatar, Section } from '../components/bits';
import type { Member } from '../repo/types';

export function AccountingPage() {
  const { state, memberById } = useApp();
  const before = baselineLedger(cards, state);
  const after = ownershipLedger(cards, state);
  const unicorns = unicornHoldings(cards, state);
  const allowance = potentialAllowance(cards, state);
  const excluded = cards.filter((c) => c.suit !== 'unicorn' && !c.expected && !isInPlay(c, state.cardStates[c.id])).length;
  const placeholders = Object.values(state.baselines).filter((b) => b.isPlaceholder).length;
  const workCards = cards.filter((c) => countsAsWork(c, state.cardStates[c.id])).length;

  const max = Math.max(1, ...Object.values(before.byMember), ...Object.values(after.byMember));
  const rows: { key: string; member: Member | null }[] = [...state.members.map((m) => ({ key: m.id, member: m })), { key: UNOWNED, member: null }];
  const kids = state.members.filter((m) => allowance.byKid[m.id]);
  const maxAllowance = Math.max(1, ...kids.map((k) => allowance.byKid[k.id].total));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="h-page">Balance</h1>
        <p className="mt-1 max-w-2xl text-muted">
          Weekly workload per person: who does it today (baseline) next to who owns it now. Every hour counts the same, whoever
          does it and whether or not a card is paid.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi label="Workload in play" value={`${fmtHours(after.total)}/wk`} hint={`${workCards} cards`} />
        <Kpi label="Owned" value={fmtPct(sharePercent(after.total - after.byMember[UNOWNED], after.total))} hint="of hours" />
        <Kpi label="Kids' allowance" value={`${fmtMoney(allowance.total)}/wk`} hint="potential" />
        <Kpi label="Not in play" value={`${excluded} cards`} hint="excluded" />
      </div>

      {placeholders > 0 && (
        <p className="rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          The baseline still includes {placeholders} placeholder guesses.{' '}
          <Link to="/baseline" className="font-semibold underline">
            Replace them
          </Link>{' '}
          for an honest picture.
        </p>
      )}

      <Section
        title="Hours per week"
        action={
          <div className="flex items-center gap-3 text-xs text-muted">
            <Legend swatch="opacity-40" label="Baseline (today)" />
            <Legend swatch="" label="Owned (new deal)" />
          </div>
        }
      >
        <p className="mb-3 text-xs text-muted">Expected personal cards and unicorn time are not workload and aren&apos;t counted here.</p>
        <LedgerTable rows={rows} before={before} after={after} max={max} />
      </Section>

      <Section title="Potential allowance">
        <p className="mb-3 text-sm text-muted">
          What each teen or child would earn per week for the paid cards they own, if they hold the whole card and meet the
          agreed standard. Parents set the amounts on each card.
        </p>
        {kids.length === 0 ? (
          <p className="text-sm text-muted">No teens or children on the roster.</p>
        ) : (
          <ul className="space-y-3">
            {kids.map((m) => {
              const k = allowance.byKid[m.id];
              return (
                <li key={m.id}>
                  <div className="flex items-center gap-2">
                    <Avatar member={m} size={22} />
                    <span className="text-sm font-semibold">{m.name}</span>
                    <span className="ml-auto text-sm font-semibold tabular-nums text-emerald-800">{fmtMoney(k.total)}/wk</span>
                  </div>
                  <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-stone-100">
                    <div className="h-full rounded-full" style={{ width: `${(k.total / maxAllowance) * 100}%`, background: m.color }} />
                  </div>
                  {k.lines.length > 0 ? (
                    <p className="mt-1 text-xs text-muted">
                      {k.lines.map((l, i) => (
                        <span key={l.card.id}>
                          {i > 0 && ' · '}
                          <Link to={`/cards/${l.card.id}`} className="hover:text-ink hover:underline">
                            {l.card.name}
                          </Link>{' '}
                          {fmtMoney(l.weekly)}
                        </span>
                      ))}
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-muted">No paid cards yet.</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {allowance.heldByAdults.length > 0 && (
          <p className="mt-4 border-t border-line pt-3 text-xs text-muted">
            Paid cards held by adults (no allowance):{' '}
            {allowance.heldByAdults.map((l, i) => {
              const owner = memberById[state.cardStates[l.card.id]?.ownerId ?? ''];
              return (
                <span key={l.card.id}>
                  {i > 0 && ', '}
                  <Link to={`/cards/${l.card.id}`} className="hover:text-ink hover:underline">
                    {l.card.name}
                  </Link>
                  {owner ? ` (${owner.name})` : ''}
                </span>
              );
            })}
            .
          </p>
        )}
      </Section>

      <Section title="Unicorn space">
        <p className="mb-3 text-sm text-muted">
          Unicorn cards are not chores and don&apos;t count above. The check here is simpler: does everyone hold at least one?
        </p>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {state.members.map((m) => {
            const held = unicorns[m.id] ?? [];
            return (
              <li key={m.id} className={`flex items-start gap-2.5 rounded-xl border p-3 ${held.length ? 'border-fuchsia-200 bg-fuchsia-50/60' : 'border-dashed border-line'}`}>
                <Avatar member={m} size={28} />
                <div className="min-w-0">
                  <div className="font-semibold">{m.name}</div>
                  {held.length ? (
                    <div className="text-sm">
                      {held.map((c, i) => (
                        <span key={c.id}>
                          {i > 0 && ', '}
                          <Link to={`/cards/${c.id}`} className="text-fuchsia-800 hover:underline">
                            {c.name}
                          </Link>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="text-sm text-muted">No unicorn card yet</div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </Section>
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="card-surface px-4 py-3">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</div>
      <div className="font-display text-xl font-bold sm:text-2xl">{value}</div>
      {hint && <div className="text-xs text-muted">{hint}</div>}
    </div>
  );
}

function Legend({ swatch, label }: { swatch: string; label: string }) {
  return (
    <span className="hidden items-center gap-1 sm:inline-flex">
      <span className={`h-2.5 w-4 rounded-sm bg-brand ${swatch}`} />
      {label}
    </span>
  );
}

function LedgerTable({ rows, before, after, max }: { rows: { key: string; member: Member | null }[]; before: Ledger; after: Ledger; max: number }) {
  return (
    <div className="space-y-3">
      <div className="hidden grid-cols-[9rem_1fr_6rem_6rem] gap-3 text-[11px] font-semibold uppercase tracking-wide text-muted sm:grid">
        <span>Person</span>
        <span />
        <span className="text-right">Baseline</span>
        <span className="text-right">Owned</span>
      </div>
      {rows.map(({ key, member }) => {
        const b = before.byMember[key] ?? 0;
        const a = after.byMember[key] ?? 0;
        const color = member?.color ?? '#a8a29e';
        return (
          <div key={key} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[9rem_1fr_6rem_6rem]">
            <div className="flex min-w-0 items-center gap-2">
              {member ? <Avatar member={member} size={22} /> : <span className="h-[22px] w-[22px] rounded-full border-2 border-dashed border-stone-300" />}
              <span className={`truncate text-sm font-semibold ${member ? '' : 'text-muted'}`}>{member?.name ?? 'Unowned'}</span>
            </div>
            <div className="col-span-2 row-start-2 space-y-1 sm:col-span-1 sm:col-start-2 sm:row-start-1">
              <BarRow value={b} max={max} color={color} faded />
              <BarRow value={a} max={max} color={color} />
            </div>
            <div className="text-right text-xs tabular-nums text-muted sm:col-start-3 sm:row-start-1 sm:text-sm">
              <span className="sm:hidden">{fmtHours(b)} &rarr; </span>
              <span className="hidden sm:inline">
                {fmtHours(b)}
                <span className="block text-[11px]">{fmtPct(sharePercent(b, before.total))}</span>
              </span>
              <span className="font-semibold text-ink sm:hidden">{fmtHours(a)}</span>
            </div>
            <div className="hidden text-right text-sm tabular-nums sm:col-start-4 sm:row-start-1 sm:block">
              <span className="font-semibold">{fmtHours(a)}</span>
              <span className="block text-[11px] text-muted">{fmtPct(sharePercent(a, after.total))}</span>
            </div>
          </div>
        );
      })}
      <div className="flex justify-between border-t border-line pt-2 text-sm font-semibold sm:grid sm:grid-cols-[9rem_1fr_6rem_6rem] sm:gap-3">
        <span>Total</span>
        <span className="hidden sm:block" />
        <span className="text-right tabular-nums">{fmtHours(before.total)}</span>
        <span className="hidden text-right tabular-nums sm:block">{fmtHours(after.total)}</span>
      </div>
    </div>
  );
}

function BarRow({ value, max, color, faded }: { value: number; max: number; color: string; faded?: boolean }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone-100" aria-hidden>
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color, opacity: faded ? 0.35 : 1 }} />
    </div>
  );
}
