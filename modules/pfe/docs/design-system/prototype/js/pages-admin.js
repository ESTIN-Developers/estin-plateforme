// Administration — Mme Farida Mansouri, service de la scolarité.
(() => {
  const {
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
    loading,
    empty,
    dialog,
    folder,
    board,
    hrefFor,
  } = UI;
  const { t, tp, jour, jourCourt, jourSemaine, heure, nombre, pourcent, mo, ko, maj } = I18N;
  const N = (n) => nombre(n);

  // ---------- Tableau de bord ----------
  page({
    path: '/admin',
    role: 'admin',
    nav: '/admin',
    title: 'Tableau de bord',
    states: [
      ['ok', 'Chargé'],
      ['chargement', 'Chargement'],
      ['vide', 'Campagne non ouverte'],
      ['echec', 'Échec'],
    ],
    head: () =>
      head({
        title: t('Campagne PFE 2025-2026'),
        lead: t('Département informatique · 3CS · chiffres au {date}, {heure}', {
          date: jour('2026-06-11'),
          heure: '14:30',
        }),
        actions: btn(t('Exporter les indicateurs'), { kind: 'secondary', sm: true, go: 'ok' }),
      }),
    loading: () => loading(t('Chargement des indicateurs'), 'dash'),
    fail: () => ({
      text: t(
        "Les indicateurs n'ont pas pu être calculés. Les listes détaillées restent accessibles depuis le menu.",
      ),
    }),
    body: ({ state }) => {
      if (state === 'vide')
        return empty({
          title: t("La campagne 2025-2026 n'est pas encore ouverte"),
          text: t(
            'Fixez les dates de proposition des sujets et de candidature, vérifiez les salles et la liste des jurés, puis ouvrez la campagne. Les enseignants seront prévenus par courriel.',
          ),
          actions: btn(t('Préparer la campagne'), { href: '#/admin/parametres' }),
        });
      const ligne = (l, v) => `<tr><td>${t(l)}</td><td class="num">${v}</td></tr>`;
      return `<div class="stack">
        <div class="figures">
          <div class="figure"><div class="k">${t('Étudiants en PFE')}</div><div class="v">${N(184)}</div><div class="c">${t("{n} l'an dernier", { n: N(162) })}</div></div>
          <div class="figure"><div class="k">${t('Sujets validés')}</div><div class="v">${N(71)}</div><div class="c">${t('sur {n} proposés', { n: N(96) })}</div></div>
          <div class="figure"><div class="k">${t('Dossiers complets')}</div><div class="v">${N(52)}</div><div class="c">${t('sur {n} affectés', { n: N(161) })}</div></div>
          <div class="figure"><div class="k">${t('Soutenances programmées')}</div><div class="v">${N(48)}</div><div class="c">${t('dont {n} réalisées', { n: N(12) })}</div></div>
        </div>
        <div class="cols-2-1">
          <div class="panel">
            <h2>${t('Où en sont les {n} étudiants', { n: N(184) })}</h2>
            <div class="bar" role="img" aria-label="${t('Sur {total} étudiants : {affectes} affectés, {attente} en attente, {sans} sans sujet', { total: N(184), affectes: N(161), attente: N(14), sans: N(9) })}"><span style="width:87.5%;background:var(--ink)"></span><span style="width:7.6%;background:#C9A45A"></span><span style="width:4.9%;background:var(--error)"></span></div>
            <ul class="legend">
              <li><i style="background:var(--ink)"></i>${t('Affectés')}<span>${N(161)}</span></li>
              <li><i style="background:#C9A45A"></i>${t('Candidature en attente')}<span>${N(14)}</span></li>
              <li><i style="background:var(--error)"></i><a href="#/admin/affectations?f=sans">${t('Sans sujet')}</a><span>${N(9)}</span></li>
            </ul>
          </div>
          <div class="panel"><h2>${t('À traiter')}</h2><ul class="pending-list">
            <li><a href="#/admin/sujets">${tp(7, '{n} sujet à vérifier', '{n} sujets à vérifier')}</a><span class="sub">${t('Le plus ancien du {date}', { date: jourCourt('2026-02-04') })}</span></li>
            <li><a href="#/admin/affectations?f=sans">${tp(9, '{n} étudiant sans sujet', '{n} étudiants sans sujet')}</a><span class="sub">${t('Candidatures fermées depuis le {date}', { date: jourCourt('2026-03-15') })}</span></li>
            <li><a href="#/admin/affectations">${tp(1, '{n} affectation incohérente', '{n} affectations incohérentes')}</a><span class="sub">${t('{nom} accepté sur deux sujets', { nom: 'Anis Boudiaf' })}</span></li>
            <li><a href="#/admin/dossiers?f=complets">${tp(3, '{n} dossier complet à programmer', '{n} dossiers complets à programmer')}</a></li>
            <li><a href="#/admin/soutenances/S-0414">${tp(2, '{n} rapport de soutenance attendu', '{n} rapports de soutenance attendus')}</a></li>
          </ul></div>
        </div>
        <div class="panel">
          <h2>${t('Tous les indicateurs')}</h2>
          <div class="cols">
            <table class="ind"><tbody>
              <tr><th colspan="2">${t('Personnes')}</th></tr>
              ${ligne('Étudiants concernés par le PFE', N(184))}
              ${ligne('Enseignants inscrits', N(46))}
              <tr><th colspan="2">${t('Sujets')}</th></tr>
              ${ligne('Proposés', N(96))}
              ${ligne('Validés et publiés', N(71))}
              ${ligne('En vérification ou soumis', N(7))}
              ${ligne("À modifier par l'enseignant", N(9))}
              ${ligne('Refusés', N(9))}
            </tbody></table>
            <table class="ind"><tbody>
              <tr><th colspan="2">${t('Candidatures et affectations')}</th></tr>
              ${ligne('Candidatures enregistrées', N(412))}
              ${ligne('Étudiants affectés · projets en cours', N(161))}
              ${ligne('Étudiants non affectés', N(23))}
              <tr><th colspan="2">${t('Dossiers et soutenances')}</th></tr>
              ${ligne('Dossiers complets · incomplets', `${N(52)} · ${N(109)}`)}
              ${ligne('Soutenances programmées · réalisées', `${N(48)} · ${N(12)}`)}
              ${ligne('Rapports de soutenance déposés', N(10))}
            </tbody></table>
          </div>
        </div></div>`;
    },
  });

  // ---------- Sujets à vérifier ----------
  const SUJ_TABS = [
    ['verif', 'À vérifier', (s) => ['soumis', 'verif'].includes(s.statut)],
    ['modifier', 'À modifier', (s) => s.statut === 'modifier'],
    ['valides', 'Validés', (s) => s.statut === 'valide' || s.statut === 'cloture'],
    ['refuses', 'Refusés', (s) => s.statut === 'refuse'],
  ];
  page({
    path: '/admin/sujets',
    role: 'admin',
    nav: '/admin/sujets',
    title: 'Sujets à vérifier',
    states: [
      ['ok', 'Chargé'],
      ['chargement', 'Chargement'],
      ['vide', 'Rien à vérifier'],
      ['echec', 'Échec'],
    ],
    head: () =>
      head({
        title: t('Sujets proposés'),
        lead: t(
          'Seuls les sujets validés sont publiés aux étudiants. Un refus ou une demande de modification doit être motivé.',
        ),
      }),
    loading: () => loading(t('Chargement des sujets'), 'table', 6),
    fail: () => ({
      text: t("Les sujets n'ont pas pu être chargés. Aucune décision n'est perdue."),
    }),
    body: ({ state, q }) => {
      const tb = SUJ_TABS.find((x) => x[0] === q.t) || SUJ_TABS[0];
      const tabs = `<ul class="tabs-list">${SUJ_TABS.map(([k, l, f]) => `<li><a href="${hrefFor('/admin/sujets', { t: k })}" ${k === tb[0] ? 'aria-current="true"' : ''}>${t(l)} (${state === 'vide' && k === 'verif' ? 0 : DB.S.filter(f).length})</a></li>`).join('')}</ul>`;
      const list = state === 'vide' ? [] : DB.S.filter(tb[2]);
      if (!list.length)
        return `${tabs}<div class="tab-panel">${empty({ title: t('Aucun sujet à vérifier'), text: t('Tous les sujets soumis ont reçu une décision. Vous serez prévenue quand un enseignant soumettra ou modifiera un sujet. Date limite des propositions : {date}.', { date: jourCourt('2026-02-04') }) })}</div>`;
      return `${tabs}<div class="tab-panel" style="padding:0"><table class="table"><thead><tr><th>${t('Sujet')}</th><th>${t('Enseignant')}</th><th>${t('Domaine')}</th><th>${tb[0] === 'verif' ? t('Soumis le') : t('Places')}</th><th>${t('Statut')}</th><th><span class="vh">${t('Action')}</span></th></tr></thead><tbody>
        ${list.map((s) => `<tr><td><a href="#/admin/sujets/${s.ref}">${esc(s.titre)}</a><span class="ref">${s.ref}</span></td><td>${esc(T(s.ens).court)}</td><td>${esc(s.domaine)}</td><td>${tb[0] === 'verif' ? jour(s.soumis) : t('{libres} sur {total}', { libres: s.pris ?? 0, total: s.cap })}</td><td>${statutSujet(s.statut)}${s.motif ? `<span class="small muted" style="display:block">${esc(s.motif)}</span>` : ''}</td><td>${tb[0] === 'verif' ? `<a href="#/admin/sujets/${s.ref}">${t('Examiner')}</a>` : ''}</td></tr>`).join('')}
        </tbody></table></div>`;
    },
  });

  // ---------- Examen d'un sujet ----------
  const S066 = {
    ...DB.sujet('PFE-2026-066'),
    desc: "Le club scientifique organise chaque année l'élection de son bureau. Le projet consiste à construire un prototype de vote où les bulletins restent chiffrés de bout en bout : le dépouillement se fait sur les données chiffrées, sans jamais révéler un vote individuel.",
    prob: 'Le chiffrement homomorphe permet de compter des votes sans les déchiffrer, mais il est lent. Peut-on dépouiller une élection de 2 000 votants en moins de dix minutes sur un serveur ordinaire ?',
    obj: [
      'Un protocole de vote documenté, avec ses hypothèses de sécurité',
      'Un prototype en C++ avec la bibliothèque Microsoft SEAL',
      'Des mesures de performance de 100 à 5 000 votants',
    ],
    comp: 'C++, bases de cryptographie. Le module de cryptographie de 2CS est indispensable.',
    cond: 'Aucune',
    pris: 0,
  };

  page({
    path: '/admin/sujets/:ref',
    example: '/admin/sujets/PFE-2026-066',
    role: 'admin',
    nav: '/admin/sujets',
    title: "Examen d'un sujet",
    states: [
      ['ok', 'Chargé'],
      ['chargement', 'Chargement'],
      ['modif', 'Demander des modifications'],
      ['erreur', 'Motif manquant'],
      ['confirmation', 'Confirmer le refus'],
      ['succes', 'Validé'],
      ['echec', 'Échec'],
    ],
    head: () =>
      head({
        crumbs: [[t('Sujets proposés'), '#/admin/sujets'], [ref(S066.ref)]],
        title: S066.titre,
        lead: `${t('Proposé par {nom} le {date}', { nom: esc(T(S066.ens).nom), date: jour(S066.soumis) })} · ${tag('ink', t('En vérification'))}`,
      }),
    loading: () => loading(t('Chargement du sujet'), 'form', 6),
    fail: () => ({
      title: t("La décision n'a pas été enregistrée"),
      text: t(
        "Le serveur ne répond pas. Le sujet garde son statut « En vérification » et l'enseignant n'a reçu aucun message.",
      ),
      code: 'DEC-503',
    }),
    body: ({ state }) => {
      const s = S066;
      if (state === 'succes')
        return `${banner('ok', t('Sujet validé'), t('Le sujet {ref} est publié', { ref: ref(s.ref) }), `<p>${t('Il est visible des étudiants dans le catalogue et ouvert aux candidatures. {nom} a été prévenu par courriel.', { nom: esc(T(s.ens).nom) })}</p>`)}<div class="row">${btn(t('Sujet suivant à vérifier'), { href: '#/admin/sujets/PFE-2026-068' })}<a href="#/admin/sujets">${t('Revenir à la liste')}</a></div>`;
      const fiche = `<dl class="summary">
        <div><dt>${t('Description')}</dt><dd>${esc(s.desc)}</dd></div>
        <div><dt>${t('Problématique')}</dt><dd>${esc(s.prob)}</dd></div>
        <div><dt>${t('Résultats attendus')}</dt><dd><ul>${s.obj.map((o) => `<li>${esc(o)}</li>`).join('')}</ul></dd></div>
        <div><dt>${t('Technologies')}</dt><dd>${esc(s.tech.join(', '))}</dd></div>
        <div><dt>${t('Compétences souhaitées')}</dt><dd>${esc(s.comp)}</dd></div>
        <div><dt>${t('Conditions particulières')}</dt><dd>${esc(s.cond)}</dd></div>
        <div><dt>${t("Nombre d'étudiants")}</dt><dd>${s.cap}</dd></div></dl>`;
      const err = state === 'erreur';
      const decision =
        state === 'modif' || err
          ? `<form novalidate>${err ? errSummary([['d-com', t("Écrivez ce que l'enseignant doit modifier")]]) : ''}
            ${field({ id: 'd-com', label: t("Ce que l'enseignant doit modifier"), hint: t('Il recevra ce texte tel quel et pourra soumettre de nouveau.'), err: err ? t("écrivez ce que l'enseignant doit modifier") : '', html: `<textarea class="textarea" %A>${err ? '' : 'Précisez le nombre de votants visé dans les objectifs et ajoutez un critère de sécurité mesurable.'}</textarea>` })}
            ${field({ id: 'd-date', label: t('À resoumettre avant le'), html: '<input class="input w-sm" type="date" value="2026-02-19" %A>' })}
            <div class="row" style="margin-top:24px">${btn(t('Envoyer la demande'), { go: err ? 'modif' : 'erreur', pending: t('Envoi') })}${linkBtn(t('Annuler'), { go: 'default' })}</div></form>`
          : `<p class="t2" style="margin-bottom:16px">${t("Vérifiez la pertinence, la conformité au règlement et l'absence de doublon avec un sujet déjà validé.")}</p>
           <ul class="checks" style="margin-bottom:16px">
             <li>${ico('check')}${t("Domaine couvert par l'enseignant")}</li>
             <li>${ico('check')}${t('{nom} propose {n} sujets sur {max} possibles', { nom: esc(T(s.ens).court), n: 2, max: 3 })}</li>
             <li>${ico('check')}${t('Aucun sujet validé proche')}</li></ul>
           <div class="stack" style="--g:12px">
             <div class="row">${btn(t('Valider et publier'), { go: 'succes', pending: t('Publication') })}${btn(t('Demander des modifications'), { kind: 'secondary', go: 'modif' })}</div>
             <p>${linkBtn(t('Refuser le sujet'), { danger: true, go: 'confirmation' })}</p></div>`;
      return `<div class="cols-2-1"><div>${fiche}
          <h2 class="item-title" style="margin:32px 0 12px">${t('Historique')}</h2>
          <ul class="notes"><li>${t('Soumis par {nom}', { nom: esc(T(s.ens).nom) })}<time>${I18N.dateHeure('2026-02-04T22:41+01:00')}</time></li><li>${t('Passé en vérification par {nom}', { nom: 'Mme Mansouri' })}<time>${I18N.dateHeure('2026-02-10T09:05+01:00')}</time></li></ul></div>
        <div class="panel"><h2>${t('Décision')}</h2>${decision}</div></div>
        ${
          state === 'confirmation'
            ? dialog({
                title: t('Refuser le sujet {ref}', { ref: ref(s.ref) }),
                body: `<p class="t2" style="margin-bottom:20px">${t('{nom} recevra le motif et ne pourra pas soumettre ce sujet de nouveau. Pour une simple correction, demandez plutôt des modifications.', { nom: esc(T(s.ens).nom) })}</p>
            ${field({ id: 'd-m', label: t('Motif du refus'), html: '<textarea class="textarea" %A>Le prototype dépend d\'un vote réel du club, qui n\'a pas donné son accord.</textarea>' })}`,
                actions: `${btn(t('Refuser le sujet'), { kind: 'danger', go: '#/admin/sujets?t=refuses', pending: t('Enregistrement') })}${linkBtn(t('Annuler'), { go: 'default', close: true })}`,
              })
            : ''
        }`;
    },
  });

  // ---------- État des affectations ----------
  const AFF_F = [
    ['tous', 'Tous', () => true],
    ['affecte', 'Affectés', (a) => a.statut === 'affecte'],
    ['attente', 'En attente', (a) => a.statut === 'attente'],
    ['sans', 'Sans sujet', (a) => a.statut === 'sans'],
    ['incoherent', 'Incohérences', (a) => a.statut === 'incoherent'],
  ];
  page({
    path: '/admin/affectations',
    role: 'admin',
    nav: '/admin/affectations',
    title: 'État des affectations',
    states: [
      ['ok', 'Chargé'],
      ['chargement', 'Chargement'],
      ['aucun', 'Aucun résultat'],
      ['export', 'Export en cours'],
      ['succes', 'Export prêt'],
      ['echec', 'Échec'],
    ],
    head: () =>
      head({
        title: t('État des affectations'),
        lead: t(
          "Les étudiants viennent de la base de l'école. Filtrez puis exportez l'état tel qu'il est affiché.",
        ),
      }),
    loading: () => loading(t("Chargement de l'état des affectations"), 'table', 8),
    fail: () => ({
      text: t(
        "L'état n'a pas pu être généré. Les affectations enregistrées par les enseignants ne sont pas touchées.",
      ),
    }),
    body: ({ state, q }) => {
      const f = AFF_F.find((x) => x[0] === q.f) || AFF_F[0];
      const list = state === 'aucun' ? [] : DB.AFF.filter(f[2]);
      const status = (a) =>
        ({
          affecte: st(t('Affecté')),
          attente: tag('warn', t('En attente')),
          sans: tag('error', t('Sans sujet')),
          incoherent: tag('error', t('Incohérence')),
        })[a.statut];
      const note = (a) =>
        a.enAttente
          ? tp(a.enAttente, '{n} candidature en attente', '{n} candidatures en attente')
          : t('Aucun sujet [ligne]');
      const aussi = (a) =>
        t('Aussi acceptée sur {ref} par {nom}', {
          ref: a.aussi.ref,
          nom: esc(T(a.aussi.ens).court),
        });
      const exporting = state === 'export';
      return `${state === 'succes' ? banner('ok', t('Export prêt'), 'etat_affectations_3CS_2026-06-11.xlsx', `<p>${tp(12, '{n} ligne', '{n} lignes')}, ${t('filtres : toutes les spécialités, tous les statuts.')} <a href="#/admin/affectations">${t('Télécharger le fichier')}</a> (${ko(24)})</p>`) : ''}
        <div class="cols-2-1" style="margin-bottom:32px">
          <div class="inline-error"><b>${tp(1, '{n} incohérence à régler', '{n} incohérences à régler')}</b>${t("{nom} est accepté sur {ref1} ({ens1}) et sur {ref2} ({ens2}). Gardez une affectation et annulez l'autre.", { nom: 'Anis Boudiaf', ref1: ref('PFE-2026-029'), ens1: 'M. Bensalem', ref2: ref('PFE-2026-023'), ens2: 'Dr Touati' })} <a href="${hrefFor('/admin/affectations', { f: 'incoherent' })}">${t('Voir la ligne')}</a></div>
          <div class="inset"><b>${tp(2, '{n} sujet sans candidature', '{n} sujets sans candidature')}</b>${t('{a} et {b}', { a: ref('PFE-2026-034'), b: ref('PFE-2026-038') })}</div>
        </div>
        <div class="table-tools">
          <form class="row" style="align-items:flex-end;gap:16px" role="search">
            <div class="field" style="width:260px"><label for="f-q" class="small">${t('Étudiant')}</label><div class="search"><input id="f-q" class="input" value="${state === 'aucun' ? '20213199' : ''}" placeholder="${t('Nom ou matricule')}"><button aria-label="${t('Rechercher')}">${ico('search')}</button></div></div>
            <div class="field"><label for="f-sp" class="small">${t('Spécialité')}</label><select id="f-sp" class="select input" style="width:150px"><option>${t('Toutes')}</option><option>SIL</option><option>SIQ</option></select></div>
            <div class="field"><label for="f-g" class="small">${t('Groupe')}</label><select id="f-g" class="select input" style="width:110px"><option>${t('Tous')}</option><option>G1</option><option>G2</option><option>G3</option></select></div>
            <div class="field"><label for="f-e" class="small">${t('Encadrant')}</label><select id="f-e" class="select input" style="width:180px"><option>${t('Tous')}</option>${Object.values(
              DB.T,
            )
              .map((x) => `<option>${esc(x.court)}</option>`)
              .join('')}</select></div>
          </form>
          <div class="row">${exporting ? `<button class="btn btn-secondary btn-sm" disabled aria-busy="true"><span class="spin" aria-hidden="true"></span>${t('Export en cours')}</button>` : `${btn(t('Exporter en PDF'), { kind: 'secondary', sm: true, go: 'export', then: 'succes' })}${btn(t('Exporter en Excel'), { kind: 'secondary', sm: true, go: 'export', then: 'succes' })}`}</div>
        </div>
        <nav class="filters" aria-label="${t('Filtrer par statut')}" style="margin-bottom:12px">${AFF_F.map(([k, l, fn]) => (k === f[0] ? `<a aria-current="true">${t(l)} (${DB.AFF.filter(fn).length})</a>` : `<a href="${hrefFor('/admin/affectations', { f: k })}">${t(l)} (${DB.AFF.filter(fn).length})</a>`)).join('')}</nav>
        ${
          list.length
            ? `<div class="table-wrap"><table class="table"><thead><tr><th>${t('Étudiant')}</th><th>${t('Formation')}</th><th>${t('Sujet')}</th><th>${t('Encadrant')}</th><th>${t('Affecté le')}</th><th>${t('Statut')}</th></tr></thead><tbody>
          ${list
            .map((a) => {
              const p = E(a.e);
              const s = a.ref && DB.sujet(a.ref);
              return `<tr class="${a.statut === 'incoherent' ? 'hl' : ''}"><td>${esc(p.nom)}<span class="ref">${p.mat}</span></td><td>3CS · ${p.spec} · ${p.groupe}</td>
            <td>${s ? `${esc(s.titre)}<span class="ref">${s.ref}</span>` : `<span class="muted">${note(a)}</span>`}${a.statut === 'incoherent' ? `<span class="small" style="display:block;color:var(--error);font-weight:500;margin-top:4px">${aussi(a)}</span>` : ''}</td>
            <td>${a.ens ? esc(T(a.ens).court) : '<span class="muted">—</span>'}</td><td>${a.date ? jour(a.date) : '<span class="muted">—</span>'}</td><td>${status(a)}</td></tr>`;
            })
            .join('')}
          </tbody></table><div class="table-foot"><span>${t('{n} étudiants affichés sur {total}', { n: list.length, total: N(184) })}</span><span>${t('Page {page} sur {pages}', { page: 1, pages: 16 })} · <a href="#/admin/affectations">${t('Suivante')}</a></span></div></div>`
            : empty({
                title: t('Aucun étudiant ne correspond'),
                text: t(
                  'Aucun matricule ne commence par {debut} en 3CS. Vérifiez le numéro sur la liste de la scolarité ou cherchez par nom.',
                  { debut: '20213199' },
                ),
                actions: linkBtn(t('Effacer les filtres'), { go: 'default' }),
              })
        }`;
    },
  });

  // ---------- Suivi des dossiers ----------
  const DOS_F = [
    ['tous', 'Tous', () => true],
    ['complets', 'Complets à programmer', (d) => d.auto && d.mem && d.plag && !d.sout],
    ['incomplets', 'Incomplets', (d) => !(d.auto && d.mem && d.plag)],
    ['programmes', 'Programmés', (d) => d.sout],
  ];
  page({
    path: '/admin/dossiers',
    role: 'admin',
    nav: '/admin/dossiers',
    title: 'Suivi des dossiers',
    states: [
      ['ok', 'Chargé'],
      ['chargement', 'Chargement'],
      ['vide', 'Aucun dossier'],
      ['succes', 'Rappel envoyé'],
      ['echec', 'Échec'],
    ],
    head: () =>
      head({
        title: t('Dossiers'),
        lead: t(
          "Trois pièces obligatoires avant de programmer une soutenance : autorisation de l'encadrant, mémoire final, rapport de plagiat.",
        ),
      }),
    loading: () => loading(t('Chargement des dossiers'), 'table', 8),
    fail: () => ({
      text: t("Le suivi des dossiers n'a pas pu être chargé. Les pièces déposées sont conservées."),
    }),
    body: ({ state, q }) => {
      if (state === 'vide')
        return empty({
          title: t('Aucun dossier ouvert'),
          text: t(
            "Un dossier s'ouvre quand un étudiant est affecté à un sujet. Les affectations commencent après la clôture des candidatures, le {date}.",
            { date: jourCourt('2026-03-15') },
          ),
        });
      const f = DOS_F.find((x) => x[0] === q.f) || DOS_F[0];
      const piece = (v, who) =>
        v
          ? `<span class="state">${jourCourt(v)}</span>`
          : `<span class="tag tag-error">${t('Manquant')}</span><span class="small muted" style="display:block">${esc(who)}</span>`;
      const rows = DB.DOS.filter(f[2])
        .map((d) => {
          const p = E(d.e);
          const full = d.auto && d.mem && d.plag;
          const so = d.sout && DB.SOUT.find((x) => x.id === d.sout);
          let act;
          if (d.sout)
            act = so
              ? `<a href="#/admin/soutenances/${so.id}">${jourCourt('2026-06-18')}, ${so.h.slice(0, 5)}</a>`
              : `<a href="#/admin/soutenances?d=19">${jourCourt('2026-06-19')}, 14:00</a>`;
          else if (full)
            act = btn(t('Programmer'), {
              sm: true,
              href: `#/admin/soutenances/programmer/${d.ref}`,
            });
          else if (state === 'succes' && d.e === 'AC')
            act = `<span class="small muted">${t('Rappel envoyé à {heure}', { heure: '14:36' })}</span>`;
          else act = linkBtn(t('Envoyer un rappel'), { sm: true, go: 'succes' });
          return `<tr><td>${esc(p.nom)}<span class="ref">${d.ref}</span></td><td>${esc(T(d.ens).court)}</td>
          <td>${piece(d.auto, T(d.ens).court)}</td><td>${piece(d.mem, t('Étudiant'))}</td><td>${piece(d.plag, t('Étudiant'))}</td>
          <td>${full ? st(t('Complet [dossier]')) : t('{n} sur {total}', { n: [d.auto, d.mem, d.plag].filter(Boolean).length, total: 3 })}</td><td>${act}</td></tr>`;
        })
        .join('');
      return `${state === 'succes' ? banner('ok', t('Rappel envoyé'), t('{nom} a reçu un rappel', { nom: 'Amina Cherif' }), `<p>${t('Le courriel lui demande de déposer le rapport de plagiat. Le rappel est noté dans le journal.')}</p>`) : ''}
        <nav class="filters" aria-label="${t('Filtrer les dossiers')}" style="margin-bottom:12px">${DOS_F.map(([k, l, fn]) => (k === f[0] ? `<a aria-current="true">${t(l)} (${DB.DOS.filter(fn).length})</a>` : `<a href="${hrefFor('/admin/dossiers', { f: k })}">${t(l)} (${DB.DOS.filter(fn).length})</a>`)).join('')}</nav>
        <div class="table-wrap"><table class="table"><thead><tr><th>${t('Étudiant')}</th><th>${t('Encadrant')}</th><th>${t('Autorisation')}</th><th>${t('Mémoire')}</th><th>${t('Plagiat')}</th><th>${t('Dossier')}</th><th>${t('Soutenance')}</th></tr></thead><tbody>${rows}</tbody></table>
        <div class="table-foot"><span>${t('{n} dossiers affichés sur {total}', { n: DB.DOS.filter(f[2]).length, total: N(161) })}</span><span>${t('Page {page} sur {pages}', { page: 1, pages: 17 })} · <a href="#/admin/dossiers">${t('Suivante')}</a></span></div></div>`;
    },
  });

  // ---------- Programmer une soutenance ----------
  const sel = (id, label, opts, v, o = {}) =>
    field({
      id,
      label,
      hint: o.hint,
      err: o.err,
      html: `<select class="select input" ${o.dis ? 'disabled' : ''} %A>${opts.map((x) => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`,
    });
  page({
    path: '/admin/soutenances/programmer/:ref',
    example: '/admin/soutenances/programmer/PFE-2026-023',
    role: 'admin',
    nav: '/admin/soutenances',
    title: 'Programmer une soutenance',
    states: [
      ['ok', 'Chargé'],
      ['chargement', 'Chargement'],
      ['erreur', 'Conflits'],
      ['bloque', 'Dossier incomplet'],
      ['envoi', 'Enregistrement'],
      ['succes', 'Programmée'],
      ['echec', 'Échec'],
    ],
    head: ({ state }) =>
      head({
        crumbs: [
          [t('Soutenances'), '#/admin/soutenances'],
          [ref(state === 'bloque' ? 'PFE-2026-042' : 'PFE-2026-023')],
        ],
        title: t('Programmer la soutenance de {nom}', {
          nom: state === 'bloque' ? 'Amina Cherif' : 'Imene Rahmani',
        }),
      }),
    loading: () => loading(t('Chargement des disponibilités'), 'form', 5),
    fail: () => ({
      title: t("La soutenance n'a pas été programmée"),
      text: t(
        "Le serveur ne répond pas. Rien n'a été enregistré et personne n'a été prévenu : vous pouvez réessayer sans risque de doublon.",
      ),
      code: 'PLN-503',
    }),
    body: ({ state }) => {
      if (state === 'bloque')
        return `<div class="cols">${folder({
          cote: 'PFE-2026-042',
          nom: 'Amina Cherif',
          meta: '3CS · SIL · 2025-2026',
          pieces: [
            [
              t('Autorisation de soutenance'),
              `Pr Benali · ${jourCourt('2026-05-28')}`,
              st(t('Déposée')),
            ],
            [
              t('Mémoire final'),
              `Amina Cherif · ${jourCourt('2026-06-02')} · ${t('version {n}', { n: 2 })}`,
              st(t('Déposé')),
            ],
            [
              t('Rapport de plagiat'),
              t('À déposer par {nom}', { nom: 'Amina Cherif' }),
              tag('error', t('Manquant')),
            ],
          ],
        })}
        <div style="padding-top:28px"><p class="b">${t('{n} pièces sur {total}', { n: 2, total: 3 })}</p><p class="t2" style="margin:4px 0 16px">${t('La soutenance pourra être programmée quand {nom} aura déposé le rapport de plagiat.', { nom: 'Amina Cherif' })}</p>
        <div class="row">${btn(t('Programmer la soutenance'), { disabled: true, desc: 'why-b' })}${linkBtn(t('Envoyer un rappel'), { go: '#/admin/dossiers?s=succes' })}</div><p class="why" id="why-b" style="margin-top:8px">${t('Rapport de plagiat manquant')}</p></div></div>`;
      if (state === 'succes')
        return `${banner('ok', t('Soutenance programmée'), t('{nom} soutient le {jour} de {debut} à {fin} en salle {salle}', { nom: 'Imene Rahmani', jour: jourSemaine('2026-06-18'), debut: '11:30', fin: '12:30', salle: 'B12' }), `<p>${t("Un courriel avec la date, l'heure, la salle et le jury a été envoyé à {nom}, à {encadrant} et aux deux autres membres du jury.", { nom: 'Imene Rahmani', encadrant: 'Dr Touati' })}</p>`)}
        ${board({ events: [...DB.SOUT, { id: 'S-0418', e: 'IR', col: 0, from: 6, len: 2, jury: ['KB', 'HD', 'FT'] }] })}`;
      const err = state === 'erreur';
      const busy = state === 'envoi';
      const salle = err ? 'Amphi C' : 'Salle B12';
      const cren = err ? '12:00 – 13:00' : '11:30 – 12:30';
      const exam = err ? 'Dr Leila Messaoudi' : 'Dr Houda Djebbar';
      const occupe = t('{salle} est occupé de {debut} à {fin}', {
        salle: 'Amphi C',
        debut: '12:00',
        fin: '13:00',
      });
      const siege = t('{nom} siège déjà à un jury sur ce créneau', { nom: 'Dr Messaoudi' });
      const communs = `<li>${ico('check')}${t("{nom} n'a pas d'autre soutenance", { nom: 'Imene Rahmani' })}</li>
           <li>${ico('check')}${t('Jury de {n} enseignants avec un président', { n: 3 })}</li>
           <li>${ico('check')}${t('Les {n} pièces du dossier sont déposées', { n: 3 })}</li>`;
      const checks = err
        ? `<li class="ko">${ico('x')}${t('{salle} est occupé de {debut} à {fin} par la soutenance de {nom}', { salle: 'Amphi C', debut: '12:00', fin: '13:00', nom: 'Sara Kaci' })}</li>
           <li class="ko">${ico('x')}${t('{nom} siège au jury de {etudiant} sur le même créneau', { nom: 'Dr Messaoudi', etudiant: 'Sara Kaci' })}</li>
           <li>${ico('check')}${t('{noms} sont libres', { noms: t('{a} et {b}', { a: 'Pr Benali', b: 'Dr Touati' }) })}</li>
           ${communs}`
        : `<li>${ico('check')}${t('{salle} libre de {debut} à {fin}', { salle: 'Salle B12', debut: '11:30', fin: '12:30' })}</li>
           <li>${ico('check')}${t('{noms} sont libres', { noms: t('{a}, {b} et {c}', { a: 'Pr Benali', b: 'Dr Djebbar', c: 'Dr Touati' }) })}</li>
           ${communs}`;
      const events = DB.SOUT.map((s) =>
        err && s.id === 'S-0417' ? { ...s, cls: 'conflict', juryHtml: 'SH · <em>LM</em> · MA' } : s,
      );
      const draft = err
        ? ''
        : `<div class="ev draft" style="grid-column:2;grid-row:8/10"><b>Imene Rahmani</b><span class="j">KB · HD · FT</span></div>`;
      const teachers = Object.values(DB.T)
        .filter((x) => x.jury)
        .map((x) => x.nom);
      return `${
        err
          ? errSummary([
              ['p-salle', occupe],
              ['p-exam', siege],
            ])
          : ''
      }
        <div class="cols-2-1"><form novalidate class="panel">
          <dl class="summary" style="margin-bottom:24px"><div><dt>${t('Étudiante')}</dt><dd>Imene Rahmani · 3CS · SIQ · G1</dd></div><div><dt>${t('Sujet')}</dt><dd>${esc(DB.sujet('PFE-2026-023').titre)}</dd></div><div><dt>${t('Encadrante')}</dt><dd>Dr Fatima Touati</dd></div></dl>
          <div class="form-grid">
            ${field({ id: 'p-date', label: t('Date'), html: `<input class="input" type="date" value="2026-06-18" ${busy ? 'disabled' : ''} %A>` })}
            ${sel('p-cren', t('Créneau'), ['08:30 – 09:30', '09:30 – 10:30', '10:30 – 11:30', '11:30 – 12:30', '12:00 – 13:00', '14:00 – 15:00'], cren, { dis: busy })}
            ${sel('p-salle', t('Salle'), ['Salle B12', 'Salle B14', 'Amphi C'], salle, { err: err ? occupe : '', dis: busy })}
            <div></div>
            ${sel('p-pres', t('Président du jury'), teachers, 'Pr Karim Benali', { dis: busy })}
            ${sel('p-exam', t('Examinateur'), teachers, exam, { err: err ? siege : '', dis: busy })}
          </div>
          ${field({ id: 'p-enc', label: t('Encadrante, troisième membre du jury'), hint: t('Reprise du dossier'), html: '<input class="input w-md" value="Dr Fatima Touati" disabled %A>' })}
          ${field({ id: 'p-obs', label: t('Observations (facultatif)'), hint: t("Visibles par le jury et l'étudiante"), html: `<textarea class="textarea" ${busy ? 'disabled' : ''} %A>Prévoir un vidéoprojecteur HDMI.</textarea>` })}
          <div class="form-actions">
            ${busy ? `<button class="btn btn-primary" disabled aria-busy="true"><span class="spin" aria-hidden="true"></span>${t('Enregistrement')}</button>` : btn(t('Confirmer la soutenance'), { disabled: err, desc: err ? 'why-p' : '', go: 'succes', pending: t('Enregistrement') })}
            ${err ? `<span class="why" id="why-p">${tp(2, '{n} conflit à régler', '{n} conflits à régler')}</span>` : `<span class="why">${t("L'étudiante, l'encadrante et le jury seront prévenus par courriel")}</span>`}
          </div></form>
          <div class="panel"><h2>${t('Vérifications')}</h2><ul class="checks" aria-live="polite">${checks}</ul></div></div>
        <h2 class="sec-title" style="margin-top:48px">${t('Planning du {jour}', { jour: jourCourt('2026-06-18') })}</h2>
        ${board({ events, extra: draft })}`;
    },
  });

  // ---------- Planning des soutenances ----------
  const DAYS = [
    ['17', '2026-06-17'],
    ['18', '2026-06-18'],
    ['19', '2026-06-19'],
  ];
  page({
    path: '/admin/soutenances',
    role: 'admin',
    nav: '/admin/soutenances',
    title: 'Planning des soutenances',
    states: [
      ['ok', 'Chargé'],
      ['chargement', 'Chargement'],
      ['vide', 'Aucune soutenance'],
      ['echec', 'Échec'],
    ],
    head: () =>
      head({
        title: t('Soutenances'),
        lead: t('{mois} · {n} soutenances programmées dont {faites} réalisées.', {
          mois: maj(I18N.mois('2026-06-15')),
          n: 48,
          faites: 12,
        }),
        actions: `${btn(t('Programmer une soutenance'), { href: '#/admin/soutenances/programmer/PFE-2026-023' })}${btn(t('Imprimer le planning'), { kind: 'secondary', go: 'ok' })}`,
      }),
    loading: () => loading(t('Chargement du planning'), 'table', 6),
    fail: () => ({
      text: t(
        "Le planning n'a pas pu être chargé. Les soutenances programmées restent enregistrées et les convocations déjà envoyées sont valables.",
      ),
    }),
    body: ({ state, q }) => {
      const d = DAYS.find((x) => x[0] === q.d) || DAYS[1];
      const tabs = `<ul class="tabs-list">${DAYS.map(([k, iso]) => `<li><a href="${hrefFor('/admin/soutenances', { d: k })}" ${k === d[0] ? 'aria-current="true"' : ''}>${maj(jourSemaine(iso))}</a></li>`).join('')}</ul>`;
      if (state === 'vide')
        return `${tabs}<div class="tab-panel">${empty({ title: t('Aucune soutenance ce jour'), text: t("{n} dossiers complets attendent une date. Les salles B12, B14 et l'amphi C sont libres toute la journée.", { n: 3 }), actions: btn(t('Voir les dossiers complets'), { kind: 'secondary', href: '#/admin/dossiers?f=complets' }) })}</div>`;
      const etat = (s) =>
        ({
          rapport: st(t('Rapport déposé')),
          realisee: tag('warn', t('Rapport attendu')),
          programmee: tag('ink', t('Programmée')),
        })[s.statut];
      return `${tabs}<div class="tab-panel stack-lg">${board({ day: jourSemaine(d[1], true) })}
        <table class="table"><caption>${t('Liste du {jour}', { jour: jourSemaine(d[1]) })}</caption><thead><tr><th>${t('Horaire')}</th><th>${t('Salle')}</th><th>${t('Étudiant')}</th><th>${t('Jury')}</th><th>${t('État')}</th><th><span class="vh">${t('Action')}</span></th></tr></thead><tbody>
        ${[...DB.SOUT]
          .sort((a, b) => a.from - b.from)
          .map(
            (s) =>
              `<tr><td>${s.h}</td><td>${DB.SALLES[s.col]}</td><td>${esc(E(s.e).nom)}<span class="ref">${s.ref}</span></td><td>${s.jury.map((j, i) => `${esc(T(j).court)}${i === 0 ? ` (${t('président')})` : ''}`).join(', ')}</td><td>${etat(s)}</td><td><a href="#/admin/soutenances/${s.id}">${s.statut === 'realisee' ? t('Déposer le rapport') : t('Ouvrir')}</a></td></tr>`,
          )
          .join('')}
        </tbody></table></div>`;
    },
  });

  // ---------- Soutenance : rapport et archivage ----------
  page({
    path: '/admin/soutenances/:id',
    example: '/admin/soutenances/S-0414',
    role: 'admin',
    nav: '/admin/soutenances',
    title: 'Soutenance, rapport et archivage',
    states: [
      ['ok', 'Rapport attendu'],
      ['chargement', 'Chargement'],
      ['envoi', 'Dépôt en cours'],
      ['erreur', 'Fichier refusé'],
      ['succes', 'Rapport déposé'],
      ['archive', 'Dossier archivé'],
      ['echec', 'Échec'],
    ],
    head: () =>
      head({
        crumbs: [[t('Soutenances'), '#/admin/soutenances'], [ref('PFE-2026-051')]],
        title: t('Soutenance de {nom}', { nom: 'Yacine Mebarki' }),
        lead: esc(DB.sujet('PFE-2026-051').titre),
      }),
    loading: () => loading(t('Chargement de la soutenance'), 'folder'),
    fail: () => ({
      title: t("Le rapport n'a pas été enregistré"),
      text: t(
        "Le dépôt a été interrompu. Le dossier n'a pas changé : la soutenance reste « Réalisée, rapport attendu ».",
      ),
      code: 'UPL-502',
    }),
    body: ({ state }) => {
      const has = ['succes', 'archive'].includes(state);
      const lien = '#/admin/soutenances/S-0414';
      const pieces = [
        [
          t('Autorisation de soutenance'),
          `Dr Haddad · ${jourCourt('2026-05-21')}`,
          st(t('Déposée')),
          lien,
        ],
        [t('Mémoire final'), `Yacine Mebarki · ${jourCourt('2026-05-26')}`, st(t('Déposé')), lien],
        [
          t('Rapport de plagiat'),
          `Yacine Mebarki · ${jourCourt('2026-05-26')} · ${t('{pourcent} de similarité', { pourcent: pourcent(7) })}`,
          st(t('Déposé')),
          lien,
        ],
        [
          t('Rapport de soutenance'),
          has
            ? `Mme Mansouri · ${jourCourt('2026-06-11')}`
            : t('Attendu du président, {nom}', { nom: 'Pr Benali' }),
          has ? st(t('Déposé')) : tag('warn', t('Attendu')),
          has ? lien : '',
        ],
      ];
      const err = state === 'erreur';
      const right =
        state === 'archive'
          ? `<p class="b">${t('Dossier archivé le {date}', { date: jour('2026-06-11') })}</p><p class="t2" style="margin:4px 0 16px">${t("Les quatre pièces sont conservées et consultables par l'étudiant, son encadrante, le jury et la scolarité. Elles ne peuvent plus être remplacées.")}</p>${btn(t('Télécharger le dossier complet'), { kind: 'secondary', go: 'archive' })}`
          : state === 'succes'
            ? `${banner('ok', t('Rapport déposé'), t('Le rapport de soutenance est enregistré'), `<p>${t('Déposé par vous le {date} à {heure}. {etudiant} et {encadrant} peuvent le consulter.', { date: jourCourt('2026-06-11'), heure: '15:20', etudiant: 'Yacine Mebarki', encadrant: 'Dr Haddad' })}</p>`)}<div class="row">${btn(t('Archiver le dossier'), { go: 'archive', pending: t('Archivage') })}</div><p class="why" style="margin-top:8px">${t('Après archivage, aucune pièce ne pourra être remplacée')}</p>`
            : `<div class="panel"><h2>${t('Déposer le rapport à la place du président')}</h2>
              ${err ? errSummary([['r-f', t('Le fichier doit être un PDF')]]) : ''}
              ${
                state === 'envoi'
                  ? `<p class="b">rapport_mebarki.pdf · ${mo(1.1)}</p><div class="progress" role="progressbar" aria-label="${t('Dépôt du rapport')}" aria-valuenow="45" aria-valuemin="0" aria-valuemax="100"><span style="width:45%"></span></div><p class="small muted">${t('{pourcent} · ne fermez pas la page', { pourcent: pourcent(45) })}</p>`
                  : `<form novalidate>${field({ id: 'r-f', label: t('Rapport de soutenance signé'), hint: t('PDF, {taille} au maximum. {nom} sera prévenu.', { taille: mo(10), nom: 'Pr Benali' }), err: err ? t("{fichier} n'est pas un PDF", { fichier: 'rapport_mebarki.jpg' }) : '', html: '<input type="file" class="file-input" accept="application/pdf" %A>' })}
                 ${sel('r-dec', t('Décision du jury'), [t('Admis'), t('Admis avec corrections'), t('Ajourné')], t('Admis'))}
                 ${field({ id: 'r-note', label: t('Note sur 20'), html: `<input class="input w-sm" inputmode="decimal" value="${nombre(16.5)}" %A>` })}
                 <div class="row" style="margin-top:8px">${btn(t('Déposer le rapport'), { go: 'envoi', then: 'succes', submit: true })}</div></form>`
              }</div>`;
      const jury = [
        ['Pr Karim Benali', 'président'],
        ['Dr Nassim Lahlou', 'examinateur'],
        ['Dr Samira Haddad', 'encadrante'],
      ]
        .map(([n, r]) => `${n}, ${t(r)}`)
        .join(' · ');
      return `<div class="cols-2-1"><div class="stack-lg">
          <dl class="summary"><div><dt>${t('Date')}</dt><dd>${maj(jourSemaine('2026-06-18', true))}, 09:30 – 10:30, ${t('salle {nom}', { nom: 'B14' })}</dd></div><div><dt>${t('Jury')}</dt><dd>${jury}</dd></div><div><dt>${t('État')}</dt><dd>${state === 'archive' ? st(t('Archivé')) : has ? st(t('Rapport déposé')) : st(t('Réalisée'))}</dd></div></dl>
          ${folder({ cote: 'PFE-2026-051', nom: 'Yacine Mebarki', meta: '3CS · SIQ · 2025-2026', pieces, archived: state === 'archive', stamp: state === 'archive' ? t('Archivé le {date}', { date: jourCourt('2026-06-11') }) : '' })}
        </div><div>${right}</div></div>`;
    },
  });

  // ---------- Journal ----------
  // Le journal est un registre : action, objet et détail restent en français, tels qu'enregistrés
  page({
    path: '/admin/journal',
    role: 'admin',
    nav: '/admin/journal',
    title: 'Journal des opérations',
    states: [
      ['ok', 'Chargé'],
      ['chargement', 'Chargement'],
      ['vide', 'Aucun résultat'],
      ['echec', 'Échec'],
    ],
    head: () =>
      head({
        title: t('Journal des opérations'),
        lead: `${t('Validations, affectations, dépôts, programmations et accès refusés. Le journal ne peut pas être modifié.')}${I18N.langue === 'fr' ? '' : ` ${t('Les opérations sont enregistrées en français et affichées telles quelles.')}`}`,
        actions: btn(t('Exporter en CSV'), { kind: 'secondary', sm: true, go: 'ok' }),
      }),
    loading: () => loading(t('Chargement du journal'), 'table', 8),
    fail: () => ({
      text: t(
        "Le journal n'a pas pu être chargé. Les opérations continuent d'y être enregistrées.",
      ),
    }),
    body: ({ state }) => `
      <form class="row" style="align-items:flex-end;gap:16px;margin-bottom:16px" role="search">
        <div class="field" style="margin:0;width:280px"><label for="j-q" class="small">${t('Rechercher')}</label><div class="search"><input id="j-q" class="input" value="${state === 'vide' ? 'PFE-2026-099' : ''}" placeholder="${t('Cote, nom ou action')}"><button aria-label="${t('Rechercher')}">${ico('search')}</button></div></div>
        <div class="field" style="margin:0"><label for="j-t" class="small">${t('Type')}</label><select id="j-t" class="select input" style="width:200px">${['Toutes les opérations', 'Décisions sur les sujets', 'Affectations', 'Dépôts de documents', 'Soutenances', 'Accès refusés'].map((o) => `<option>${t(o)}</option>`).join('')}</select></div>
        <div class="field" style="margin:0"><label for="j-d" class="small">${t('Depuis le')}</label><input id="j-d" class="input" type="date" value="2026-02-01" style="width:170px"></div>
      </form>
      ${
        state === 'vide'
          ? empty({
              title: t('Aucune opération ne correspond'),
              text: t(
                'Aucune opération ne concerne {cote}. Vérifiez la cote, ou élargissez la période.',
                { cote: 'PFE-2026-099' },
              ),
              actions: linkBtn(t('Effacer la recherche'), { go: 'default' }),
            })
          : `<div class="table-wrap"><table class="table"><thead><tr><th>${t('Date')}</th><th>${t('Auteur')}</th><th>${t('Opération')}</th><th>${t('Objet')}</th><th>${t('Détail')}</th></tr></thead><tbody>
        ${DB.JOURNAL.map((j) => `<tr><td style="white-space:nowrap">${jour(j.quand)} · ${heure(j.quand)}</td><td>${esc(j.qui)}<span class="small muted" style="display:block">${esc(t(j.role))}</span></td><td lang="fr">${esc(j.action)}</td><td><span class="ref">${esc(j.objet)}</span></td><td class="t2" lang="fr">${esc(j.detail)}</td></tr>`).join('')}
        </tbody></table><div class="table-foot"><span>${t('{n} opérations affichées sur {total}', { n: 10, total: N(2846) })}</span><span>${t('Page {page} sur {pages}', { page: 1, pages: 285 })} · <a href="#/admin/journal">${t('Suivante')}</a></span></div></div>`
      }`,
  });

  // ---------- Paramètres ----------
  const P_TABS = [
    ['campagne', 'Campagne'],
    ['salles', 'Salles'],
    ['creneaux', 'Créneaux'],
    ['jures', 'Jurés'],
    ['comptes', 'Comptes'],
    ['courriel', 'Courriel'],
  ];

  // Événements qui créent un avis sur la plateforme ; « courriel » : aussi envoyé par courriel
  const COURRIELS = [
    [
      'Sujets',
      [
        ['Sujet validé, à modifier ou refusé', "L'enseignant", true],
        ['Nouvelle candidature sur un sujet', "L'enseignant", true],
        ['Sujet soumis ou modifié, à vérifier', 'La scolarité', false],
      ],
    ],
    [
      'Candidatures et affectations',
      [
        ['Candidature acceptée ou refusée', "L'étudiant", true],
        ['Candidature retirée', "L'enseignant", false],
        ['Affectation annulée par la scolarité', "L'étudiant et l'encadrant", true],
      ],
    ],
    [
      'Dossiers',
      [
        ['Autorisation de soutenance déposée', "L'étudiant", true],
        ['Mémoire ou rapport de plagiat déposé', "L'encadrant", false],
        ['Rappel de pièce manquante', 'Qui doit la déposer', true],
        ['Dossier complet, à programmer', 'La scolarité', false],
      ],
    ],
    [
      'Soutenances',
      [
        [
          'Soutenance programmée, déplacée ou annulée',
          "L'étudiant et les trois membres du jury",
          true,
        ],
        ['Rapport de soutenance déposé', "L'étudiant", true],
        ['Rapport de soutenance déposé, pour suivi', "L'encadrant et la scolarité", false],
        ['Dossier archivé', "L'étudiant et l'encadrant", false],
      ],
    ],
  ];

  page({
    path: '/admin/parametres',
    role: 'admin',
    nav: '/admin/parametres',
    title: 'Paramètres de la campagne',
    states: [
      ['ok', 'Chargé'],
      ['chargement', 'Chargement'],
      ['erreur', 'Erreurs de saisie'],
      ['succes', 'Enregistré'],
      ['essai', "Courriel d'essai envoyé"],
      ['essai-echec', 'Essai échoué'],
      ['sans-serveur', "Sans serveur d'envoi"],
      ['echec', 'Échec'],
    ],
    head: () =>
      head({
        title: t('Paramètres'),
        lead: t('Calendrier, règles et listes utilisées par la plateforme pour 2025-2026.'),
      }),
    loading: () => loading(t('Chargement des paramètres'), 'form', 6),
    fail: () => ({
      title: t("Les paramètres n'ont pas été enregistrés"),
      text: t(
        "Le serveur ne répond pas. Les dates et règles en vigueur restent celles d'avant votre modification.",
      ),
      code: 'CFG-503',
    }),
    body: ({ state, q }) => {
      const tb = P_TABS.find((x) => x[0] === q.t) || P_TABS[0];
      const tabs = `<ul class="tabs-list">${P_TABS.map(([k, l]) => `<li><a href="${hrefFor('/admin/parametres', { t: k })}" ${k === tb[0] ? 'aria-current="true"' : ''}>${t(l)}</a></li>`).join('')}</ul>`;
      const err = state === 'erreur';
      const saved =
        state !== 'succes'
          ? ''
          : tb[0] === 'courriel'
            ? banner(
                'ok',
                t('Enregistré'),
                t('Les réglages des courriels sont enregistrés'),
                `<p>${t("Ils s'appliquent aux prochains envois. La modification est notée dans le journal.")}</p>`,
              )
            : banner(
                'ok',
                t('Enregistré'),
                t('Les paramètres sont enregistrés'),
                `<p>${t('Les enseignants et les étudiants verront les nouvelles dates à leur prochaine connexion. La modification est notée dans le journal.')}</p>`,
              );
      const quandEnvoi = (iso) =>
        t('le {date} à {heure}', { date: jourCourt(iso), heure: heure(iso) });
      let panel;
      if (tb[0] === 'campagne')
        panel = `${
          err
            ? errSummary([
                ['c-close', t('La clôture des candidatures doit être après leur ouverture')],
                ['c-max', t('Saisissez un nombre entre {min} et {max}', { min: 1, max: 5 })],
              ])
            : ''
        }
        <form novalidate><div class="form-grid">
          ${field({ id: 'c-prop', label: t('Fin des propositions de sujets'), html: '<input class="input" type="date" value="2026-02-04" %A>' })}
          ${field({ id: 'c-pub', label: t('Publication des sujets'), html: '<input class="input" type="date" value="2026-02-20" %A>' })}
          ${field({ id: 'c-open', label: t('Ouverture des candidatures'), html: '<input class="input" type="date" value="2026-02-20" %A>' })}
          ${field({ id: 'c-close', label: t('Clôture des candidatures'), err: err ? t('la clôture doit être après le {date}', { date: jourCourt('2026-02-20') }) : '', html: `<input class="input" type="date" value="${err ? '2026-02-15' : '2026-03-15'}" %A>` })}
          ${field({ id: 'c-max', label: t('Candidatures en attente par étudiant'), hint: t('Entre {min} et {max}', { min: 1, max: 5 }), err: err ? t('saisissez un nombre entre {min} et {max}', { min: 1, max: 5 }) : '', html: `<input class="input w-sm" inputmode="numeric" value="${err ? '0' : '3'}" %A>` })}
          ${field({ id: 'c-suj', label: t('Sujets par enseignant'), hint: t('Minimum et maximum'), html: `<input class="input w-sm" value="${t('{min} à {max}', { min: 2, max: 3 })}" %A>` })}
          ${field({ id: 'c-mem', label: t('Taille maximale du mémoire'), html: `<input class="input w-sm" value="${mo(20)}" %A>` })}
          ${field({ id: 'c-doc', label: t('Taille maximale des autres pièces'), html: `<input class="input w-sm" value="${mo(10)}" %A>` })}
        </div>
        <fieldset class="field"><legend>${t('Remplacement des pièces')}</legend><label class="check"><input type="checkbox" checked><span>${t("Autoriser l'étudiant à remplacer son mémoire jusqu'à la programmation de la soutenance")}</span></label></fieldset>
        <div class="form-actions">${btn(t('Enregistrer'), { go: err ? 'succes' : 'erreur', pending: t('Enregistrement') })}<a href="#/admin/parametres">${t('Annuler')}</a></div></form>`;
      // Salles : nom, bâtiment, équipement et remarque sont saisis par la scolarité, affichés tels quels
      else if (tb[0] === 'salles')
        panel = `<table class="table"><thead><tr><th>${t('Salle')}</th><th>${t('Bâtiment')}</th><th class="num">${t('Places')}</th><th>${t('Équipement')}</th><th>${t('Disponible')}</th><th><span class="vh">${t('Action')}</span></th></tr></thead><tbody>
          ${[
            ['Salle B12', 'B, 1er étage', 40, 'Vidéoprojecteur HDMI', ''],
            ['Salle B14', 'B, 1er étage', 40, 'Écran tactile', ''],
            ['Amphi C', 'C, rez-de-chaussée', 180, 'Vidéoprojecteur, micro', ''],
            ['Salle A03', 'A, rez-de-chaussée', 30, 'Aucun', "En travaux jusqu'au 30 juin"],
          ]
            .map(
              ([n, b, p, e, r]) =>
                `<tr><td>${n}</td><td>${b}</td><td class="num">${N(p)}</td><td>${e}</td><td>${r ? off(r) : st(t('Oui'))}</td><td><a href="#/admin/parametres?t=salles">${t('Modifier')}</a></td></tr>`,
            )
            .join('')}
        </tbody></table><div class="row" style="margin-top:24px">${btn(t('Ajouter une salle'), { kind: 'secondary', go: 'ok' })}</div>`;
      else if (tb[0] === 'creneaux')
        panel = `<p class="t2" style="margin-bottom:16px">${t('Une soutenance dure une heure. Les créneaux commencent toutes les 30 minutes.')}</p>
        <table class="table"><thead><tr><th>${t('Jour')}</th><th>${t('Matin')}</th><th>${t('Après-midi')}</th><th class="num">${t('Créneaux libres')}</th></tr></thead><tbody>
          ${[
            ['2026-06-17', '08:30 – 12:30', '14:00 – 17:00', 31],
            ['2026-06-18', '08:30 – 13:00', '14:00 – 17:00', 24],
            ['2026-06-19', '08:30 – 12:00', '14:00 – 16:00', 27],
          ]
            .map(
              ([d, m, a, n]) =>
                `<tr><td>${maj(jourSemaine(d))}</td><td>${m}</td><td>${a}</td><td class="num">${N(n)}</td></tr>`,
            )
            .join('')}
        </tbody></table><div class="row" style="margin-top:24px">${btn(t('Ajouter un jour'), { kind: 'secondary', go: 'ok' })}</div>`;
      else if (tb[0] === 'jures')
        panel = `<p class="t2" style="margin-bottom:16px">${t('Seuls les enseignants autorisés peuvent être président ou examinateur. Tout encadrant siège au jury de ses étudiants.')}</p>
        <table class="table"><thead><tr><th>${t('Enseignant')}</th><th>${t('Domaine')}</th><th class="num">${t('Jurys en juin')}</th><th>${t('Autorisé')}</th></tr></thead><tbody>
        ${Object.values(DB.T)
          .map(
            (x) =>
              `<tr><td>${esc(x.nom)}</td><td>${esc(x.domaine)}</td><td class="num">${DB.SOUT.filter((s) => s.jury.includes(x.id)).length}</td><td><label class="check" style="margin:0"><input type="checkbox" ${x.jury ? 'checked' : ''} aria-label="${t('Autoriser {nom} à siéger', { nom: esc(x.nom) })}"><span>${x.jury ? t('Oui') : t('Non, vacataire')}</span></label></td></tr>`,
          )
          .join('')}
        </tbody></table>`;
      else if (tb[0] === 'courriel') {
        const sans = state === 'sans-serveur';
        const etat = sans
          ? `${tag('warn', t('Désactivé'))}<span class="small muted" style="display:block;margin-top:4px">${t("Aucun serveur d'envoi n'est configuré")}</span>`
          : state === 'essai-echec'
            ? `${tag('error', t('Échec du dernier envoi'))}<span class="small" style="display:block;margin-top:4px">${maj(quandEnvoi('2026-06-11T14:36+01:00'))} : ${t("le serveur {serveur} a refusé l'envoi (erreur {code}).", { serveur: 'smtp.gmail.com:465', code: 535 })} ${t('Dernier envoi réussi {quand}', { quand: quandEnvoi('2026-06-11T14:31+01:00') })}</span>`
            : `${st(t('Actif'))}<span class="small muted" style="display:block;margin-top:4px">${t('Dernier envoi {quand}', { quand: quandEnvoi('2026-06-11T14:31+01:00') })}</span>`;
        const essai =
          state === 'essai'
            ? banner(
                'ok',
                t("Courriel d'essai envoyé"),
                t("Un courriel d'essai est parti vers {email}", { email: 'f.mansouri@estin.dz' }),
                `<p>${t("Envoyé à {heure}. S'il n'arrive pas dans quelques minutes, regardez dans les courriers indésirables.", { heure: '14:36' })}</p>`,
              )
            : state === 'essai-echec'
              ? `<div class="inline-error" role="alert" style="margin-bottom:24px"><b>${t("Le courriel d'essai n'est pas parti")}</b>${t("Le serveur {serveur} a refusé l'identifiant du compte {compte} (erreur {code}). Le mot de passe d'application a sans doute été révoqué : le service informatique doit le renouveler dans la configuration du serveur.", { serveur: 'smtp.gmail.com', compte: 'pfe@estin.dz', code: 535 })} ${t('Incident {code}.', { code: '<span class="ref">MAIL-535</span>' })}</div>`
              : '';
        const lignes = COURRIELS.map(
          ([groupe, evts]) => `<tr><th colspan="3" scope="colgroup">${esc(t(groupe))}</th></tr>
          ${evts.map(([e, qui, oui]) => `<tr><td>${esc(t(e))}</td><td class="t2">${esc(t(qui))}</td><td><label class="check" style="margin:0"><input type="checkbox" ${oui ? 'checked' : ''} ${sans ? 'disabled' : ''} aria-label="${t('Envoyer aussi un courriel : {evenement}', { evenement: esc(t(e)) })}"><span>${oui ? t('Oui') : t('Non')}</span></label></td></tr>`).join('')}`,
        ).join('');
        panel = `${sans ? `<div class="banner warn" role="region" aria-label="${t('Courriels désactivés')}"><div class="banner-h">${t('Courriels désactivés')}</div><div class="banner-b"><h2>${t('Aucun courriel ne part de la plateforme')}</h2><p>${t("Les avis restent visibles sur la plateforme, mais personne n'est prévenu par courriel, y compris pour les liens de mot de passe. Demandez au service informatique de renseigner le serveur d'envoi ({variable}) dans la configuration du serveur.", { variable: '<span class="ref">SMTP_URL</span>' })}</p></div></div>` : ''}
        ${err ? errSummary([['m-rep', t('Saisissez une adresse électronique valide, par exemple {email}', { email: 'scolarite@estin.dz' })]]) : ''}
        <h2 class="item-title" style="margin-bottom:12px">${t('Envoi des courriels')}</h2>
        <dl class="summary" style="max-width:44em">
          <div><dt>${t('État')}</dt><dd>${etat}</dd></div>
          <div><dt>${t("Serveur d'envoi")}</dt><dd>${sans ? `<span class="muted">${t('Non configuré')}</span>` : t('{hote} · port {port} · connexion chiffrée', { hote: 'smtp.gmail.com', port: 465 })}</dd></div>
          <div><dt>${t("Compte d'envoi")}</dt><dd>${sans ? '<span class="muted">—</span>' : 'pfe@estin.dz'}</dd></div>
        </dl>
        <div class="inset" style="margin-top:16px">${t("Le serveur et le mot de passe du compte d'envoi se règlent dans la configuration du serveur, par le service informatique. Ils ne s'affichent ni ne se modifient ici.")}</div>
        <div class="panel" style="margin-top:32px;max-width:44em">
          <h2>${t("Courriel d'essai")}</h2>
          ${essai}
          ${field({ id: 'm-essai', label: t('Envoyer à'), hint: t('Un courriel court qui vérifie que le serveur accepte les envois'), html: `<input class="input" type="email" value="f.mansouri@estin.dz" ${sans ? 'disabled' : ''} %A>` })}
          <div class="row">${btn(t('Envoyer un essai'), { kind: 'secondary', go: 'essai', pending: t('Envoi'), disabled: sans, desc: sans ? 'why-essai' : '' })}${sans ? `<span class="why" id="why-essai">${t("Aucun serveur d'envoi")}</span>` : ''}</div>
        </div>
        <form novalidate style="margin-top:40px">
          <h2 class="item-title" style="margin-bottom:12px">${t('Expéditeur')}</h2>
          <div class="form-grid">
            ${field({ id: 'm-nom', label: t('Nom affiché'), hint: t("Ce que voit le destinataire avant l'adresse"), html: '<input class="input" value="Plateforme PFE · ESTIN" %A>' })}
            ${field({ id: 'm-rep', label: t('Adresse de réponse (facultatif)'), hint: t("Les réponses des destinataires arrivent ici. Vide : l'adresse du compte d'envoi"), err: err ? t('saisissez une adresse électronique valide, par exemple {email}', { email: 'scolarite@estin.dz' }) : '', html: `<input class="input" type="email" value="${err ? 'scolarite@' : 'scolarite@estin.dz'}" %A>` })}
          </div>
          <h2 class="item-title" style="margin:32px 0 4px">${t('Courriels envoyés')}</h2>
          <p class="t2" style="margin-bottom:16px;max-width:44em">${t('Chaque événement crée toujours un avis sur la plateforme. Cochez ceux qui partent aussi par courriel.')}</p>
          <table class="ind"><thead><tr><th>${t('Événement')}</th><th>${t('Destinataires')}</th><th>${t('Courriel')}</th></tr></thead>
          <tbody>${lignes}
            <tr><th colspan="3" scope="colgroup">${t('Comptes')}</th></tr>
            <tr><td>${t('Lien pour choisir un mot de passe')}</td><td class="t2">${t('Le titulaire du compte')}</td><td><label class="check" style="margin:0"><input type="checkbox" checked disabled aria-describedby="why-mdp"><span>${t('Toujours')}</span></label><span class="small muted" id="why-mdp" style="display:block">${t('Seul moyen de recevoir le lien')}</span></td></tr>
          </tbody></table>
          <div class="form-actions">${btn(t('Enregistrer'), { go: err ? 'succes' : 'erreur', pending: t('Enregistrement') })}<a href="#/admin/parametres?t=courriel">${t('Annuler')}</a></div>
        </form>`;
      } else {
        const connexion = (iso) => `${jourCourt(iso)}, ${heure(iso)}`;
        panel = `<div class="inset" style="margin-bottom:24px"><b>${t("Synchronisé avec la base de l'école le {date} à {heure}", { date: jourCourt('2026-06-11'), heure: '06:00' })}</b>${t("{etudiants} étudiants de 3CS et {enseignants} enseignants. Les comptes ne sont jamais créés à la main : une correction se fait dans la base de l'école.", { etudiants: N(184), enseignants: N(46) })}</div>
        <table class="table"><thead><tr><th>${t('Compte')}</th><th>${t('Profil')}</th><th>${t('Dernière connexion')}</th><th>${t('État')}</th></tr></thead><tbody>
          <tr><td>Farida Mansouri<span class="ref">f.mansouri@estin.dz</span></td><td>${t('Administrateur')}</td><td>${connexion('2026-06-11T14:28+01:00')}</td><td>${st(t('Actif'))}</td></tr>
          <tr><td>Karim Benali<span class="ref">k.benali@estin.dz</span></td><td>${t('Enseignant')}</td><td>${connexion('2026-06-11T09:12+01:00')}</td><td>${st(t('Actif'))}</td></tr>
          <tr><td>Amina Cherif<span class="ref">a.cherif@estin.dz</span></td><td>${t('Étudiant')}</td><td>${connexion('2026-06-11T13:55+01:00')}</td><td>${st(t('Actif'))}</td></tr>
          <tr><td>Sofiane Hamidi<span class="ref">s.hamidi@estin.dz</span></td><td>${t('Étudiant')}</td><td>${t('Jamais')}</td><td>${tag('warn', t('Jamais connecté'))}</td></tr>
          <tr><td>Omar Belkacem<span class="ref">o.belkacem@estin.dz</span></td><td>${t('Étudiant')}</td><td>${connexion('2026-06-10T22:40+01:00')}</td><td>${tag('error', tp(15, 'Bloqué {n} min', 'Bloqué {n} min'))}</td></tr>
        </tbody></table><div class="row" style="margin-top:24px">${btn(t('Synchroniser maintenant'), { kind: 'secondary', go: 'succes', pending: t('Synchronisation') })}</div>`;
      }
      return `${saved}${tabs}<div class="tab-panel">${panel}</div>`;
    },
  });
})();
