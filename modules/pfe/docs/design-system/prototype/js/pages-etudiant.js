// Espace étudiant — Amina Cherif, 3CS · SIL · G2.
(() => {
  const {
    page,
    esc,
    ref,
    tag,
    st,
    off,
    T,
    E,
    btn,
    linkBtn,
    head,
    banner,
    errSummary,
    field,
    loading,
    empty,
    dialog,
    steps,
    folder,
  } = UI;
  const { t, tp, jour, jourCourt, jourSemaine, dateHeure, nombre, pourcent, mo, maj } = I18N;
  const ME = DB.E.AC;
  const OPEN = DB.S.filter((s) => s.statut === 'valide' || s.statut === 'cloture');
  const FERMETURE = () =>
    t('Les candidatures ferment le {date} à 23:59', { date: jourCourt('2026-03-15') });

  // ---------- Accueil ----------
  page({
    path: '/etudiant',
    role: 'etudiant',
    nav: '/etudiant',
    title: 'Accueil',
    states: [
      ['ok', 'Chargé'],
      ['chargement', 'Chargement'],
      ['vide', 'Sans sujet'],
      ['echec', 'Échec'],
    ],
    head: () =>
      head({
        title: t('Mon PFE 2025-2026'),
        lead: `${esc(ME.nom)} · 3CS · ${ME.spec} · ${ME.groupe} · ${t('matricule')} <span class="ref">${ME.mat}</span>`,
      }),
    loading: () => loading(t('Chargement de votre dossier'), 'dash'),
    fail: () => ({
      text: t(
        "Votre parcours et vos avis n'ont pas pu être chargés. Vos dépôts et candidatures déjà enregistrés ne sont pas touchés.",
      ),
    }),
    body: ({ state }) => {
      if (state === 'vide')
        return `
        ${banner('', t('Important'), FERMETURE(), `<p>${t('Vous pouvez candidater à trois sujets au maximum.')} ${tp(9, '{n} sujet est ouvert.', '{n} sujets sont ouverts.')}</p>`)}
        <div class="stack-lg">
          ${steps(2, { 1: tp(9, '{n} sujet publié', '{n} sujets publiés'), 2: t('Aucune') })}
          ${empty({ title: t("Vous n'avez pas encore de sujet"), text: t("Choisissez jusqu'à trois sujets dans le catalogue et écrivez un message à chaque encadrant. Vous serez prévenue par courriel de chaque décision."), actions: btn(t('Parcourir les sujets'), { href: '#/etudiant/sujets' }) })}
        </div>`;
      return `<div class="stack-lg">
        ${steps(4, { 1: jourCourt('2026-02-12'), 2: t('Acceptée'), 3: jourCourt('2026-03-03'), 4: t('{n} pièces sur {total}', { n: 2, total: 3 }), 5: t('À programmer') })}
        <div class="cols-2-1">
          <div class="stack">
            <div class="panel">
              <h2>${t('À faire')}</h2>
              <ul class="pending-list">
                <li><a href="#/etudiant/pfe">${t('Déposer le rapport de plagiat')}</a><span class="sub">${t('Demandé par la scolarité le {date} · la soutenance ne peut pas être programmée sans lui', { date: jourCourt('2026-06-02') })}</span></li>
              </ul>
            </div>
            <div class="panel">
              <h2>${t('Mon sujet')}</h2>
              <p class="ref muted">PFE-2026-042</p>
              <p class="item-title" style="margin:4px 0 8px"><a href="#/etudiant/sujets/PFE-2026-042" style="color:var(--text)">${esc(DB.sujet('PFE-2026-042').titre)}</a></p>
              <p class="t2">${t('Encadrant : {nom}, bureau {bureau}', { nom: esc(T('KB').nom), bureau: T('KB').bureau })} · <a href="mailto:k.benali@estin.dz">k.benali@estin.dz</a></p>
              <p class="t2">${t('Binôme : {nom}', { nom: 'Nadia Lounis' })}</p>
            </div>
          </div>
          <div class="panel">
            <h2>${t('Avis')}</h2>
            <ul class="notes">
              <li class="unread">${t('La scolarité attend votre rapport de plagiat')}<time>${jour('2026-06-02')}</time></li>
              <li>${t('Votre mémoire version {n} est enregistré', { n: 2 })}<time>${jour('2026-06-02')}</time></li>
              <li>${t('{nom} a déposé votre autorisation de soutenance', { nom: 'Pr Benali' })}<time>${jour('2026-05-28')}</time></li>
              <li>${t('{nom} a accepté votre candidature', { nom: 'Pr Benali' })}<time>${jour('2026-03-03')}</time></li>
            </ul>
          </div>
        </div></div>`;
    },
  });

  // ---------- Catalogue ----------
  const places = (s) =>
    tp(s.cap - s.pris, '{n} place sur {total}', '{n} places sur {total}', { total: s.cap });
  const catalogue = (list, { affecte } = {}) =>
    `<ul class="catalogue" id="cat-list">${list
      .map((s) => {
        const full = s.pris >= s.cap || s.statut === 'cloture';
        const mine = DB.MES_CAND.find((c) => c.ref === s.ref && c.statut === 'attente');
        let side;
        if (full) side = off(t('Complet'));
        else if (mine)
          side = `${tag('warn', t('Candidature en attente'))}<a href="#/etudiant/candidatures">${t('Voir')}</a>`;
        else if (affecte)
          side = `<span>${places(s)}</span><span class="why">${t('Vous êtes déjà affectée')}</span>`;
        else
          side = `<span>${places(s)}</span>${btn(t('Candidater'), { sm: true, href: `#/etudiant/sujets/${s.ref}` })}`;
        return `<li class="${full ? 'closed' : ''}" data-text="${esc([s.titre, T(s.ens).nom, s.domaine, s.tech.join(' ')].join(' ').toLowerCase())}">
      ${ref(s.ref)}
      <div><h3><a href="#/etudiant/sujets/${s.ref}">${esc(s.titre)}</a></h3><p class="meta">${esc(T(s.ens).nom)} · ${esc(s.domaine)} · ${esc(s.tech.join(', '))}</p></div>
      <div class="side">${side}</div></li>`;
      })
      .join('')}</ul>`;

  const catTools = (
    q,
  ) => `<form class="cat-tools" role="search" aria-label="${t('Rechercher un sujet')}">
      <div class="field"><label for="cat-q">${t('Rechercher')}</label><div class="search"><input id="cat-q" class="input" value="${esc(q)}" placeholder="${t('Titre, technologie ou enseignant')}"><button aria-label="${t('Rechercher')}">${UI.ico('search')}</button></div></div>
      <div class="field"><label for="cat-d">${t('Domaine')}</label><select id="cat-d" class="select input"><option>${t('Tous les domaines')}</option>${[...new Set(OPEN.map((s) => s.domaine))].map((d) => `<option>${esc(d)}</option>`).join('')}</select></div>
      <div class="field"><label for="cat-p">${t('Places')}</label><select id="cat-p" class="select input"><option>${t('Tous les sujets')}</option><option>${t('Avec une place libre')}</option></select></div>
    </form>`;
  const aucun = (q) => t('Aucun sujet ne correspond à « {recherche} »', { recherche: q });

  page({
    path: '/etudiant/sujets',
    role: 'etudiant',
    nav: '/etudiant/sujets',
    title: 'Catalogue des sujets',
    states: [
      ['ok', 'Chargé'],
      ['chargement', 'Chargement'],
      ['aucun', 'Aucun résultat'],
      ['vide', 'Non publiés'],
      ['affecte', 'Déjà affectée'],
      ['echec', 'Échec'],
    ],
    head: () =>
      head({
        title: t('Sujets de PFE'),
        lead: t(
          'Sujets validés par la scolarité pour 2025-2026. Les places restantes sont à jour.',
        ),
      }),
    loading: () => loading(t('Chargement des sujets'), 'list', 5),
    fail: () => ({
      text: t(
        "La liste des sujets n'a pas pu être chargée. Vos candidatures déjà envoyées restent enregistrées.",
      ),
      keep: `<a href="#/etudiant/candidatures">${t('Voir mes candidatures')}</a>`,
    }),
    body: ({ state }) => {
      if (state === 'vide')
        return empty({
          title: t('Les sujets ne sont pas encore publiés'),
          text: t(
            "La scolarité vérifie les propositions des enseignants. Les sujets validés seront visibles ici à partir du {date}, et les candidatures ouvriront le même jour. Vous recevrez un courriel à l'ouverture.",
            { date: jourCourt('2026-02-20') },
          ),
        });
      const bn =
        state === 'affecte'
          ? banner(
              'ok',
              t('Affectation'),
              t('Vous êtes affectée au sujet {ref}', { ref: 'PFE-2026-042' }),
              `<p>${t('Les candidatures sont fermées pour vous. Vous pouvez toujours consulter les sujets.')} <a href="#/etudiant/pfe">${t('Voir mon PFE')}</a></p>`,
            )
          : banner(
              '',
              t('Important'),
              FERMETURE(),
              `<p>${t('Vous avez {n} candidatures en attente sur {max} possibles.', { n: 2, max: 3 })} <a href="#/etudiant/candidatures">${t('Voir mes candidatures')}</a></p>`,
            );
      const q = state === 'aucun' ? 'blockchain' : '';
      const list = state === 'aucun' ? [] : OPEN;
      return `${bn}${catTools(q)}
        <p class="result-count" id="cat-count" aria-live="polite">${list.length ? tp(OPEN.length, '{n} sujet', '{n} sujets') : ''}</p>
        ${catalogue(list, { affecte: state === 'affecte' })}
        <div id="cat-none" ${list.length ? 'hidden' : ''}>${empty({ title: aucun(q || '…'), text: t("Essayez un autre mot, une technologie plus courante ou le nom d'un enseignant. La recherche porte sur le titre, le domaine, les technologies et l'encadrant."), actions: linkBtn(t('Effacer la recherche'), { go: 'default' }) })}</div>`;
    },
  });

  // Recherche en direct dans le catalogue
  document.addEventListener('input', (e) => {
    if (e.target.id !== 'cat-q') return;
    const v = e.target.value.trim().toLowerCase();
    let n = 0;
    document.querySelectorAll('#cat-list li').forEach((li) => {
      const ok = !v || li.dataset.text.includes(v);
      li.hidden = !ok;
      n += ok;
    });
    document.getElementById('cat-count').textContent = n ? tp(n, '{n} sujet', '{n} sujets') : '';
    const none = document.getElementById('cat-none');
    none.hidden = n > 0;
    none.querySelector('h2').textContent = aucun(e.target.value.trim());
  });

  // ---------- Fiche sujet et candidature ----------
  const fiche = (s) => `<dl class="summary">
      <div><dt>${t('Encadrant')}</dt><dd>${esc(T(s.ens).nom)} · ${esc(T(s.ens).domaine)} · ${t('bureau {bureau}', { bureau: T(s.ens).bureau })}</dd></div>
      <div><dt>${t('Description')}</dt><dd>${esc(s.desc)}</dd></div>
      <div><dt>${t('Problématique')}</dt><dd>${esc(s.prob)}</dd></div>
      <div><dt>${t('Résultats attendus')}</dt><dd><ul>${s.obj.map((o) => `<li>${esc(o)}</li>`).join('')}</ul></dd></div>
      <div><dt>${t('Technologies')}</dt><dd>${esc(s.tech.join(', '))}</dd></div>
      <div><dt>${t('Compétences souhaitées')}</dt><dd>${esc(s.comp)}</dd></div>
      <div><dt>${t('Conditions')}</dt><dd>${esc(s.cond)}</dd></div>
      <div><dt>${t('Places')}</dt><dd>${t('{libres} sur {total}', { libres: s.cap - s.pris, total: s.cap })} · ${tp(s.cand, '{n} candidature reçue', '{n} candidatures reçues')}</dd></div>
    </dl>`;

  page({
    path: '/etudiant/sujets/:ref',
    example: '/etudiant/sujets/PFE-2026-017',
    role: 'etudiant',
    nav: '/etudiant/sujets',
    title: 'Fiche sujet et candidature',
    states: [
      ['ok', 'Chargé'],
      ['chargement', 'Chargement'],
      ['erreur', 'Erreur de saisie'],
      ['refus', 'Règle bloquante'],
      ['envoi', 'Envoi'],
      ['succes', 'Succès'],
      ['echec', 'Échec'],
    ],
    head: ({ params }) => {
      const s = DB.sujet(params.ref) || DB.sujet('PFE-2026-042');
      return head({ crumbs: [[t('Sujets'), '#/etudiant/sujets'], [ref(s.ref)]], title: s.titre });
    },
    loading: () => loading(t('Chargement du sujet'), 'form', 5),
    fail: () => ({
      text: t(
        "Le sujet n'a pas pu être chargé. Si vous veniez d'envoyer une candidature, vérifiez dans « Mes candidatures » qu'elle est bien enregistrée avant de recommencer.",
      ),
      keep: `<a href="#/etudiant/candidatures">${t('Voir mes candidatures')}</a>`,
    }),
    body: ({ state, params }) => {
      const s = { ...DB.sujet('PFE-2026-042'), ...(DB.sujet(params.ref) || {}) }; // détails de 042 en repli pour les sujets sans fiche fictive
      if (state === 'succes')
        return `${banner('ok', t('Candidature envoyée'), t('Votre candidature au sujet {ref} est enregistrée', { ref: ref(s.ref) }), `<p>${t('{nom} a reçu votre message. Vous serez prévenue par courriel de sa décision.', { nom: esc(T(s.ens).nom) })} ${tp(0, 'Il vous reste {n} candidature possible sur {max}.', 'Il vous reste {n} candidatures possibles sur {max}.', { max: 3 })}</p>`)}
        <div class="row">${btn(t('Voir mes candidatures'), { href: '#/etudiant/candidatures' })}<a href="#/etudiant/sujets">${t('Revenir aux sujets')}</a></div>`;
      // Le message de l'étudiante est une saisie : il reste dans la langue où elle l'a écrit
      const long =
        "J'ai monté un réseau de capteurs MQTT pour mon projet de 2CS et suivi le module de sécurité des réseaux. ".repeat(
          12,
        );
      const err = state === 'erreur';
      const form =
        state === 'refus'
          ? `<div class="inline-error" role="alert"><b>${t('Vous ne pouvez pas candidater à ce sujet')}</b>${t("Vous avez déjà {n} candidatures en attente, le maximum fixé par l'école. Retirez-en une pour candidater ici.", { n: 3 })}</div>
           <div class="row" style="margin-top:16px">${btn(t('Gérer mes candidatures'), { kind: 'secondary', href: '#/etudiant/candidatures' })}</div>`
          : `<form novalidate>
            ${
              err
                ? errSummary([
                    [
                      'c-msg',
                      t('Le message doit faire {max} caractères au maximum', { max: nombre(800) }),
                    ],
                    ['c-ok', t('Confirmez que vous avez lu les conditions du sujet')],
                  ])
                : ''
            }
            ${field({
              id: 'c-msg',
              label: t("Message à l'encadrant"),
              hint: t(
                'Facultatif. Pourquoi ce sujet, et ce que vous avez déjà fait de proche. {max} caractères au maximum.',
                { max: nombre(800) },
              ),
              err: err
                ? t('le message doit faire {max} caractères au maximum', { max: nombre(800) })
                : '',
              html: `<textarea class="textarea" rows="6" %A ${state === 'envoi' ? 'disabled' : ''}>${err ? long : "J'ai monté un réseau de capteurs MQTT pour mon projet de 2CS et suivi le module de sécurité des réseaux."}</textarea><span class="count-line">${t('{n} caractères sur {max}', { n: nombre(err ? 1230 : 104), max: nombre(800) })}</span>`,
            })}
            <fieldset class="field ${err ? 'has-error' : ''}"><legend>${t('Conditions')}</legend>${err ? `<span class="err-msg" id="c-ok-e">${t('Erreur : {message}', { message: t('confirmez que vous avez lu les conditions') })}</span>` : ''}
              <label class="check"><input type="checkbox" id="c-ok" ${err ? 'aria-invalid="true" aria-describedby="c-ok-e"' : 'checked'} ${state === 'envoi' ? 'disabled' : ''}><span>${t("J'ai lu les conditions du sujet : {conditions}", { conditions: esc(s.cond.replace(/\.$/, '')) })}</span></label></fieldset>
            <div class="form-actions">
              ${
                state === 'envoi'
                  ? `<button class="btn btn-primary" disabled aria-busy="true"><span class="spin" aria-hidden="true"></span>${t('Envoi de la candidature')}</button>`
                  : btn(t('Envoyer ma candidature'), {
                      go: 'succes',
                      pending: t('Envoi de la candidature'),
                      submit: true,
                    })
              }
              <span class="why">${t("Candidature {n} sur {max} · vous pourrez la retirer jusqu'au {date}", { n: 3, max: 3, date: jourCourt('2026-03-15') })}</span>
            </div></form>`;
      return `<div class="cols-2-1"><div>${fiche(s)}</div>
        <div class="panel"><h2>${t('Candidater')}</h2>${form}</div></div>`;
    },
  });

  // ---------- Mes candidatures ----------
  const candRow = (c, withdrawn) => {
    const s = DB.sujet(c.ref);
    const status =
      withdrawn && c.ref === 'PFE-2026-051'
        ? off(t('Retirée le {date}', { date: jourCourt('2026-06-11') }))
        : {
            attente: tag('warn', t('En attente')),
            acceptee: st(t('Acceptée')),
            refusee: off(t('Refusée le {date}', { date: jour(c.le || '2026-03-01') })),
          }[c.statut];
    const action =
      c.statut === 'attente' && !(withdrawn && c.ref === 'PFE-2026-051')
        ? linkBtn(t('Retirer'), { go: 'confirmation', sm: true })
        : '';
    return `<tr><td><a href="#/etudiant/sujets/${c.ref}">${esc(s.titre)}</a>${ref(c.ref)}</td><td>${esc(T(s.ens).court)}</td><td>${jour(c.date)}</td><td>${status}</td><td>${action}</td></tr>`;
  };
  page({
    path: '/etudiant/candidatures',
    role: 'etudiant',
    nav: '/etudiant/candidatures',
    title: 'Mes candidatures',
    states: [
      ['ok', 'Chargé'],
      ['chargement', 'Chargement'],
      ['vide', 'Vide'],
      ['confirmation', 'Confirmer le retrait'],
      ['succes', 'Retrait effectué'],
      ['echec', 'Échec'],
    ],
    head: () =>
      head({
        title: t('Mes candidatures'),
        lead: t(
          "Trois candidatures en attente au maximum. Dès qu'un encadrant vous affecte, vos autres candidatures sont retirées automatiquement.",
        ),
      }),
    loading: () => loading(t('Chargement de vos candidatures'), 'table', 3),
    fail: () => ({
      text: t(
        "Vos candidatures n'ont pas pu être affichées. Elles restent enregistrées et les encadrants y ont toujours accès.",
      ),
    }),
    body: ({ state }) => {
      if (state === 'vide')
        return empty({
          title: t("Vous n'avez envoyé aucune candidature"),
          text: t("Les candidatures sont ouvertes jusqu'au {date} à 23:59.", {
            date: jourCourt('2026-03-15'),
          }),
          actions: btn(t('Parcourir les sujets'), { href: '#/etudiant/sujets' }),
        });
      const done = state === 'succes';
      return `${done ? banner('ok', t('Candidature retirée'), t('Votre candidature au sujet {ref} est retirée', { ref: 'PFE-2026-051' }), `<p>${t('{nom} est prévenue. Vous pouvez candidater à un autre sujet :', { nom: 'Dr Haddad' })} ${tp(2, 'il vous reste {n} candidature possible sur {max}.', 'il vous reste {n} candidatures possibles sur {max}.', { max: 3 })}</p>`) : ''}
        <div class="table-wrap"><table class="table"><thead><tr><th>${t('Sujet')}</th><th>${t('Encadrant')}</th><th>${t('Envoyée le')}</th><th>${t('Statut')}</th><th><span class="vh">${t('Action')}</span></th></tr></thead>
        <tbody>${DB.MES_CAND.map((c) => candRow(c, done)).join('')}</tbody></table></div>
        ${
          state === 'confirmation'
            ? dialog({
                title: t('Retirer votre candidature au sujet {ref}', { ref: ref('PFE-2026-051') }),
                body: `<p class="t2">${t("{nom} ne verra plus votre candidature. Vous pourrez candidater de nouveau à ce sujet tant qu'il reste des places et que les candidatures sont ouvertes.", { nom: 'Dr Haddad' })}</p>`,
                actions: `${btn(t('Retirer la candidature'), { kind: 'danger', go: 'succes', pending: t('Retrait en cours') })}${linkBtn(t('Annuler'), { go: 'default', close: true })}`,
              })
            : ''
        }`;
    },
  });

  // ---------- Mon PFE : dossier, dépôts, soutenance ----------
  const versions = () => `<table class="table"><caption>${t('Versions du mémoire')}</caption>
    <thead><tr><th>${t('Fichier')}</th><th>${t('Déposé le')}</th><th class="num">${t('Taille')}</th></tr></thead><tbody>
    <tr><td><a href="#/etudiant/pfe">memoire_cherif_v2.pdf</a><span class="ref">${t('Version en vigueur')}</span></td><td>${dateHeure('2026-06-02T14:32+01:00')}</td><td class="num">${mo(4.8)}</td></tr>
    <tr><td><a href="#/etudiant/pfe">memoire_cherif_v1.pdf</a><span class="ref">${t('Remplacée')}</span></td><td>${dateHeure('2026-05-30T18:05+01:00')}</td><td class="num">${mo(4.6)}</td></tr></tbody></table>`;

  page({
    path: '/etudiant/pfe',
    role: 'etudiant',
    nav: '/etudiant/pfe',
    title: 'Mon PFE · dossier et dépôts',
    states: [
      ['ok', 'Chargé'],
      ['chargement', 'Chargement'],
      ['bloque', 'Pas encore possible'],
      ['envoi', 'Dépôt en cours'],
      ['erreur', 'Fichier refusé'],
      ['echec', 'Échec du dépôt'],
      ['succes', 'Dossier complet'],
      ['programmee', 'Soutenance programmée'],
      ['archive', 'Rapport déposé'],
    ],
    head: () =>
      head({
        crumbs: [[t('Mon PFE'), '#/etudiant/pfe'], [ref('PFE-2026-042')]],
        title: t('Dossier du PFE'),
        lead: esc(DB.sujet('PFE-2026-042').titre),
      }),
    loading: () =>
      `<div class="loading-note" role="status"><span class="spin" aria-hidden="true"></span>${t('Chargement du dossier')}</div>${UI.skel('folder')}`,
    body: ({ state }) => {
      const qui = (nom, date, extra) => [nom, jourCourt(date), extra].filter(Boolean).join(' · ');
      const v2 = t('version {n}', { n: 2 });
      const auto =
        state === 'bloque'
          ? [
              t('Autorisation de soutenance'),
              t('À déposer par {nom}', { nom: 'Pr Benali' }),
              tag('warn', t('En attente')),
            ]
          : [
              t('Autorisation de soutenance'),
              qui('Pr Benali', '2026-05-28'),
              st(t('Déposée')),
              '#/etudiant/pfe',
            ];
      const mem =
        state === 'bloque'
          ? [t('Mémoire final'), t("Après l'autorisation"), off(t('Pas encore possible'))]
          : [
              t('Mémoire final'),
              qui('Amina Cherif', '2026-06-02', v2),
              st(t('Déposé')),
              '#/etudiant/pfe',
            ];
      const complete = ['succes', 'programmee', 'archive'].includes(state);
      const plag =
        state === 'bloque'
          ? [t('Rapport de plagiat'), t("Après l'autorisation"), off(t('Pas encore possible'))]
          : complete
            ? [
                t('Rapport de plagiat'),
                qui('Amina Cherif', '2026-06-11'),
                st(t('Déposé')),
                '#/etudiant/pfe',
              ]
            : [
                t('Rapport de plagiat'),
                t('À déposer par {nom}', { nom: 'Amina Cherif' }),
                tag('error', t('Manquant')),
              ];
      const pieces = [auto, mem, plag];
      if (state === 'archive')
        pieces.push([
          t('Rapport de soutenance'),
          qui(t('Dr Aït, président'), '2026-06-19'),
          st(t('Déposé')),
          '#/etudiant/pfe',
        ]);
      const fold = folder({
        cote: 'PFE-2026-042',
        nom: ME.nom,
        meta: '3CS · SIL · 2025-2026',
        pieces,
        archived: state === 'archive',
        stamp: state === 'archive' ? t('Archivé le {date}', { date: jourCourt('2026-06-22') }) : '',
      });
      const nPieces = (n) => t('{n} pièces sur {total}', { n, total: 3 });

      let right;
      if (state === 'bloque')
        right = `<p class="b">${tp(0, '{n} pièce sur {total}', '{n} pièces sur {total}', { total: 3 })}</p><p class="t2" style="margin:4px 0 16px">${t("Vous pourrez déposer votre mémoire et le rapport de plagiat quand {nom} aura déposé l'autorisation de soutenance. Vous serez prévenue par courriel.", { nom: 'Pr Benali' })}</p>`;
      else if (state === 'succes')
        right = banner(
          'ok',
          t('Dépôt enregistré'),
          t('Votre dossier est complet'),
          `<p>${t("Le rapport de plagiat est déposé. La scolarité peut maintenant programmer votre soutenance ; vous recevrez la date, l'heure, la salle et la composition du jury par courriel.")}</p>`,
        );
      else if (state === 'programmee')
        right = `<div class="banner" role="region" aria-label="${t('Soutenance')}"><div class="banner-h">${t('Soutenance programmée')}</div><div class="banner-b"><h2>${maj(jourSemaine('2026-06-19', true))}, 09:00 – 10:00</h2>
          <dl class="summary" style="margin-top:12px"><div><dt>${t('Salle')}</dt><dd>${t('{salle}, bâtiment {batiment}', { salle: 'B12', batiment: 'B, 1er étage' })}</dd></div><div><dt>${t('Président')}</dt><dd>Dr Mourad Aït</dd></div><div><dt>${t('Examinateur')}</dt><dd>Dr Houda Djebbar</dd></div><div><dt>${t('Encadrant')}</dt><dd>Pr Karim Benali</dd></div></dl>
          <p class="small muted" style="margin-top:12px">${t('Programmée le {date} par la scolarité. Une modification vous sera signalée par courriel.', { date: jourCourt('2026-06-10') })}</p></div></div>`;
      else if (state === 'archive')
        right = `<p class="b">${t('Soutenance réalisée le {date}', { date: jour('2026-06-19') })}</p><p class="t2" style="margin:4px 0 16px">${t('Le rapport du jury est déposé et votre dossier est archivé. Les pièces restent consultables mais ne peuvent plus être remplacées.')}</p><div class="row">${btn(t('Télécharger le rapport de soutenance'), { kind: 'secondary', href: '#/etudiant/pfe' })}</div>`;
      else
        right = `<p class="b">${nPieces(2)}</p><p class="t2" style="margin:4px 0 0">${t('La soutenance pourra être programmée quand vous aurez déposé le rapport de plagiat.')}</p>`;

      // Formulaire de dépôt du rapport de plagiat
      let upload = '';
      if (['ok', 'envoi', 'erreur', 'echec'].includes(state)) {
        const err = state === 'erreur';
        upload = `<div class="panel"><h2>${t('Déposer le rapport de plagiat')}</h2>
          ${state === 'echec' ? `<div class="inline-error" role="alert" style="margin-bottom:24px"><b>${t("Le dépôt n'a pas abouti")}</b>${t("La connexion a été interrompue à {pourcent}. Le fichier n'est pas enregistré : choisissez-le de nouveau et recommencez.", { pourcent: pourcent(62) })} ${t('Incident {code}.', { code: '<span class="ref">UPL-502</span>' })}</div>` : ''}
          ${err ? errSummary([['u-plag', t('Le fichier doit être un PDF de {taille} au maximum', { taille: mo(10) })]]) : ''}
          <form novalidate>
          ${
            state === 'envoi'
              ? `<p class="b">plagiat_cherif.pdf · ${mo(0.6)}</p><div class="progress" role="progressbar" aria-label="${t('Dépôt du rapport de plagiat')}" aria-valuenow="62" aria-valuemin="0" aria-valuemax="100"><span style="width:62%"></span></div><p class="small muted">${t('{pourcent} · ne fermez pas la page', { pourcent: pourcent(62) })}</p><div class="row" style="margin-top:16px">${linkBtn(t('Annuler le dépôt'), { go: 'default' })}</div>`
              : `${field({ id: 'u-plag', label: t('Rapport de plagiat'), hint: t("Le rapport produit par le logiciel de l'école (Compilatio). PDF, {taille} au maximum.", { taille: mo(10) }), err: err ? t("{fichier} n'est pas un PDF. Exportez-le en PDF puis déposez-le de nouveau", { fichier: 'rapport_plagiat.docx' }) : '', html: `<input type="file" class="file-input" accept="application/pdf" %A>` })}
             <div class="row" style="margin-top:8px">${btn(t('Déposer le rapport'), { go: 'envoi', then: 'succes', submit: true })}</div>`
          }
          </form></div>`;
      }
      const memForm =
        state === 'ok'
          ? `<div class="panel"><h2>${t('Remplacer le mémoire')}</h2>${field({ id: 'u-mem', label: t('Mémoire final'), hint: t("PDF, {taille} au maximum. Il remplacera la version {n} déposée le {date}. Le remplacement n'est plus possible une fois la soutenance programmée.", { taille: mo(20), n: 2, date: jourCourt('2026-06-02') }), html: '<input type="file" class="file-input" accept="application/pdf" %A>' })}<div class="row" style="margin-top:8px">${btn(t('Remplacer le mémoire'), { kind: 'secondary', go: 'envoi' })}</div></div>`
          : '';

      return `<div class="stack-lg">
        ${steps(state === 'archive' ? 7 : state === 'programmee' ? 5 : complete ? 5 : 4, { 1: jourCourt('2026-02-12'), 2: t('Acceptée'), 3: jourCourt('2026-03-03'), 4: complete ? nPieces(3) : state === 'bloque' ? tp(0, '{n} pièce sur {total}', '{n} pièces sur {total}', { total: 3 }) : nPieces(2), 5: state === 'programmee' || state === 'archive' ? jourCourt('2026-06-19') : t('À programmer'), 6: state === 'archive' ? t('Déposé') : '' })}
        <div class="cols">${fold}<div style="padding-top:28px">${right}</div></div>
        ${upload || memForm ? `<div class="cols">${upload}${memForm}</div>` : ''}
        ${state !== 'bloque' ? versions() : ''}
      </div>`;
    },
  });
})();
