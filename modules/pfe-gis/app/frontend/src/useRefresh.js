import { useEffect } from 'react';

// Runs refresh when the user comes back to the window, so a change made by
// someone else (a decision, a new application) appears without reloading.
export function useRefresh(refresh) {
  useEffect(() => {
    const onReturn = () => document.visibilityState === 'visible' && refresh();
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [refresh]);
}
