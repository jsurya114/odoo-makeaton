// Keeps a list's page and filters in the address, so a refresh or a shared link shows the same list.
import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

export function useListParams() {
  const [params, setParams] = useSearchParams();

  /** Sets one value, or removes it when empty. A new filter starts the list on page 1 again. */
  const change = useCallback(
    (name: string, value: string | null, options?: { replace: boolean }) =>
      setParams((previous) => {
        const next = new URLSearchParams(previous);
        if (value) next.set(name, value);
        else next.delete(name);
        if (name !== 'page') next.delete('page');
        return next;
      }, options),
    [setParams],
  );

  return {
    params,
    page: Math.max(1, Math.trunc(Number(params.get('page'))) || 1),
    change,
    goToPage: (page: number) => change('page', page > 1 ? String(page) : null),
  };
}
