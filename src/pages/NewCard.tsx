import { Link, Navigate, useNavigate } from 'react-router';
import { useApp } from '../app/session';
import { CardForm } from '../components/CardForm';
import type { CardDetails } from '../repo/types';

const BLANK: Required<CardDetails> = {
  name: '',
  summary: '',
  suit: 'home',
  hoursPerWeek: 1,
  frequency: 'weekly',
  dailyGrind: false,
  happyHand: false,
  expected: false,
  minOwnerAge: 11,
  minHelperAge: null,
};

export function NewCardPage() {
  const { me, run, familyFeatures } = useApp();
  const navigate = useNavigate();
  if (!familyFeatures) return <Navigate to="/cards" replace />;

  async function add(d: Required<CardDetails>) {
    let id = '';
    const ok = await run(async (r) => {
      id = await r.addCard(d, me.id);
    }, `${d.name} added`);
    if (ok) navigate(`/cards/${id}`, { replace: true });
  }

  return (
    <div className="space-y-4">
      <Link to="/cards" className="text-sm font-semibold text-muted hover:text-ink">
        &lsaquo; All cards
      </Link>
      <div>
        <h1 className="h-page">Add a card</h1>
        <p className="mt-1 text-muted">You can write its CPE, standard and allowance on the next page.</p>
      </div>
      <div className="card-surface p-5 sm:p-6">
        <CardForm initial={BLANK} submitLabel="Add card" onSubmit={add} onCancel={() => navigate('/cards')} />
      </div>
    </div>
  );
}
