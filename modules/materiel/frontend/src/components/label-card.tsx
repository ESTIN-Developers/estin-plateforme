'use client';

import { useCallback, useMemo } from 'react';
import qrcode from 'qrcode-generator';
import { Alert, Button } from '@estin/shell-ui';
import { get } from '../api';
import { useLoaded } from '../hooks';
import { fill, m } from '../i18n';
import type { EquipmentLabel } from '../types';
import { Await, css } from '../ui';

const MARGIN = 4;

/** QR code en SVG : net à toute taille d'impression. Correction moyenne, marge réglementaire. */
export function qrSvg(text: string, title: string): string {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const count = code.getModuleCount();
  let path = '';
  for (let row = 0; row < count; row += 1) {
    for (let column = 0; column < count; column += 1) {
      if (code.isDark(row, column)) path += `M${column + MARGIN} ${row + MARGIN}h1v1h-1z`;
    }
  }
  const size = count + 2 * MARGIN;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size * 8}" height="${size * 8}" role="img" aria-label="${escapeHtml(title)}">` +
    `<rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#000" shape-rendering="crispEdges"/></svg>`
  );
}

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
export const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (character) => ENTITIES[character] ?? character);

/** Étiquette seule, à imprimer : QR code, référence et désignation (US06). */
export const labelDocument = (label: EquipmentLabel): string => `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><title>${escapeHtml(label.reference)}</title><style>
@page { size: 62mm 40mm; margin: 2mm }
body { margin: 0; display: flex; gap: 2mm; align-items: center; height: 36mm; font-family: Arial, sans-serif; color: #000 }
svg { width: 32mm; height: 32mm; flex: none }
strong { display: block; font-size: 11pt; overflow-wrap: anywhere }
span { font-size: 8pt; overflow-wrap: anywhere }
</style></head><body>${qrSvg(label.url, label.reference)}<div><strong>${escapeHtml(label.reference)}</strong><span>${escapeHtml(label.designation)}</span></div></body></html>`;

/** Imprime depuis un cadre isolé : ni le menu ni les styles de la coque ne sortent sur l'étiquette. */
function print(label: EquipmentLabel): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
  frame.srcdoc = labelDocument(label);
  frame.onload = () => {
    const view = frame.contentWindow;
    if (!view) return;
    view.onafterprint = () => frame.remove();
    view.focus();
    view.print();
  };
  document.body.append(frame);
}

function download(label: EquipmentLabel): void {
  const url = URL.createObjectURL(
    new Blob([qrSvg(label.url, label.reference)], { type: 'image/svg+xml' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = `qr-${label.reference.replace(/[^\w.-]+/g, '-')}.svg`;
  link.click();
  URL.revokeObjectURL(url);
}

export function LabelCard({ equipmentId }: { equipmentId: string }) {
  const { state, reload } = useLoaded(
    useCallback(() => get<EquipmentLabel>(`/equipment/${equipmentId}/label`), [equipmentId]),
  );
  return (
    <Await of={state} reload={reload}>
      {(label) => <Label label={label} />}
    </Await>
  );
}

function Label({ label }: { label: EquipmentLabel }) {
  const svg = useMemo(
    () => qrSvg(label.url, fill(m.equipment.qrAlt, { reference: label.reference })),
    [label],
  );
  const local = new URL(label.url).hostname === 'localhost';
  return (
    <div className={`${css.panel} ${css.label}`}>
      {/* Seul contenu variable du SVG : la référence, échappée par qrSvg. */}
      <div dangerouslySetInnerHTML={{ __html: svg }} />
      <p>{label.reference}</p>
      {local && <Alert tone="info">{m.equipment.qrLocalhost}</Alert>}
      <div className={css.stack}>
        <Button onClick={() => print(label)}>{m.equipment.print}</Button>
        <Button variant="secondary" onClick={() => download(label)}>
          {m.equipment.download}
        </Button>
      </div>
    </div>
  );
}
