import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { useApp } from '../app/session';
import { CardForm } from '../components/CardForm';
import { isDeletedCard } from '../domain/accounting';
import { addCopy, contentsOf, copyDetails } from '../domain/duplicateCard';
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

/** Adds a blank card, or with ?from=<card id> a copy of that card. */
export function NewCardPage() {
  const { state, cardsById, me, run, notify, familyFeatures } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  if (!familyFeatures) return <Navigate to="/cards" replace />;

  const fromId = params.get('from') ?? '';
  const source = isDeletedCard(state.cardStates[fromId]) ? undefined : cardsById[fromId];
  const back = source ? `/cards/${source.id}` : '/cards';
  const contents = source && contentsOf(source, state.cardStates[source.id]);
  const isParent = me.role === 'parent';

  async function add(d: Required<CardDetails>) {
    let id = '';
    let missed: string[] = [];
    const ok = await run(async (r) => {
      if (contents) ({ id, missed } = await addCopy(r, d, contents, { id: me.id, isParent }));
      else id = await r.addCard(d, me.id);
    });
    if (!ok) return;
    notify(missed.length > 0 ? `${d.name} added, but these didn't copy: ${missed.join(', ')}. Add them here.` : `${d.name} added`);
    navigate(`/cards/${id}`, { replace: true });
  }

  return (
    <div className="space-y-4">
      <Link to={back} className="text-sm font-semibold text-muted hover:text-ink">
        &lsaquo; {source ? source.name : 'All cards'}
      </Link>
      <div>
        <h1 className="h-page">{source ? 'Duplicate card' : 'Add a card'}</h1>
        <p className="mt-1 text-muted">
          {source
            ? `The copy keeps the CPE, standard and notes${contents && contents.payCents > 0 ? (isParent ? ', plus the allowance' : ' (a parent can add the allowance)') : ''}, and starts without an owner. Splitting the work? Lower the hours here, then on ${source.name} too.`
            : 'You can write its CPE, standard and allowance on the next page.'}
        </p>
      </div>
      <div className="card-surface p-5 sm:p-6">
        <CardForm
          key={source?.id ?? ''}
          initial={source ? copyDetails(source) : BLANK}
          submitLabel={source ? 'Create copy' : 'Add card'}
          onSubmit={add}
          onCancel={() => navigate(back)}
        />
      </div>
    </div>
  );
}
