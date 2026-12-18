import { ApiException } from '@estin/shell-nest';
import { describe, expect, it } from 'vitest';
import {
  BodyPipe,
  CONTROL_CHARACTER_MESSAGE,
  LINE_BREAK_MESSAGE,
  PatternParamPipe,
  QueryPipe,
  RefParamPipe,
  rules,
  validateBody,
  validateQuery,
  type BodyRules,
} from './validation.js';

/** Champs fautifs d'une validation refusée (422 VALIDATION_FAILED). */
function fieldsOf(run: () => unknown) {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ApiException);
    const body = (error as ApiException).body;
    expect((error as ApiException).getStatus()).toBe(422);
    expect(body.code).toBe('VALIDATION_FAILED');
    return (body.detail as { fields: unknown[] }).fields;
  }
  throw new Error('La validation aurait dû échouer.');
}

describe('validateur commun du module', () => {
  describe('rules.string', () => {
    const check = rules.string({ min: 3, max: 10 }, 'Saisissez un texte.', {
      min: 'Trois caractères au moins.',
      max: 'Dix caractères au plus.',
    });

    it('retire les espaces autour, puis contrôle la longueur', () => {
      expect(check('  abcd  ')).toEqual({ ok: true, value: 'abcd' });
      expect(check('  ab  ')).toEqual({
        ok: false,
        rule: 'MIN_LENGTH',
        message: 'Trois caractères au moins.',
      });
      expect(check('abcdefghijk')).toEqual({
        ok: false,
        rule: 'MAX_LENGTH',
        message: 'Dix caractères au plus.',
      });
    });

    it('absent → REQUIRED, pas une chaîne → TYPE (message principal)', () => {
      expect(check(undefined)).toEqual({
        ok: false,
        rule: 'REQUIRED',
        message: 'Saisissez un texte.',
      });
      expect(check(null)).toEqual({ ok: false, rule: 'REQUIRED', message: 'Saisissez un texte.' });
      expect(check(42)).toEqual({ ok: false, rule: 'TYPE', message: 'Saisissez un texte.' });
    });

    it('sans minimum, une chaîne vide est acceptée ; sans message dédié, le message principal', () => {
      const free = rules.string({ max: 5 }, 'Texte de 5 caractères au plus.');
      expect(free('   ')).toEqual({ ok: true, value: '' });
      expect(free('abcdef')).toEqual({
        ok: false,
        rule: 'MAX_LENGTH',
        message: 'Texte de 5 caractères au plus.',
      });
    });
  });

  describe('rules.string : caractères de contrôle (LOG-2)', () => {
    const line = rules.string({ max: 50 }, 'Saisissez un texte.');
    const multiline = rules.string({ max: 50, multiline: true }, 'Saisissez un texte.');
    /** U+0000 à U+001F et U+007F (DEL). */
    const controls = [
      ...Array.from({ length: 0x20 }, (_, code) => String.fromCharCode(code)),
      '\u007f',
    ];
    const layout = new Set(['\t', '\n', '\r']);

    it('texte sur une ligne : tout caractère de contrôle refusé (FORMAT), saut de ligne et tabulation compris', () => {
      for (const control of controls) {
        expect(line(`a${control}b`), JSON.stringify(control)).toEqual({
          ok: false,
          rule: 'FORMAT',
          message: layout.has(control) ? LINE_BREAK_MESSAGE : CONTROL_CHARACTER_MESSAGE,
        });
      }
      // Espaces de début et de fin retirés d'abord (saut de ligne final d'un copier-coller).
      expect(line('  titre\n')).toEqual({ ok: true, value: 'titre' });
    });

    it('texte sur plusieurs lignes : tabulation, saut de ligne et retour chariot admis, le reste refusé', () => {
      expect(multiline('ligne 1\r\nligne 2\tsuite')).toEqual({
        ok: true,
        value: 'ligne 1\r\nligne 2\tsuite',
      });
      for (const control of controls.filter((c) => !layout.has(c))) {
        expect(multiline(`a${control}b`), JSON.stringify(control)).toEqual({
          ok: false,
          rule: 'FORMAT',
          message: CONTROL_CHARACTER_MESSAGE,
        });
      }
    });

    it('le contrôle passe avant la longueur ; les autres caractères (accents, arabe, émojis) restent admis', () => {
      const short = rules.string({ min: 5, max: 50 }, 'Saisissez un texte.');
      expect(short('a\u0000')).toMatchObject({ ok: false, rule: 'FORMAT' });
      expect(line('Résumé « مرحبا » 🎓 — U+0085 \u0085 et U+00A0 \u00a0')).toMatchObject({
        ok: true,
      });
    });

    it('dans un corps et dans une requête : 422 sur le champ (body) ou query.<nom>', () => {
      expect(
        fieldsOf(() => validateBody({ title: line }, { title: 'QA titre \u0000 nul' })),
      ).toEqual([{ path: 'title', rule: 'FORMAT', message: CONTROL_CHARACTER_MESSAGE }]);
      expect(fieldsOf(() => validateQuery({ q: rules.optional(line) }, { q: 'a\u0000b' }))).toEqual(
        [{ path: 'query.q', rule: 'FORMAT', message: CONTROL_CHARACTER_MESSAGE }],
      );
    });
  });

  describe('rules.oneOf', () => {
    const check = rules.oneOf(['open', 'closed'], 'Choisissez « open » ou « closed ».');

    it('accepte une valeur de la liste, refuse le reste (NOT_ALLOWED)', () => {
      expect(check('open')).toEqual({ ok: true, value: 'open' });
      expect(check('OPEN')).toEqual({
        ok: false,
        rule: 'NOT_ALLOWED',
        message: 'Choisissez « open » ou « closed ».',
      });
      expect(check(1)).toMatchObject({ ok: false, rule: 'NOT_ALLOWED' });
      expect(check(undefined)).toMatchObject({ ok: false, rule: 'REQUIRED' });
    });
  });

  describe('rules.matches', () => {
    const check = rules.matches(/^ens-[0-9]{4}$/, "Identifiant d'enseignant attendu (ens-0000).");

    it('accepte un texte au format (espaces autour retirés), refuse le reste (FORMAT)', () => {
      expect(check(' ens-0010 ')).toEqual({ ok: true, value: 'ens-0010' });
      expect(check('etu-0083')).toEqual({
        ok: false,
        rule: 'FORMAT',
        message: "Identifiant d'enseignant attendu (ens-0000).",
      });
      expect(check('ens-00100')).toMatchObject({ ok: false, rule: 'FORMAT' });
      expect(check(10)).toMatchObject({ ok: false, rule: 'TYPE' });
      expect(check(undefined)).toMatchObject({ ok: false, rule: 'REQUIRED' });
    });
  });

  describe('rules.flag (case à cocher)', () => {
    const check = rules.flag("L'attestation vaut true (cochée) ou false.");

    it('booléen JSON, ou texte de formulaire : true / on (cochée), false (décochée)', () => {
      expect(check(true)).toEqual({ ok: true, value: true });
      expect(check(false)).toEqual({ ok: true, value: false });
      expect(check('true')).toEqual({ ok: true, value: true });
      expect(check('on')).toEqual({ ok: true, value: true });
      expect(check('false')).toEqual({ ok: true, value: false });
    });

    it('autre valeur → TYPE ; absente → REQUIRED (facultative avec rules.optional)', () => {
      expect(check('oui')).toEqual({
        ok: false,
        rule: 'TYPE',
        message: "L'attestation vaut true (cochée) ou false.",
      });
      expect(check(1)).toMatchObject({ ok: false, rule: 'TYPE' });
      expect(check(undefined)).toMatchObject({ ok: false, rule: 'REQUIRED' });
      expect(rules.optional(check)(undefined)).toEqual({ ok: true, value: undefined });
    });
  });

  describe('rules.stringList', () => {
    const check = rules.stringList(
      { maxItems: 2, maxLength: 5 },
      {
        type: 'Une liste de textes.',
        maxItems: 'Deux au plus.',
        itemType: 'Chaque élément est un texte.',
        itemMaxLength: 'Cinq caractères au plus par élément.',
      },
    );

    it('retire les espaces et les éléments vides', () => {
      expect(check([' a ', '', '  ', 'bb'])).toEqual({ ok: true, value: ['a', 'bb'] });
      expect(check([])).toEqual({ ok: true, value: [] });
    });

    it('refuse ce qui n’est pas une liste de textes, trop d’éléments, un élément trop long', () => {
      expect(check('a, b')).toEqual({ ok: false, rule: 'TYPE', message: 'Une liste de textes.' });
      expect(check(['a', 3])).toEqual({
        ok: false,
        rule: 'TYPE',
        message: 'Chaque élément est un texte.',
      });
      expect(check(['a', 'b', 'c'])).toEqual({
        ok: false,
        rule: 'MAX_ITEMS',
        message: 'Deux au plus.',
      });
      expect(check(['abcdef'])).toEqual({
        ok: false,
        rule: 'MAX_LENGTH',
        message: 'Cinq caractères au plus par élément.',
      });
      expect(check(undefined)).toMatchObject({ ok: false, rule: 'REQUIRED' });
    });

    it('refuse un élément qui contient un caractère de contrôle (LOG-2)', () => {
      expect(check(['a', 'b\u0000'])).toEqual({
        ok: false,
        rule: 'FORMAT',
        message: CONTROL_CHARACTER_MESSAGE,
      });
      expect(check(['a\nb'])).toEqual({ ok: false, rule: 'FORMAT', message: LINE_BREAK_MESSAGE });
    });
  });

  describe('rules.objectList (liste d’objets, erreurs par élément)', () => {
    type Item = { key: 'A' | 'B'; enabled: boolean };
    const ITEM_RULES = {
      key: rules.oneOf(['A', 'B'] as const, 'Clé A ou B.'),
      enabled: rules.boolean('Oui ou non.'),
    } satisfies BodyRules<Item>;
    const check = rules.objectList(
      ITEM_RULES,
      { maxItems: 2 },
      {
        type: 'Une liste d’objets.',
        maxItems: 'Deux au plus.',
        itemType: 'Chaque élément est un objet { key, enabled }.',
      },
    );

    it('valide chaque élément avec ses règles (espaces retirés, champs limités aux règles)', () => {
      expect(check([{ key: 'A', enabled: true }])).toEqual({
        ok: true,
        value: [{ key: 'A', enabled: true }],
      });
      expect(check([])).toEqual({ ok: true, value: [] });
    });

    it('pas une liste → TYPE, trop d’éléments → MAX_ITEMS, absente → REQUIRED', () => {
      expect(check({ key: 'A' })).toEqual({
        ok: false,
        rule: 'TYPE',
        message: 'Une liste d’objets.',
      });
      expect(
        check([
          { key: 'A', enabled: true },
          { key: 'B', enabled: true },
          { key: 'A', enabled: false },
        ]),
      ).toEqual({
        ok: false,
        rule: 'MAX_ITEMS',
        message: 'Deux au plus.',
      });
      expect(check(undefined)).toMatchObject({ ok: false, rule: 'REQUIRED' });
    });

    it('dans un corps : chaque erreur porte sur <champ>[<rang>].<sous-champ> (notation de P3)', () => {
      type Input = { events: Item[] };
      const RULES = { events: check } satisfies BodyRules<Input>;

      expect(fieldsOf(() => validateBody(RULES, { events: 'A' }))).toEqual([
        { path: 'events', rule: 'TYPE', message: 'Une liste d’objets.' },
      ]);

      expect(
        fieldsOf(() => validateBody(RULES, { events: [{ key: 'C', enabled: 'oui' }, 'B'] })),
      ).toEqual([
        { path: 'events[0].key', rule: 'NOT_ALLOWED', message: 'Clé A ou B.' },
        { path: 'events[0].enabled', rule: 'TYPE', message: 'Oui ou non.' },
        {
          path: 'events[1]',
          rule: 'TYPE',
          message: 'Chaque élément est un objet { key, enabled }.',
        },
      ]);

      expect(
        fieldsOf(() => validateBody(RULES, { events: [{ key: 'B', enabled: false, extra: 1 }] })),
      ).toEqual([
        {
          path: 'events[0].extra',
          rule: 'NOT_ALLOWED',
          message: "Le champ extra n'est pas accepté.",
        },
      ]);
    });
  });

  describe('rules.decimal (nombre décimal, d’un corps JSON ou d’un formulaire)', () => {
    const check = rules.decimal({ min: 0, max: 20, places: 2 }, 'Saisissez une note.');

    it('nombre JSON, ou texte avec un point ou une virgule (espaces retirés)', () => {
      expect(check(15.5)).toEqual({ ok: true, value: 15.5 });
      expect(check('15,5')).toEqual({ ok: true, value: 15.5 });
      expect(check(' 16.25 ')).toEqual({ ok: true, value: 16.25 });
      expect(check('0')).toEqual({ ok: true, value: 0 });
      expect(check(20)).toEqual({ ok: true, value: 20 });
    });

    it('absent → REQUIRED, illisible → TYPE, trop de décimales → FORMAT, hors bornes', () => {
      const failure = (rule: string) => ({ ok: false, rule, message: 'Saisissez une note.' });
      expect(check(undefined)).toEqual(failure('REQUIRED'));
      expect(check('')).toEqual(failure('REQUIRED'));
      expect(check('seize')).toEqual(failure('TYPE'));
      expect(check('1e1')).toEqual(failure('TYPE'));
      expect(check(Number.NaN)).toEqual(failure('TYPE'));
      expect(check(true)).toEqual(failure('TYPE'));
      expect(check('15.555')).toEqual(failure('FORMAT'));
      expect(check(15.555)).toEqual(failure('FORMAT'));
      expect(check('-1')).toEqual(failure('MINIMUM'));
      expect(check('20,01')).toEqual(failure('MAXIMUM'));
    });
  });

  describe('rules.optional et rules.nullable', () => {
    it('optional : champ absent → undefined (ou la valeur par défaut), sinon la règle', () => {
      const check = rules.optional(rules.boolean('Oui ou non.'));
      expect(check(undefined)).toEqual({ ok: true, value: undefined });
      expect(check(true)).toEqual({ ok: true, value: true });
      expect(check('oui')).toMatchObject({ ok: false, rule: 'TYPE' });
      expect(check(null)).toMatchObject({ ok: false, rule: 'REQUIRED' });

      const withDefault = rules.optional(rules.integer({ min: 1, max: 9 }, 'Un chiffre.'), 1);
      expect(withDefault(undefined)).toEqual({ ok: true, value: 1 });
      expect(withDefault(4)).toEqual({ ok: true, value: 4 });
    });

    it('nullable : null → null, sinon la règle', () => {
      const check = rules.nullable(rules.string({ max: 3 }, 'Trois au plus.'));
      expect(check(null)).toEqual({ ok: true, value: null });
      expect(check(' ab ')).toEqual({ ok: true, value: 'ab' });
      expect(check(undefined)).toMatchObject({ ok: false, rule: 'REQUIRED' });
    });

    it('dans un corps : un champ facultatif absent reste absent de la sortie', () => {
      type Input = { title?: string | null; submit?: boolean };
      const RULES = {
        title: rules.optional(rules.nullable(rules.string({ max: 5 }, 'Titre court.'))),
        submit: rules.optional(rules.boolean('Oui ou non.')),
      } satisfies BodyRules<Input>;

      expect(validateBody(RULES, { title: null })).toEqual({ title: null });
      expect(validateBody(RULES, {})).toEqual({});
      expect(Object.keys(validateBody(RULES, { submit: false }))).toEqual(['submit']);
      expect(new BodyPipe(RULES).transform({ title: ' ab ' })).toEqual({ title: 'ab' });
    });
  });

  describe('QueryPipe (paramètres de requête)', () => {
    type Query = { page: number; pageSize: number; tab: 'a' | 'b'; q?: string };
    const QUERY_RULES = {
      page: rules.optional(rules.integer({ min: 1, max: 1000 }, 'La page commence à 1.'), 1),
      pageSize: rules.optional(
        rules.integer({ min: 1, max: 100 }, 'Entre 1 et 100 éléments par page.'),
        25,
      ),
      tab: rules.optional(rules.oneOf(['a', 'b'] as const, 'Onglet a ou b.'), 'a'),
      q: rules.optional(rules.string({ max: 10 }, 'Dix caractères au plus.')),
    } satisfies BodyRules<Query>;

    it('convertit les entiers reçus en texte ; valeurs par défaut', () => {
      expect(validateQuery(QUERY_RULES, { page: '3', pageSize: '10', q: ' 2026 ' })).toEqual({
        page: 3,
        pageSize: 10,
        tab: 'a',
        q: '2026',
      });
      expect(new QueryPipe(QUERY_RULES).transform({})).toEqual({ page: 1, pageSize: 25, tab: 'a' });
    });

    it('les erreurs portent sur query.<nom> ; un texte n’est jamais converti en nombre', () => {
      expect(
        fieldsOf(() =>
          validateQuery(QUERY_RULES, { page: '0', pageSize: 'abc', tab: 'c', q: 'x'.repeat(11) }),
        ),
      ).toEqual([
        { path: 'query.page', rule: 'MINIMUM', message: 'La page commence à 1.' },
        { path: 'query.pageSize', rule: 'TYPE', message: 'Entre 1 et 100 éléments par page.' },
        { path: 'query.tab', rule: 'NOT_ALLOWED', message: 'Onglet a ou b.' },
        { path: 'query.q', rule: 'MAX_LENGTH', message: 'Dix caractères au plus.' },
      ]);
      expect(fieldsOf(() => validateQuery(QUERY_RULES, { page: '1.5' }))).toEqual([
        { path: 'query.page', rule: 'TYPE', message: 'La page commence à 1.' },
      ]);
      expect(fieldsOf(() => validateQuery(QUERY_RULES, { page: ['1', '2'] }))).toEqual([
        { path: 'query.page', rule: 'TYPE', message: 'La page commence à 1.' },
      ]);
    });

    it('ignore les paramètres que le contrat ne décrit pas', () => {
      expect(validateQuery(QUERY_RULES, { cacheBuster: '123' })).toEqual({
        page: 1,
        pageSize: 25,
        tab: 'a',
      });
    });
  });

  describe('RefParamPipe (cote dans un chemin)', () => {
    const pipe = new RefParamPipe('ref', 30, 'Cote du sujet invalide.', "Ce sujet n'existe pas.");

    it('renvoie la cote telle quelle', () => {
      expect(pipe.transform('PFE-2027-001')).toBe('PFE-2027-001');
    });

    it('trop longue → 422 sur path.<nom>', () => {
      expect(fieldsOf(() => pipe.transform('x'.repeat(31)))).toEqual([
        { path: 'path.ref', rule: 'MAX_LENGTH', message: 'Cote du sujet invalide.' },
      ]);
    });

    it('forme impossible pour une cote (caractère de contrôle, espace, accent…) → 404, comme une cote inconnue (LOG-2)', () => {
      for (const value of ['PFE-2027-001\u0000', 'PFE\u00012027', 'PFE 2027', 'é', '', '../x']) {
        let thrown: unknown;
        try {
          pipe.transform(value);
        } catch (error) {
          thrown = error;
        }
        expect(thrown, JSON.stringify(value)).toBeInstanceOf(ApiException);
        expect((thrown as ApiException).getStatus()).toBe(404);
        expect((thrown as ApiException).body).toEqual({
          code: 'RESOURCE_NOT_FOUND',
          message: "Ce sujet n'existe pas.",
        });
      }
      for (const value of ['S-0001', 'FIX-0001', 'PFE-2027-001', 'a_b.c']) {
        expect(pipe.transform(value)).toBe(value);
      }
    });
  });

  describe('PatternParamPipe (identifiant au format imposé dans un chemin)', () => {
    const pipe = new PatternParamPipe('teacherId', /^ens-\d{4}$/, 'Identifiant ens-NNNN attendu.');

    it("renvoie l'identifiant tel quel", () => {
      expect(pipe.transform('ens-0002')).toBe('ens-0002');
    });

    it('autre forme → 422 FORMAT sur path.<nom>', () => {
      for (const value of ['ens-12', 'etu-0083', ' ens-0002', 'ens-00021']) {
        expect(fieldsOf(() => pipe.transform(value))).toEqual([
          { path: 'path.teacherId', rule: 'FORMAT', message: 'Identifiant ens-NNNN attendu.' },
        ]);
      }
    });
  });
});
