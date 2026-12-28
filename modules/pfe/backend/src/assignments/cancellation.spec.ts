import { describe, expect, it } from 'vitest';
import { cancellationBlocker, cancellationRefusal } from './cancellation.js';

const dossier = (
  soutenance: { statut: 'PROGRAMMEE' | 'RAPPORT_DEPOSE' } | null,
  documents = 0,
) => ({
  soutenance,
  _count: { documents },
});

describe("règle de l'annulation d'une affectation (M-5)", () => {
  it('annulable : ni soutenance ni pièce', () => {
    expect(cancellationBlocker(dossier(null))).toBeNull();
  });

  it('la soutenance passe avant les pièces, selon son état', () => {
    expect(cancellationBlocker(dossier({ statut: 'PROGRAMMEE' }, 2))).toBe('defense-scheduled');
    expect(cancellationBlocker(dossier({ statut: 'RAPPORT_DEPOSE' }, 4))).toBe('defense-held');
  });

  it('pièces déposées, sans soutenance (une soutenance annulée est supprimée)', () => {
    expect(cancellationBlocker(dossier(null, 1))).toBe('documents');
  });

  it('un message de refus (409) par raison ; une soutenance tenue ne s’annule pas', () => {
    expect(cancellationRefusal('defense-scheduled')).toBe(
      "La soutenance est programmée : annulez-la d'abord.",
    );
    expect(cancellationRefusal('defense-held')).toBe(
      "La soutenance a eu lieu (rapport déposé) : l'affectation ne peut plus être annulée.",
    );
    expect(cancellationRefusal('documents')).toBe(
      "Des pièces sont déjà déposées dans le dossier : l'affectation ne peut plus être annulée.",
    );
  });
});
