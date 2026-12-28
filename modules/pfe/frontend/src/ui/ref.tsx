import { Children, type ReactNode } from 'react';

/**
 * Formes exactes des cotes et identifiants affichés, de longueur bornée (M-2) ; un texte libre qui
 * leur ressemble (« iot-2026-capteurs-intelligents-… ») reste sécable à ses tirets.
 * - Module : cote d'un sujet `PFE-2027-014` (numéro de 3 chiffres au moins), d'une soutenance
 *   `S-0001`.
 * - Référentiel (formes des contrats de `platform/core-data`) : personne `etu-0084`, `ens-0010`,
 *   `adm-0001`, `tst-0001` ; département `dep-0002` ; année `au-2026-2027` ; promotion
 *   `pro-2026-3cs-ia` ; groupe `grp-2026-3cs-ia-g1` ; salle `sal-c101`, `sal-amphi-a`.
 */
const REFERENCE_FORMS = [
  /PFE-\d{4}-\d{3,6}/,
  /S-\d{4,6}/,
  /(?:etu|ens|adm|tst|dep)-\d{4}/,
  /au-\d{4}-\d{4}/,
  /pro-\d{4}-\d[a-z]{2}(?:-[a-z]{2,10})?/,
  /grp-\d{4}-\d[a-z]{2}(?:-[a-z]{2,10})?-g\d{1,2}/,
  /sal-[a-z0-9-]{2,20}/,
];

/**
 * Ses tirets sont des points de coupure pour le navigateur : sans précaution, « PFE-2027- / 014 »
 * se coupe en fin de ligne. Une cote est entière : ni lettre, chiffre, tiret ou soulignement juste
 * avant ou juste après (un nom de fichier, `PFE-2027-014_memoire_v2.pdf`, n'en contient donc
 * aucune ; un mot plus long que la forme non plus).
 */
const REFERENCE = new RegExp(
  `(?<![\\w-])(${REFERENCE_FORMS.map((form) => form.source).join('|')})(?![\\w-])`,
);

/** Une cote ou un identifiant d'un seul tenant, dans un tableau comme dans un texte. */
export function Ref({ children }: { children: ReactNode }) {
  return (
    <span className="nobr" style={{ whiteSpace: 'nowrap' }}>
      {children}
    </span>
  );
}

/**
 * Texte dont chaque cote ou identifiant ne se coupe jamais (`Ref`) : « Vous êtes affecté au sujet
 * PFE-2027-001 », « PFE-2027-002 · etu-0084 ». Sans cote, le texte est rendu tel quel.
 */
export function keepRefs(text: string): ReactNode {
  const parts = text.split(REFERENCE);
  if (parts.length === 1) return text;
  // `split` avec un groupe : les cotes aux rangs impairs, le texte autour aux rangs pairs.
  return parts.map((part, index) =>
    index % 2 === 1 ? <Ref key={index}>{part}</Ref> : part || null,
  );
}

/** `keepRefs` appliqué aux textes d'un contenu (chaîne, ou textes directs d'une liste d'enfants). */
export function keepRefsIn(node: ReactNode): ReactNode {
  if (typeof node === 'string') return keepRefs(node);
  if (!Array.isArray(node)) return node;
  return Children.map(node, (child) => (typeof child === 'string' ? keepRefs(child) : child));
}
