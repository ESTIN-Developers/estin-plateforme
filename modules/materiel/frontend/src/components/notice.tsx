'use client';

import { Alert } from '@estin/shell-ui';
import { useSearchParam } from '../hooks';

/** Confirmation d'une écriture faite sur la page précédente (`?fait=created`). */
export function Notice({ messages }: { messages: Record<string, string> }) {
  const done = useSearchParam('fait');
  const message = done && Object.hasOwn(messages, done) ? messages[done] : undefined;
  return message ? <Alert tone="success">{message}</Alert> : null;
}
