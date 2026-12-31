import { createContext, useCallback, useContext, useRef, useState } from 'react';
import Icon from './components/icons.jsx';

// Short messages that confirm an action, then disappear.
const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

const VISIBLE_MS = 6000;

export function ToastProvider({ children }) {
  const [message, setMessage] = useState('');
  const timer = useRef();
  const hide = useCallback(() => setMessage(''), []);
  const show = useCallback(
    (text) => {
      clearTimeout(timer.current);
      setMessage(text);
      timer.current = setTimeout(hide, VISIBLE_MS);
    },
    [hide],
  );
  const wait = () => clearTimeout(timer.current);
  const resume = () => (timer.current = setTimeout(hide, VISIBLE_MS / 2));

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        role="status"
        className="pointer-events-none fixed inset-x-4 bottom-5 z-20 flex justify-center sm:justify-end"
      >
        {message && (
          <div
            key={message}
            onMouseEnter={wait}
            onMouseLeave={resume}
            className="appear pointer-events-auto flex max-w-[420px] items-start gap-3 rounded-xl border border-line bg-surface py-3 pl-4 pr-2 text-sm leading-relaxed shadow-lg"
          >
            <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-ok text-surface">
              <Icon name="check" className="size-3" />
            </span>
            <span className="min-w-0">{message}</span>
            <button
              type="button"
              onClick={hide}
              aria-label="Close message"
              className="-my-1 flex size-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-page"
            >
              <Icon name="close" className="size-4" />
            </button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
