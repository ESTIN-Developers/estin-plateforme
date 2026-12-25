'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from '@estin/shell-ui';

/**
 * Message de réussite d'une action. Il prend le focus à chaque annonce : le bouton qui a lancé
 * l'action disparaît souvent avec le nouvel état.
 */
export function useNotice() {
  // Un objet par annonce : deux messages identiques de suite prennent chacun le focus.
  const [announced, setAnnounced] = useState<{ message: string }>();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => ref.current?.focus(), [announced]);

  return {
    notice: announced && (
      <div ref={ref} tabIndex={-1}>
        <Alert tone="success">{announced.message}</Alert>
      </div>
    ),
    announce: useCallback((message: string) => setAnnounced({ message }), []),
  };
}
