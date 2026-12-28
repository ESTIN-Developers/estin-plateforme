// Langue de l'interface. Le français est le texte source et la langue par défaut ; l'anglais vient de js/en.js.
// t('Texte français', { cle: valeur }) rend le texte dans la langue choisie et remplace les {cle}.
// Les valeurs remplacées sont insérées telles quelles : une donnée passe par esc() avant d'y entrer.
window.I18N = (() => {
  const STOCKAGE = 'pfe-langue';
  const TZ = 'Africa/Algiers';
  const LOCALE = { fr: 'fr-FR', en: 'en-GB' };

  const lire = () => {
    try {
      return localStorage.getItem(STOCKAGE) === 'en' ? 'en' : 'fr';
    } catch {
      return 'fr';
    }
  };
  let langue = lire();
  const manquants = new Set();

  // Un même texte français peut demander deux traductions : la clé porte alors un contexte,
  // « Complet [dossier] », qui ne s'affiche pas en français.
  const CONTEXTE = / \[\p{Ll}+\]$/u;
  const remplir = (s, v) =>
    v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m)) : s;

  const t = (fr, v) => {
    if (langue === 'fr') return remplir(fr.replace(CONTEXTE, ''), v);
    const en = window.EN[fr];
    if (en === undefined) {
      if (!manquants.has(fr)) console.warn('Traduction manquante :', fr);
      manquants.add(fr);
      return remplir(fr.replace(CONTEXTE, ''), v);
    }
    return remplir(en, v);
  };

  // Accord en nombre selon la langue : tp(3, '{n} pièce', '{n} pièces')
  const tp = (n, un, plusieurs, v = {}) =>
    t(new Intl.PluralRules(LOCALE[langue]).select(n) === 'one' ? un : plusieurs, {
      n: nombre(n),
      ...v,
    });

  // ---------- Dates et nombres, dans le fuseau de l'établissement ----------
  // Un jour « AAAA-MM-JJ » est pris à midi à Alger ; un instant porte son décalage (+01:00).
  const versDate = (v) =>
    v instanceof Date ? v : new Date(/^\d{4}-\d\d-\d\d$/.test(v) ? `${v}T12:00:00+01:00` : v);
  const fmt = (o) => new Intl.DateTimeFormat(LOCALE[langue], { timeZone: TZ, ...o });
  // En français, le premier du mois s'écrit « 1er »
  const premier = (s) => (langue === 'fr' ? s.replace(/(^|\s)1 /, '$11er ') : s);

  const jour = (v) =>
    premier(fmt({ day: 'numeric', month: 'long', year: 'numeric' }).format(versDate(v)));
  const jourCourt = (v) => premier(fmt({ day: 'numeric', month: 'long' }).format(versDate(v)));
  const jourSemaine = (v, annee = false) =>
    premier(
      fmt({
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        ...(annee ? { year: 'numeric' } : {}),
      }).format(versDate(v)),
    );
  const mois = (v) => fmt({ month: 'long', year: 'numeric' }).format(versDate(v));
  const heure = (v) =>
    fmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(versDate(v));
  const dateHeure = (v) => `${jour(v)}, ${heure(v)}`;
  const nombre = (n, o) => new Intl.NumberFormat(LOCALE[langue], o).format(n);
  const pourcent = (n) =>
    new Intl.NumberFormat(LOCALE[langue], { style: 'percent', maximumFractionDigits: 0 }).format(
      n / 100,
    );
  const mo = (n) => `${nombre(n, { maximumFractionDigits: 1 })} ${t('Mo')}`;
  const ko = (n) => `${nombre(n)} ${t('Ko')}`;
  const maj = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  const appliquer = () => {
    document.documentElement.lang = langue;
  };
  const choisir = (l) => {
    langue = l === 'en' ? 'en' : 'fr';
    try {
      localStorage.setItem(STOCKAGE, langue);
    } catch {
      /* navigation privée : la langue vaut pour la page */
    }
    appliquer();
  };
  appliquer();

  return {
    t,
    tp,
    jour,
    jourCourt,
    jourSemaine,
    mois,
    heure,
    dateHeure,
    nombre,
    pourcent,
    mo,
    ko,
    maj,
    choisir,
    manquants,
    get langue() {
      return langue;
    },
  };
})();
