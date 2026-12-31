// A drop-down list in the style of the app. The browser's own list cannot be
// styled, so this one is drawn here and keeps the same keyboard use: arrows,
// Home, End, Enter, Space, Escape, Tab, and typing the first letters.
import { useEffect, useId, useRef, useState } from 'react';
import Icon from './icons.jsx';
import { controlClass } from './ui.jsx';

const LIST_WIDTH = 256; // the widest the list can be, as in max-w-64

// `all` is the first choice, with an empty value. An option is a text, or [value, text].
export default function Select({ label, value, onChange, all, options }) {
  const items = [['', all], ...options.map((o) => (Array.isArray(o) ? o : [o, o]))];
  const selected = Math.max(
    0,
    items.findIndex(([v]) => v === value),
  );
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(selected);
  const [toLeft, setToLeft] = useState(false);
  const id = useId();
  const box = useRef(null);
  const button = useRef(null);
  const list = useRef(null);
  const typed = useRef({ text: '', at: 0 });

  function show() {
    const { left } = button.current.getBoundingClientRect();
    setToLeft(left + LIST_WIDTH > document.documentElement.clientWidth);
    setActive(selected);
    setOpen(true);
    button.current.focus();
  }

  function choose(i) {
    setOpen(false);
    if (items[i] && i !== selected) onChange(items[i][0]);
  }

  // Typing letters goes to the next choice that starts with them.
  function find(key) {
    const now = Date.now();
    const text = (now - typed.current.at < 600 ? typed.current.text : '') + key.toLowerCase();
    typed.current = { text, at: now };
    const from = open ? active : selected;
    const order = items.map((_, i) => (from + i + (text.length === 1 ? 1 : 0)) % items.length);
    return order.find((i) => items[i][1].toLowerCase().startsWith(text));
  }

  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const last = items.length - 1;
    const typing = e.key === ' ' && typed.current.text && Date.now() - typed.current.at < 600;
    if (/^[\p{L}\p{N}]$/u.test(e.key) || typing) {
      e.preventDefault();
      const i = find(e.key);
      if (!open) show();
      if (i !== undefined) setActive(i);
      return;
    }
    if (!open) {
      if (!['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) return;
      e.preventDefault();
      show();
      return;
    }
    if (e.key === 'Tab') return choose(active);
    const move = {
      ArrowDown: Math.min(active + 1, last),
      ArrowUp: Math.max(active - 1, 0),
      Home: 0,
      End: last,
    }[e.key];
    if (move !== undefined) setActive(move);
    else if (e.key === 'Enter' || e.key === ' ') choose(active);
    else if (e.key === 'Escape') setOpen(false);
    else return;
    e.preventDefault();
  }

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e) => {
      if (!box.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  // Keep the active choice in view, on short screens and in long lists.
  useEffect(() => {
    if (open) list.current.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  return (
    <div ref={box} className="relative flex min-w-0 flex-1 basis-36 flex-col gap-1.5">
      <span
        id={`${id}-label`}
        onClick={() => button.current.focus()}
        className="text-[13px] font-semibold text-muted"
      >
        {label}
      </span>
      <button
        ref={button}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-labelledby={`${id}-label ${id}-value`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
        className={`${controlClass} flex h-11 w-full items-center justify-between gap-2 pl-3.5 pr-3 text-left transition-colors ${open ? 'border-primary' : 'hover:border-muted'}`}
      >
        <span id={`${id}-value`} className="truncate">
          {items[selected][1]}
        </span>
        <Icon
          name="down"
          className={`size-4 text-muted transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && (
        <ul
          ref={list}
          id={`${id}-list`}
          role="listbox"
          aria-labelledby={`${id}-label`}
          onMouseDown={(e) => e.preventDefault()} // the button keeps the focus
          className={`appear absolute top-full z-30 mt-1.5 max-h-72 w-max min-w-full max-w-64 overflow-y-auto rounded-xl border border-control bg-surface p-1.5 text-[15px] shadow-lg shadow-black/15 ${toLeft ? 'right-0' : 'left-0'}`}
        >
          {items.map(([v, text], i) => (
            <li
              key={v}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === selected}
              onClick={() => choose(i)}
              onMouseMove={() => i !== active && setActive(i)}
              className={`flex min-h-10 cursor-pointer scroll-m-1.5 items-center justify-between gap-3 rounded-lg px-2.5 py-2 leading-snug ${
                i === active ? 'bg-primary-soft' : ''
              } ${i === selected ? 'font-semibold text-primary' : 'text-ink'}`}
            >
              {text}
              <Icon name="check" className={`size-4 ${i === selected ? '' : 'invisible'}`} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
