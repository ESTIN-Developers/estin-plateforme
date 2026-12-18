// Moteur du prototype : routes, coquille par rôle, barre d'états, petits composants Sceau.
(() => {
  const PAGES = [];
  const page = (p) => PAGES.push(p);

  // ---------- Échappement : toute donnée passe par esc() avant d'entrer dans le HTML ----------
  const esc = (v) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );

  // ---------- Petits composants ----------
  const ref = (s) => `<span class="ref">${esc(s)}</span>`;
  const tag = (k, t) => `<span class="tag tag-${k}">${esc(t)}</span>`;
  const st = (t) => `<span class="state">${esc(t)}</span>`;
  const off = (t) => `<span class="state-off">${esc(t)}</span>`;
  const ico = (id) => `<svg class="ico" aria-hidden="true"><use href="#i-${id}"/></svg>`;
  const T = (id) => DB.T[id];
  const E = (id) => DB.E[id];
  const { t, tp } = I18N;

  const statutSujet = (s) =>
    ({
      brouillon: tag('grey', t('Brouillon')),
      soumis: tag('ink', t('Soumis')),
      verif: tag('ink', t('En vérification')),
      modifier: tag('warn', t('À modifier')),
      valide: st(t('Validé')),
      refuse: tag('error', t('Refusé')),
      cloture: off(t('Clôturé')),
    })[s];

  // go : "etat" (même écran) ou "#/chemin?s=etat"
  const btn = (label, o = {}) => {
    const cls = `btn btn-${o.kind || 'primary'}${o.sm ? ' btn-sm' : ''}`;
    const attrs = [
      o.go ? `data-go="${esc(o.go)}"` : '',
      o.pending ? `data-pending="${esc(o.pending)}"` : '',
      o.desc ? `aria-describedby="${o.desc}"` : '',
      o.then ? `data-then="${esc(o.then)}"` : '',
    ].join(' ');
    if (o.href && !o.disabled) return `<a class="${cls}" href="${esc(o.href)}">${esc(label)}</a>`;
    return `<button type="${o.submit ? 'submit' : 'button'}" class="${cls}" ${o.disabled ? 'disabled' : ''} ${attrs}>${esc(label)}</button>`;
  };
  const linkBtn = (label, o = {}) =>
    `<button type="button" class="link-btn${o.danger ? ' danger' : ''}${o.sm ? ' sm' : ''}" ${o.go ? `data-go="${esc(o.go)}"` : ''} ${o.close ? 'data-close' : ''}>${esc(label)}</button>`;

  const head = ({ crumbs = [], title, lead, actions = '' }) => `
    ${crumbs.length ? `<p class="crumbs">${crumbs.map(([l, h]) => (h ? `<a href="${esc(h)}">${esc(l)}</a>` : `<span>${l}</span>`)).join(' › ')}</p>` : ''}
    <div class="page-head"><div><h1 class="page-title" tabindex="-1">${esc(title)}</h1>${lead ? `<p class="lead">${lead}</p>` : ''}</div>${actions ? `<div class="row">${actions}</div>` : ''}</div>`;

  const banner = (kind, label, title, body = '') => `
    <div class="banner ${kind}" role="${kind === 'ok' ? 'status' : 'region'}" aria-label="${esc(label)}">
      <div class="banner-h">${esc(label)}</div><div class="banner-b"><h2>${title}</h2>${body}</div></div>`;

  const errSummary = (items) => `
    <div class="error-summary" role="alert" tabindex="-1" data-autofocus>
      <h2>${t('Il y a un problème')}</h2><ul>${items.map(([id, t]) => `<li><a href="#${id}" data-field="${id}">${esc(t)}</a></li>`).join('')}</ul></div>`;

  // Champ : html est le contrôle ; err ajoute le filet rouge et le message lié (true : filet seul, le message est ailleurs)
  const field = ({ id, label, hint, err, html, cls = '' }) => {
    const msg = typeof err === 'string' && err;
    const desc = [hint ? `${id}-h` : '', msg ? `${id}-e` : ''].filter(Boolean).join(' ');
    const ctrl = html.replace(
      '%A',
      `id="${id}" ${desc ? `aria-describedby="${desc}"` : ''} ${err ? 'aria-invalid="true"' : ''}`,
    );
    return `<div class="field ${err ? 'has-error' : ''} ${cls}"><label for="${id}">${esc(label)}</label>
      ${hint ? `<span class="hint" id="${id}-h">${hint}</span>` : ''}
      ${msg ? `<span class="err-msg" id="${id}-e">${t('Erreur : {message}', { message: esc(msg) })}</span>` : ''}${ctrl}</div>`;
  };

  // ---------- États de page ----------
  const skel = (kind = 'list', n = 4) => {
    const w = ['62%', '78%', '54%', '70%', '66%', '48%'];
    if (kind === 'list')
      return `<div class="sk-box" style="padding:0">${Array.from({ length: n }, (_, i) => `<div class="sk-row"><span class="sk" style="width:96px"></span><div><span class="sk" style="width:${w[i % 6]};height:18px"></span><span class="sk sk-line" style="width:40%"></span></div><span class="sk" style="width:100%;height:32px"></span></div>`).join('')}</div>`;
    if (kind === 'table')
      return `<div class="sk-box">${Array.from({ length: n + 1 }, (_, i) => `<div style="display:grid;grid-template-columns:2fr 1fr 2fr 1fr 1fr;gap:16px;padding:12px 0;border-bottom:1px solid var(--rule)"><span class="sk" style="width:${i ? w[i % 6] : '50%'}"></span><span class="sk" style="width:60%"></span><span class="sk" style="width:${w[(i + 2) % 6]}"></span><span class="sk" style="width:70%"></span><span class="sk" style="width:50%"></span></div>`).join('')}</div>`;
    if (kind === 'form')
      return `<div class="sk-box">${Array.from({ length: n }, (_, i) => `<div style="margin-bottom:24px"><span class="sk" style="width:180px"></span><span class="sk sk-line" style="width:100%;height:40px;max-width:36em"></span></div>`).join('')}</div>`;
    if (kind === 'dash')
      return `<div class="figures">${Array.from({ length: 4 }, () => `<div class="figure"><span class="sk" style="width:60%"></span><span class="sk sk-line" style="width:40%;height:32px"></span><span class="sk sk-line" style="width:50%"></span></div>`).join('')}</div><div class="cols-2-1" style="margin-top:24px"><div class="sk-box"><span class="sk sk-h"></span><span class="sk" style="height:28px"></span></div><div class="sk-box"><span class="sk sk-h"></span><span class="sk sk-line"></span><span class="sk sk-line"></span></div></div>`;
    if (kind === 'folder')
      return `<div class="folder"><div class="folder-tab" style="opacity:.6"><span class="sk" style="width:96px;background:#d4bf8f"></span></div><div class="folder-body" style="opacity:.6"><div class="folder-head"><span class="sk" style="width:140px;background:#d4bf8f"></span></div><div class="sheet" style="padding:8px 20px">${[1, 2, 3].map(() => `<div style="padding:14px 0;border-bottom:1px solid var(--rule)"><span class="sk" style="width:50%"></span><span class="sk sk-line" style="width:30%"></span></div>`).join('')}</div></div></div>`;
    return '';
  };
  // Le E de la marque (logos/e-estin.svg) : ses trois traits s'allument l'un après l'autre
  const loadE = `<svg class="load-e" viewBox="0 0 191.7 257" aria-hidden="true"><path class="e1" d="M48.2 54.2A122.1 122.1 0 0 1 124.9 27H164.7"/><path class="e2" d="M27 128.5H125.9"/><path class="e3" d="M48.2 202.8A122.1 122.1 0 0 0 124.9 230H164.7"/></svg>`;
  // what : la phrase entière, déjà traduite (« Chargement de votre dossier »)
  const loading = (what, kind, n) =>
    `<div class="loading-note" role="status" aria-live="polite">${loadE}${esc(what)}</div><div aria-busy="true" aria-hidden="true">${skel(kind, n)}</div>`;

  const failure = ({ title = t('Le service ne répond pas'), text, keep, code = 'ERR-503' }) => `
    <div class="state-block failure" role="alert">
      <h2>${esc(title)}</h2>
      <p>${text}</p>
      ${keep ? `<p>${keep}</p>` : ''}
      <div class="row">${btn(t('Réessayer'), { go: 'default', pending: t('Nouvelle tentative') })}<a href="#/aide">${t("Voir l'état du service")}</a></div>
      <p class="incident">${t('Incident {code} · {date} à {heure}. Si le problème continue, écrivez à la scolarité (bureau 104, pfe@estin.dz) en citant ce numéro.', { code: `<span class="ref">${esc(code)}</span>`, date: I18N.jour('2026-06-11'), heure: '14:32' })}</p>
    </div>`;

  const empty = ({ title, text, actions = '' }) => `
    <div class="state-block empty"><h2>${esc(title)}</h2><p>${text}</p>${actions ? `<div class="row">${actions}</div>` : ''}</div>`;

  const dialog = ({ title, body, actions }) => `
    <div class="overlay"><div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-t">
      <h2 id="dlg-t">${title}</h2>${body}<div class="row">${actions}</div></div></div>`;

  const steps = (cur, notes = {}) => {
    const L = [
      t('Sujet validé'),
      t('Candidature'),
      t('Affectation'),
      t('Dossier'),
      t('Soutenance'),
      t('Rapport'),
    ];
    return `<ol class="steps" aria-label="${t('Avancement du PFE')}">${L.map((l, i) => {
      const n = i + 1;
      const c = n < cur ? 'class="done"' : n === cur ? 'aria-current="step"' : '';
      return `<li ${c}><span class="n">${n}</span><b>${l}</b><span class="small muted">${notes[n] || ''}</span></li>`;
    }).join('')}</ol>`;
  };

  // Moment 1 : la chemise. pieces = [[nom, qui, état html, lien?]]
  const folder = ({ cote, nom, meta, pieces, archived, stamp }) => `
    <div class="folder ${archived ? 'archived' : ''}">
      <div class="folder-tab"><span class="ref">${esc(cote)}</span></div>
      <div class="folder-body">
        <div class="folder-head"><b>${esc(nom)}</b><span class="small">${stamp ? `<span class="stamp">${esc(stamp)}</span>` : esc(meta)}</span></div>
        <div class="sheet"><ul class="task-list">${pieces
          .map(
            ([n, who, state, href]) => `
          <li><div>${href ? `<a href="${href}">${esc(n)}</a>` : `<span>${esc(n)}</span>`}<span class="who">${esc(who)}</span></div>${state}</li>`,
          )
          .join('')}</ul></div>
      </div></div>`;

  // Moment 2 : l'affiche du planning
  const board = ({
    day = I18N.jourSemaine('2026-06-18', true),
    events = DB.SOUT,
    extra = '',
    link = true,
  } = {}) => {
    const H = DB.HEURES;
    const cls = (s) => s.cls || (s.statut === 'rapport' || s.statut === 'realisee' ? 'done' : '');
    return `<div class="board"><div class="notice">
      <div class="notice-head"><div><h3>${t('Soutenances · {jour}', { jour: esc(day) })}</h3><p>${t('Département informatique · 3CS')}</p></div><p class="ref">${t('Affiché le {date}', { date: I18N.jourCourt('2026-06-10') })}</p></div>
      <div class="tt" role="table" aria-label="${t('Planning du {jour}', { jour: esc(day) })}">
        <div></div>${DB.SALLES.map((s) => `<div class="rh" role="columnheader">${esc(s)}</div>`).join('')}
        ${H.map((h, i) => `<div class="time" style="grid-row:${i + 2}">${h}</div>`).join('')}
        ${DB.SALLES.map((_, c) => `<div class="cell" style="grid-column:${c + 2};grid-row:2/${H.length + 2}"></div>`).join('')}
        ${events
          .map((s) => {
            const tagN = link ? 'a' : 'div';
            return `<${tagN} ${link ? `href="#/admin/soutenances/${s.id}"` : ''} class="ev ${cls(s)}" style="grid-column:${s.col + 2};grid-row:${s.from + 2}/${s.from + 2 + s.len}"><b>${esc(E(s.e).nom)}</b><span class="j">${s.juryHtml || s.jury.join(' · ')}</span></${tagN}>`;
          })
          .join('')}
        ${extra}
      </div>
      <div class="notice-foot"><span>${t('Jury : président · examinateur · encadrant')}</span><span>${t('Scolarité, bureau 104')}</span></div>
    </div></div>`;
  };

  // ---------- Coquille ----------
  const NAV = {
    etudiant: [
      ['/etudiant', 'Accueil', ''],
      ['/etudiant/sujets', 'Sujets', '9'],
      ['/etudiant/candidatures', 'Mes candidatures', '2'],
      ['/etudiant/pfe', 'Mon PFE', ''],
    ],
    enseignant: [
      ['/enseignant', 'Accueil', ''],
      ['/enseignant/sujets', 'Mes sujets', '3'],
      ['/enseignant/candidatures', 'Candidatures', '2'],
      ['/enseignant/encadres', 'Étudiants encadrés', '3'],
      ['/enseignant/jurys', 'Mes jurys', '4'],
    ],
    admin: [
      ['/admin', 'Tableau de bord', ''],
      ['/admin/sujets', 'Sujets à vérifier', '7'],
      ['/admin/affectations', 'Affectations', '9'],
      ['/admin/dossiers', 'Dossiers', '3'],
      ['/admin/soutenances', 'Soutenances', '6'],
      ['/admin/journal', 'Journal', ''],
      ['/admin/parametres', 'Paramètres', ''],
    ],
  };
  const ROLE_LABEL = {
    etudiant: 'Espace étudiant',
    enseignant: 'Espace enseignant',
    admin: 'Administration',
  };

  // Menu du compte : le nom ouvre la langue et la déconnexion. Disclosure native (details/summary) :
  // Entrée ou Espace l'ouvre, Échap ou un clic ailleurs la ferme. Chaque langue est écrite dans sa langue.
  const LANGUES = [
    ['fr', 'Français'],
    ['en', 'English'],
  ];
  const initiales = (nom) =>
    nom
      .replace(/^(Pr|Dr|M\.|Mme)\s+/, '')
      .split(/\s+/)
      .map((x) => x[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
  const choixLangue = () => `<p class="compte-titre" id="compte-langue">${t('Langue')}</p>
    <ul aria-labelledby="compte-langue">${LANGUES.map(([l, nom]) => `<li><button type="button" class="menu-item" data-langue="${l}" lang="${l}" aria-pressed="${I18N.langue === l}">${ico('check')}${nom}</button></li>`).join('')}</ul>`;
  const chevron = '<svg class="ico chevron" aria-hidden="true"><use href="#i-chevron"/></svg>';
  const menuCompte = (r) => `<details class="compte">
      <summary><span class="compte-nom">${esc(r.user)}</span><span class="compte-init" aria-hidden="true">${esc(initiales(r.user))}</span>${chevron}</summary>
      <div class="compte-menu">
        <p class="compte-qui"><b>${esc(r.user)}</b><span>${esc(t(r.label))}</span></p>
        ${choixLangue()}
        <a class="menu-item" href="#/connexion">${t('Se déconnecter')}</a>
      </div></details>`;
  // Avant la connexion : la langue seule
  const menuLangue = () => `<details class="compte">
      <summary><span class="vh">${t('Langue :')} </span><span lang="${I18N.langue}">${LANGUES.find(([l]) => l === I18N.langue)[1]}</span>${chevron}</summary>
      <div class="compte-menu">${choixLangue()}</div></details>`;
  const brand = (home) =>
    `<a class="brand" href="#${home}"><img src="../logos/pfe-logo-court-inverse.svg" alt="PFE"><span>${t('ESTIN · Gestion des PFE')}</span></a>`;

  const shell = (p, inner) => {
    if (!p.role)
      return `<header class="app-header">${brand('/')}<span class="who"><span class="year">${t('Année 2025-2026')}</span>${menuLangue()}</span></header><main id="main" class="${p.bare ? '' : 'app-main'}">${inner}</main>`;
    const r = DB.ROLES[p.role];
    const nav = NAV[p.role]
      .map(
        ([h, l, c]) =>
          `<a href="#${h}" ${p.nav === h ? 'aria-current="page"' : ''}>${t(l)}${c ? `<span class="count">${c}</span>` : ''}</a>`,
      )
      .join('');
    return `<a class="skip" href="#main">${t('Aller au contenu')}</a>
      <header class="app-header">${brand(r.home)}
        <span class="who">${menuCompte(r)}</span></header>
      <div class="app-body"><nav class="app-nav" aria-label="${t(ROLE_LABEL[p.role])}"><p class="role">${t(ROLE_LABEL[p.role])}</p>${nav}</nav>
      <main class="app-main" id="main">${inner}</main></div>`;
  };

  // ---------- Routeur ----------
  const parse = () => {
    const raw = location.hash.slice(1) || '/';
    const [path, qs] = raw.split('?');
    const q = Object.fromEntries(new URLSearchParams(qs || ''));
    for (const p of PAGES) {
      const keys = [];
      const rx = new RegExp(
        '^' + p.path.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$',
      );
      const m = path.match(rx);
      if (m)
        return {
          p,
          path,
          q,
          params: Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])),
        };
    }
    return { p: PAGES.find((x) => x.path === '/introuvable'), path, q, params: {} };
  };
  const hrefFor = (path, q) =>
    '#' + path + (Object.keys(q).length ? '?' + new URLSearchParams(q) : '');

  let lastPath = null;
  const render = () => {
    const { p, path, q, params } = parse();
    const states = p.states || [['ok', 'Chargé']];
    const state = states.some(([k]) => k === q.s) ? q.s : states[0][0];
    const ctx = { state, q, params, path, go: (s) => hrefFor(path, { ...q, s }) };
    let inner = p.head ? p.head(ctx) : '';
    if (state === 'chargement' && p.loading) inner += p.loading(ctx);
    else if (state === 'echec' && p.fail)
      inner += failure(typeof p.fail === 'function' ? p.fail(ctx) : p.fail);
    else inner += p.body(ctx);
    document.getElementById('app').innerHTML = shell(p, inner);
    // Titres et noms d'états sont en français dans page() : traduits à l'affichage, pour suivre la bascule
    document.title = `${t(p.title)}${state !== states[0][0] ? ' · ' + t(states.find(([k]) => k === state)[1]) : ''} · ${t('Gestion des PFE')}`;
    proto(p, path, q, state, states);
    // Focus : résumé d'erreurs, puis fenêtre, puis titre au changement d'écran
    const target =
      (langueChangee && document.querySelector('.compte > summary')) ||
      document.querySelector('[data-autofocus]') ||
      document.querySelector('.dialog textarea, .dialog button') ||
      (lastPath !== path ? document.querySelector('h1') : null);
    if (lastPath !== path) window.scrollTo(0, 0);
    if (target)
      target.focus({ preventScroll: lastPath === path && !target.matches('[data-autofocus]') });
    lastPath = path;
    langueChangee = false;
    // Après une action (dépôt), l'état intermédiaire avance seul vers le résultat
    if (nextState) {
      const t = nextState;
      nextState = null;
      setTimeout(() => goTo(t), 1600);
    }
  };
  let nextState = null;
  let langueChangee = false;

  // ---------- Barre du prototype ----------
  const proto = (p, path, q, state, states) => {
    const role = p.role || 'commun';
    const list = PAGES.filter((x) => !x.hidden && (x.role || 'commun') === role);
    const roleSel = `<select aria-label="${t('Rôle')}" data-role>${[
      ['commun', 'Commun'],
      ['etudiant', 'Étudiante'],
      ['enseignant', 'Enseignant'],
      ['admin', 'Administration'],
    ]
      .map(([k, l]) => `<option value="${k}" ${k === role ? 'selected' : ''}>${t(l)}</option>`)
      .join('')}</select>`;
    const pageSel = `<select aria-label="${t('Écran')}" data-page>${p.hidden ? `<option selected disabled>${esc(t(p.title))}</option>` : ''}${list.map((x) => `<option value="${esc(x.example || x.path)}" ${x === p ? 'selected' : ''}>${esc(t(x.title))}</option>`).join('')}</select>`;
    const st = states
      .map(
        ([k, l]) =>
          `<a href="${hrefFor(path, { ...q, s: k })}" ${k === state ? 'aria-current="true"' : ''}>${esc(t(l))}</a>`,
      )
      .join('');
    const bar = document.getElementById('proto');
    bar.setAttribute('aria-label', t('Commandes du prototype'));
    bar.innerHTML = `<span class="lbl">${t('Prototype')}</span><a href="#/">${t('Plan')}</a><span class="sep"></span>${roleSel}${pageSel}<span class="sep"></span><span class="lbl">${t('État')}</span><nav class="states" aria-label="${t("États de l'écran")}">${st}</nav>`;
  };

  // ---------- Interactions ----------
  document.addEventListener('change', (e) => {
    if (e.target.matches('[data-role]')) {
      const r = e.target.value;
      location.hash = r === 'commun' ? '#/connexion' : '#' + DB.ROLES[r].home;
    }
    if (e.target.matches('[data-page]')) location.hash = '#' + e.target.value;
  });

  const goTo = (v) => {
    const { path, q } = parse();
    if (v.startsWith('#')) location.hash = v;
    else {
      const n = { ...q };
      if (v === 'default') delete n.s;
      else n.s = v;
      location.hash = hrefFor(path, n);
    }
  };

  document.addEventListener('click', (e) => {
    // Un clic hors du menu du compte le ferme
    document.querySelectorAll('details.compte[open]').forEach((d) => {
      if (!d.contains(e.target)) d.open = false;
    });
    const l = e.target.closest('[data-langue]');
    if (l) {
      I18N.choisir(l.dataset.langue);
      langueChangee = true;
      render();
      return;
    }
    const f = e.target.closest('[data-field]');
    if (f) {
      e.preventDefault();
      const el = document.getElementById(f.dataset.field);
      if (el) {
        el.scrollIntoView({ block: 'center' });
        el.focus();
      }
      return;
    }
    const b = e.target.closest('[data-go]');
    if (!b) return;
    e.preventDefault();
    nextState = b.dataset.then || null;
    if (b.dataset.pending) {
      b.disabled = true;
      b.innerHTML = `<span class="spin" aria-hidden="true"></span>${esc(b.dataset.pending)}`;
      b.setAttribute('aria-busy', 'true');
      setTimeout(() => goTo(b.dataset.go), 700);
    } else goTo(b.dataset.go);
  });

  document.addEventListener('keydown', (e) => {
    const menu = document.querySelector('details.compte[open]');
    if (e.key === 'Escape' && menu) {
      menu.open = false;
      menu.querySelector('summary').focus();
      return;
    }
    if (e.key === 'Escape' && document.querySelector('.overlay'))
      document.querySelector('.overlay [data-close]')?.click();
  });
  document.addEventListener('submit', (e) => e.preventDefault());

  window.addEventListener('hashchange', render);
  window.addEventListener('DOMContentLoaded', render);

  window.UI = {
    page,
    esc,
    ref,
    tag,
    st,
    off,
    ico,
    T,
    E,
    statutSujet,
    btn,
    linkBtn,
    head,
    banner,
    errSummary,
    field,
    skel,
    loading,
    failure,
    empty,
    dialog,
    steps,
    folder,
    board,
    PAGES,
    hrefFor,
  };
})();
