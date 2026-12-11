import type { ReactNode } from 'react';
import type { SuitId } from '../data/types';
import type { Member } from '../repo/types';
import { SUIT_BY_ID } from '../domain/suits';

export function SuitBadge({ suit, small }: { suit: SuitId; small?: boolean }) {
  const s = SUIT_BY_ID[suit];
  return (
    <span
      className={`chip ${small ? 'px-1.5 text-[11px]' : ''}`}
      style={{ color: s.color, background: `color-mix(in srgb, ${s.color} 12%, white)` }}
    >
      <span aria-hidden>{s.icon}</span>
      {small ? s.short : s.label}
    </span>
  );
}

export function Avatar({ member, size = 28 }: { member: Pick<Member, 'name' | 'color'>; size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white"
      style={{ background: member.color, width: size, height: size, fontSize: size * 0.42 }}
    >
      {member.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function MemberChip({ member }: { member: Member | null | undefined }) {
  if (!member) {
    return <span className="chip bg-stone-100 text-muted">Unowned</span>;
  }
  return (
    <span className="chip pl-0.5" style={{ background: `color-mix(in srgb, ${member.color} 14%, white)`, color: member.color }}>
      <Avatar member={member} size={18} />
      {member.name}
    </span>
  );
}

export function PlaceholderBadge() {
  return (
    <span className="chip border border-dashed border-amber-400 bg-amber-50 text-[10px] uppercase tracking-wider text-amber-800">
      Placeholder
    </span>
  );
}

export function Section({ title, action, children, className = '' }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card-surface p-4 sm:p-5 ${className}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="h-section">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">{children}</p>;
}

/** Horizontal bar, value relative to max. */
export function Bar({ value, max, color, label }: { value: number; max: number; color: string; label?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="h-3 w-full overflow-hidden rounded-full bg-stone-100" role="img" aria-label={label}>
      <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

/** A stacked bar of member shares (percent), used for baseline splits. */
export function SplitBar({ parts }: { parts: { color: string; percent: number; label: string }[] }) {
  return (
    <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-stone-100">
      {parts.map((p, i) => (
        <div key={i} title={`${p.label}: ${p.percent}%`} style={{ width: `${p.percent}%`, background: p.color }} />
      ))}
    </div>
  );
}
