import { useState } from 'react';
import { useApp } from '../app/session';
import type { Card } from '../data/types';
import { ConfirmDelete } from './ConfirmDelete';

/**
 * Deleting a card (soft delete for the whole family): owned cards ask first, and every
 * delete offers Undo. Returns the request function and the dialog to render.
 */
export function useCardDelete() {
  const { state, me, memberById, run, notify } = useApp();
  const [confirming, setConfirming] = useState<Card | null>(null);

  async function doDelete(card: Card) {
    setConfirming(null);
    const ok = await run((r) => r.deleteCard(card.id, me.id));
    if (ok) notify(`${card.name} deleted`, { label: 'Undo', run: () => void run((r) => r.restoreCard(card.id, me.id), `${card.name} restored`) });
  }

  function requestDelete(card: Card) {
    if (state.cardStates[card.id]?.ownerId) setConfirming(card);
    else void doDelete(card);
  }

  const ownerName = confirming ? (memberById[state.cardStates[confirming.id]?.ownerId ?? '']?.name ?? 'someone') : '';
  const dialog = confirming ? (
    <ConfirmDelete
      text={`${confirming.name} is owned by ${ownerName}. Delete it for everyone?`}
      onCancel={() => setConfirming(null)}
      onConfirm={() => void doDelete(confirming)}
    />
  ) : null;

  return { requestDelete, dialog };
}
