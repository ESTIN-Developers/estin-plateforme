// A date picker in the style of the app. The value is a day: 2027-06-12.
// Keyboard: arrows move by a day or a week, Page Up and Page Down by a month,
// Enter chooses, Escape closes.
import { useEffect, useId, useRef, useState } from 'react';
import { formatDay } from '../format.js';
import Icon from './icons.jsx';
import { controlClass } from './ui.jsx';

const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const MOVES = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
const pad = (n) => String(n).padStart(2, '0');
const toText = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toDate = (text) => new Date(`${text}T12:00`); // noon, so no time zone changes the day

// n months later, on the same day or the last one of a shorter month.
function addMonths(d, n) {
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
  return new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last), 12);
}

export default function DateField({ label, value, min, onChange }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(value || min);
  const id = useId();
  const box = useRef(null);
  const button = useRef(null);
  const grid = useRef(null);

  const day = toDate(active);
  const first = new Date(day.getFullYear(), day.getMonth(), 1, 12);
  const blanks = (first.getDay() + 6) % 7; // the week starts on Monday
  const count = new Date(day.getFullYear(), day.getMonth() + 1, 0).getDate();
  const month = day.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const go = (d) => setActive(toText(d) < min ? min : toText(d));

  function close(focus) {
    setOpen(false);
    if (focus) button.current.focus();
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') close(true);
    else if (MOVES[e.key])
      go(new Date(day.getFullYear(), day.getMonth(), day.getDate() + MOVES[e.key], 12));
    else if (e.key === 'PageUp' || e.key === 'PageDown')
      go(addMonths(day, e.key === 'PageUp' ? -1 : 1));
    else return;
    e.preventDefault();
  }

  useEffect(() => {
    if (!open) return;
    const outside = (e) => !box.current.contains(e.target) && setOpen(false);
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  // The keyboard focus follows the active day, but not while using the month arrows.
  useEffect(() => {
    if (open && !document.activeElement?.closest('[data-month]'))
      grid.current.querySelector('[tabindex="0"]')?.focus();
  }, [open, active]);

  const monthButton = (step, icon, text) => (
    <button
      type="button"
      data-month
      aria-label={text}
      disabled={step < 0 && toText(first) <= min}
      onClick={() => go(addMonths(day, step))}
      className="flex size-9 items-center justify-center rounded-lg text-body hover:bg-page disabled:opacity-30"
    >
      <Icon name={icon} className="size-4" />
    </button>
  );

  return (
    <div
      ref={box}
      className="relative flex min-w-0 flex-1 basis-56 flex-col gap-1.5"
      onBlur={(e) =>
        open && e.relatedTarget && !box.current.contains(e.relatedTarget) && setOpen(false)
      }
    >
      <span id={`${id}-label`} className="text-[13px] font-semibold text-muted">
        {label}
      </span>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-labelledby={`${id}-label ${id}-value`}
        onClick={() => {
          setActive(value || min);
          setOpen(!open);
        }}
        className={`${controlClass} flex h-11 w-full items-center justify-between gap-2 pl-3.5 pr-3 text-left transition-colors ${open ? 'border-primary' : 'hover:border-muted'}`}
      >
        <span id={`${id}-value`} className="truncate">
          {value ? formatDay(value) : 'Choose a date'}
        </span>
        <Icon name="defense" className="size-4 text-muted" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={label}
          onKeyDown={onKeyDown}
          className="appear absolute left-0 top-full z-30 mt-1.5 w-[17.5rem] rounded-xl border border-control bg-surface p-3 shadow-lg shadow-black/15"
        >
          <div className="flex items-center justify-between">
            {monthButton(-1, 'back', 'Previous month')}
            <span aria-live="polite" className="text-sm font-semibold">
              {month}
            </span>
            {monthButton(1, 'next', 'Next month')}
          </div>
          <div
            aria-hidden="true"
            className="mt-1 grid grid-cols-7 text-center text-xs font-semibold text-muted"
          >
            {DAYS.map((d) => (
              <span key={d} className="py-1.5">
                {d}
              </span>
            ))}
          </div>
          <div ref={grid} className="grid grid-cols-7 justify-items-center text-sm">
            {Array.from({ length: count }, (_, i) => {
              const text = `${active.slice(0, 8)}${pad(i + 1)}`;
              return (
                <button
                  key={text}
                  type="button"
                  aria-label={formatDay(text)}
                  aria-pressed={text === value}
                  disabled={text < min}
                  tabIndex={text === active ? 0 : -1}
                  style={i === 0 ? { gridColumnStart: blanks + 1 } : undefined}
                  onClick={() => {
                    onChange(text);
                    close(true);
                  }}
                  className={`flex size-9 items-center justify-center rounded-lg tabular-nums disabled:opacity-35 ${text === value ? 'bg-fill font-semibold text-white' : 'enabled:hover:bg-primary-soft'}`}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
