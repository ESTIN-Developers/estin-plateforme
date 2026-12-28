'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from '@estin/shell-ui';

type NoticeTone = 'success' | 'warning';

/**
 * Résultat d'une action. Il prend le focus à chaque annonce : le bouton qui a lancé l'action
 * disparaît souvent avec le nouvel état.
 */
export function useNotice() {
  // Un objet par annonce : deux messages identiques de suite prennent chacun le focus.
  const [announced, setAnnounced] = useState<{ message: string; tone: NoticeTone }>();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => ref.current?.focus(), [announced]);

  return {
    notice: announced && (
      <div ref={ref} tabIndex={-1}>
        <Alert tone={announced.tone}>{announced.message}</Alert>
      </div>
    ),
    announce: useCallback(
      (message: string, tone: NoticeTone = 'success') => setAnnounced({ message, tone }),
      [],
    ),
    clearNotice: useCallback(() => setAnnounced(undefined), []),
  };
}
