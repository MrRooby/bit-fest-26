/**
 * Zdjęcia ogłoszenia czekające w kolejce modułu aparatu. Gdy któreś dotrze na serwer,
 * odświeża szczegóły ogłoszenia, żeby nowe zdjęcie się pokazało.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { getQueue, subscribeQueue, type QueueEntry } from '@/modules/camera';

import { marketKeys } from './api';

function countFor(entries: QueueEntry[], listingId: number) {
  let pending = 0;
  let failed = 0;
  for (const e of entries) {
    if (e.itemType !== 'listing' || e.itemId !== listingId) continue;
    if (e.status === 'failed') failed += 1;
    else pending += 1;
  }
  return { pending, failed };
}

export function useListingUploads(listingId: number | null) {
  const client = useQueryClient();
  const [state, setState] = useState({ pending: 0, failed: 0 });

  useEffect(() => {
    if (listingId == null) return;
    let alive = true;
    let lastPending = -1;
    const apply = (entries: QueueEntry[]) => {
      if (!alive) return;
      const next = countFor(entries, listingId);
      if (lastPending > next.pending) {
        void client.invalidateQueries({ queryKey: marketKeys.listing(listingId) });
        void client.invalidateQueries({ queryKey: ['images', 'listing', listingId] });
      }
      lastPending = next.pending;
      setState(next);
    };
    const unsubscribe = subscribeQueue(apply);
    getQueue()
      .then(apply)
      .catch(() => {});
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [client, listingId]);

  return state;
}
