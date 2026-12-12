import { useState, type FormEvent } from 'react';
import { useApp } from '../app/session';
import { cards } from '../data/cards';
import type { SlotId } from '../data/types';
import { ageOf, isKidRole } from '../domain/age';
import { handOf } from '../domain/accounting';
import { SLOT_IDS } from '../domain/validation';
import { Avatar, Section } from '../components/bits';
import { ROLES, type Member, type MemberInput, type Role } from '../repo/types';

const SLOT_LABEL: Record<SlotId, string> = {
  p1: 'p1: parent',
  p2: 'p2: parent',
  a1: 'a1: other adult',
  t1: 't1: older teen',
  t2: 't2: older teen',
  m1: 'm1: younger teen',
  k1: 'k1: child',
};

const PALETTE = ['#2563eb', '#db2777', '#7c3aed', '#059669', '#0891b2', '#ea580c', '#ca8a04', '#dc2626', '#4f46e5', '#65a30d'];

export function FamilyPage() {
  const { state } = useApp();
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="h-page">Family</h1>
          <p className="mt-1 max-w-2xl text-muted">
            Everyone who shares the work. Birth years (kids only) drive the age-fit hints; slots map the placeholder baseline guesses.
          </p>
        </div>
        {editing !== 'new' && (
          <button className="btn-primary shrink-0" onClick={() => setEditing('new')}>
            Add person
          </button>
        )}
      </div>

      {editing === 'new' && (
        <Section title="Add person">
          <MemberForm onDone={() => setEditing(null)} />
        </Section>
      )}

      <ul className="grid gap-3 sm:grid-cols-2">
        {state.members.map((m) => (
          <li key={m.id} className="card-surface p-4">
            {editing === m.id ? <MemberForm member={m} onDone={() => setEditing(null)} /> : <MemberRow member={m} onEdit={() => setEditing(m.id)} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

function MemberRow({ member, onEdit }: { member: Member; onEdit: () => void }) {
  const { state } = useApp();
  const age = ageOf(member);
  const held = handOf(cards, state, member.id).length;
  return (
    <div className="flex items-center gap-3">
      <Avatar member={member} size={42} />
      <div className="min-w-0 flex-1">
        <div className="font-semibold">{member.name}</div>
        <div className="text-sm capitalize text-muted">
          {member.role}
          {age !== null && `, about ${age}`}
          {member.slot && <span className="normal-case"> · slot {member.slot}</span>}
          {age === null && isKidRole(member.role) && <span className="normal-case text-amber-700"> · add a birth year</span>}
        </div>
        <div className="text-xs text-muted">
          {held} card{held === 1 ? '' : 's'}
        </div>
      </div>
      <button className="btn-secondary px-3 py-1 text-xs" onClick={onEdit}>
        Edit
      </button>
    </div>
  );
}

function MemberForm({ member, onDone }: { member?: Member; onDone: () => void }) {
  const { state, me, run, switchPerson } = useApp();
  const used = new Set(state.members.filter((m) => m.id !== member?.id).map((m) => m.slot));
  const [name, setName] = useState(member?.name ?? '');
  const [role, setRole] = useState<Role>(member?.role ?? 'child');
  const [birthYear, setBirthYear] = useState(member?.birthYear?.toString() ?? '');
  const [slot, setSlot] = useState<SlotId | ''>(member?.slot ?? '');
  const [color, setColor] = useState(member?.color ?? PALETTE[state.members.length % PALETTE.length]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const kid = role === 'teen' || role === 'child';

  async function submit(e: FormEvent) {
    e.preventDefault();
    const input: MemberInput = {
      id: member?.id,
      name,
      role,
      birthYear: kid && birthYear ? Number(birthYear) : null,
      slot: slot || null,
      color,
    };
    if (await run((r) => r.upsertMember(input, me.id), member ? 'Saved' : `${name.trim()} added`)) onDone();
  }

  async function remove() {
    if (!member) return;
    const self = member.id === me.id;
    if (await run((r) => r.deleteMember(member.id, me.id), `${member.name} removed; their cards are unowned now`)) {
      if (self) switchPerson();
      else onDone();
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 min-[420px]:grid-cols-2">
        <div>
          <label className="label" htmlFor="m-name">
            Name
          </label>
          <input id="m-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required />
        </div>
        <div>
          <label className="label" htmlFor="m-role">
            Role
          </label>
          <select id="m-role" className="input capitalize" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        {kid && (
          <div>
            <label className="label" htmlFor="m-year">
              Birth year
            </label>
            <input
              id="m-year"
              className="input"
              type="number"
              inputMode="numeric"
              min={1900}
              max={new Date().getFullYear()}
              value={birthYear}
              onChange={(e) => setBirthYear(e.target.value)}
            />
          </div>
        )}
        <div>
          <label className="label" htmlFor="m-slot">
            Household slot
          </label>
          <select id="m-slot" className="input" value={slot} onChange={(e) => setSlot(e.target.value as SlotId | '')}>
            <option value="">None</option>
            {SLOT_IDS.map((s) => (
              <option key={s} value={s} disabled={used.has(s)}>
                {SLOT_LABEL[s]}
                {used.has(s) ? ' (taken)' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>
      <fieldset>
        <legend className="label">Color</legend>
        <div className="flex flex-wrap gap-2">
          {PALETTE.map((c) => (
            <button
              type="button"
              key={c}
              onClick={() => setColor(c)}
              aria-label={`Color ${c}`}
              aria-pressed={color === c}
              className={`h-8 w-8 rounded-full ring-offset-2 ${color === c ? 'ring-2 ring-ink' : ''}`}
              style={{ background: c }}
            />
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {member &&
          (confirmDelete ? (
            <span className="flex flex-wrap items-center gap-2 text-sm">
              Remove {member.name}? Their cards become unowned; their chore history stays (shown as &quot;Someone&quot;).
              <button type="button" className="btn-danger px-2.5 py-1 text-xs" onClick={remove}>
                Yes, remove
              </button>
              <button type="button" className="btn-ghost px-2 py-1 text-xs" onClick={() => setConfirmDelete(false)}>
                No
              </button>
            </span>
          ) : (
            <button type="button" className="btn-ghost px-2 py-1 text-xs text-rose-700" onClick={() => setConfirmDelete(true)}>
              Remove
            </button>
          ))}
        <div className="ml-auto flex gap-2">
          <button type="button" className="btn-ghost" onClick={onDone}>
            Cancel
          </button>
          <button className="btn-primary" disabled={!name.trim()}>
            Save
          </button>
        </div>
      </div>
    </form>
  );
}
