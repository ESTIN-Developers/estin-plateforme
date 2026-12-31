import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { useRefresh } from './useRefresh.js';

// Loads an API path and keeps { data, error, loading }; reload() fetches again.
export function useLoad(path) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const current = useRef(path); // a late answer to an older path is ignored
  current.current = path;

  const reload = useCallback(() => {
    if (!path) return Promise.resolve();
    const show = (next) =>
      current.current === path && setState({ data: null, error: null, loading: false, ...next });
    return api(path).then(
      (data) => show({ data }),
      (error) => show({ error }),
    );
  }, [path]);

  useEffect(() => {
    setState((s) => ({ ...s, loading: true }));
    reload();
  }, [reload]);

  // In the background, a failed refresh keeps what is already on screen.
  const refresh = useCallback(() => {
    if (path)
      api(path)
        .then((data) => current.current === path && setState({ data, error: null, loading: false }))
        .catch(() => {});
  }, [path]);
  useRefresh(refresh);

  return { ...state, reload };
}
