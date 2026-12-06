/** Dociąga wszystkie strony zapytania stronicowanego (krótkie listy: ranking, historia punktów, instrukcje). */
import { useEffect } from 'react';

type Paged = { hasNextPage: boolean; isFetchingNextPage: boolean; isError: boolean; fetchNextPage: () => unknown };

export function useAllPages(q: Paged) {
  const { hasNextPage, isFetchingNextPage, isError, fetchNextPage } = q;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isError) fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isError, fetchNextPage]);
}
