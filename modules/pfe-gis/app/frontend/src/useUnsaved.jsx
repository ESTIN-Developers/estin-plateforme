import { useEffect, useRef } from 'react';
import { useBlocker } from 'react-router-dom';
import { ConfirmDialog } from './components/ui.jsx';

let unsaved = false;
export const hasUnsavedText = () => unsaved;

// Asks before leaving a form with text that was not saved.
// Returns the dialog to render, and allowLeaving() to call once it is saved.
export function useUnsaved(dirty) {
  const allowed = useRef(false);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && !allowed.current && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    unsaved = dirty;
    const warn = (e) => {
      if (dirty && !allowed.current) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      unsaved = false;
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty]);

  const dialog = blocker.state === 'blocked' && (
    <LeaveDialog onLeave={() => blocker.proceed()} onStay={() => blocker.reset()} />
  );
  return { dialog, allowLeaving: () => (allowed.current = true) };
}

export function LeaveDialog({ onLeave, onStay }) {
  return (
    <ConfirmDialog
      title="Leave without saving?"
      confirmLabel="Leave"
      cancelLabel="Keep writing"
      kind="danger"
      onConfirm={onLeave}
      onCancel={onStay}
    >
      What you wrote on this page will be lost.
    </ConfirmDialog>
  );
}
