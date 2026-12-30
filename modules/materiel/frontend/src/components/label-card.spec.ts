import { describe, expect, it } from 'vitest';
import { labelDocument, qrSvg } from './label-card';

describe('étiquette (US06)', () => {
  const label = {
    url: 'https://litan.example/materiel/equipements/11111111-1111-4111-8111-111111111111',
    reference: 'LIT-<script>"1"',
    designation: 'Écran & câble',
  };

  it('dessine un QR code différent pour chaque adresse, identique pour la même', () => {
    expect(qrSvg(label.url, 'a')).toBe(qrSvg(label.url, 'a'));
    expect(qrSvg(label.url, 'a')).not.toBe(qrSvg(`${label.url}2`, 'a'));
  });

  it('porte le QR code, la référence et la désignation, sans injecter de HTML', () => {
    const html = labelDocument(label);
    expect(html).toContain('<svg');
    expect(html).toContain('Écran &amp; câble');
    expect(html).toContain('LIT-&lt;script&gt;&quot;1&quot;');
    expect(html).not.toContain('<script>');
  });
});
