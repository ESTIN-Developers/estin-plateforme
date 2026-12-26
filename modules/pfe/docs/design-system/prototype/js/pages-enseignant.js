// Espace enseignant — Pr Karim Benali.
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
  } = UI;
  const { t, tp, jour, jourCourt, jourSemaine, nombre, mo, maj } = I18N;
  const MINE = DB.S.filter((s) => s.ens === 'KB');

  // ---------- Accueil ----------
  page({
    path: '/enseignant',
    role: 'enseignant',
    nav: '/enseignant',
    title: 'Accueil',
    states: [
      ['ok', 'Chargé'],
      ['chargement', 'Chargement'],
      ['vide', 'Début de campagne'],
      ['echec', 'Échec'],
    ],
    head: () =>
      head({
        title: t('Campagne PFE 2025-2026'),
        lead: `Pr Karim Benali · ${esc(T('KB').domaine.toLowerCase())} · ${tp(3, '{n} sujet', '{n} sujets')}, ${tp(3, '{n} étudiant encadré', '{n} étudiants encadrés')}`,
      }),
    loading: () => loading(t('Chargement de votre espace'), 'dash'),
    fail: () => ({
      text: t(
        "Votre espace n'a pas pu être chargé. Les candidatures reçues et vos dépôts sont enregistrés et ne sont pas perdus.",
      ),
    }),
    body: ({ state }) => {
      if (state === 'vide')
        return `${banner('', t('Important'), t('Proposez vos sujets avant le {date} à 23:59', { date: jourCourt('2026-02-04') }), `<p>${t('Chaque enseignant propose deux ou trois sujets. La scolarité les vérifie avant de les publier aux étudiants le {date}.', { date: jourCourt('2026-02-20') })}</p>`)}
        ${empty({ title: t("Vous n'avez proposé aucun sujet"), text: t('Un sujet peut être enregistré en brouillon et soumis plus tard. Il faut au moins deux sujets soumis avant la date limite.'), actions: btn(t('Proposer un sujet'), { href: '#/enseignant/sujets/nouveau' }) })}`;
      const prochaine = (date, salle, nom, role) =>
        `<li><b class="b">${maj(jourSemaine(date))}, ${I18N.heure(date)}</b> · ${esc(salle)}<span class="sub">${esc(nom)} · ${t(role)}</span></li>`;
      return `<div class="cols-2-1">
        <div class="panel"><h2>${t('À traiter')}</h2><ul class="pending-list">
          <li><a href="#/enseignant/candidatures">${t('{n} candidatures en attente sur {ref}', { n: 2, ref: 'PFE-2026-042' })}</a><span class="sub">${t('La plus ancienne du {date}', { date: jourCourt('2026-03-01') })} · ${tp(1, '{n} place restante', '{n} places restantes')}</span></li>
          <li><a href="#/enseignant/sujets/nouveau?s=modifier">${t('Modifier le sujet {ref}', { ref: 'PFE-2026-063' })}</a><span class="sub">${t('Demandé par la scolarité le {date}', { date: jourCourt('2026-02-12') })}</span></li>
          <li><a href="#/enseignant/encadres">${t("Déposer l'autorisation de soutenance de {nom}", { nom: 'Nadia Lounis' })}</a><span class="sub">${t('Sa soutenance ne peut pas être programmée sans elle')}</span></li>
          <li><a href="#/enseignant/jurys">${t('Déposer le rapport de la soutenance de {nom}', { nom: 'Yacine Mebarki' })}</a><span class="sub">${t('Vous présidiez le jury le {date}', { date: jourCourt('2026-06-18') })}</span></li>
        </ul></div>
        <div class="panel"><h2>${t('Mes prochaines soutenances')}</h2><ul class="pending-list">
          ${prochaine('2026-06-18T08:30+01:00', 'Salle B12', 'Rania Saadi', 'encadrant')}
          ${prochaine('2026-06-18T09:30+01:00', 'Salle B14', 'Yacine Mebarki', 'président')}
          ${prochaine('2026-06-19T14:00+01:00', 'Amphi C', 'Djamel Taleb', 'examinateur')}
        </ul><p style="margin-top:12px"><a href="#/enseignant/jurys">${t('Tous mes jurys')}</a></p></div>
      </div>`;
    },
  });

  // ---------- Mes sujets ----------
  page({
    path: '/enseignant/sujets',
    role: 'enseignant',
    nav: '/enseignant/sujets',
    title: 'Mes sujets',
    states: [
      ['ok', 'Chargé'],
      ['chargement', 'Chargement'],
      ['vide', 'Aucun sujet'],
      ['echec', 'Échec'],
    ],
    head: ({ state }) =>
      head({
        title: t('Mes sujets'),
        lead: t(
          'Deux ou trois sujets par enseignant. Seuls les sujets validés sont visibles des étudiants.',
        ),
        actions:
          state === 'ok'
            ? `${btn(t('Proposer un sujet'), { disabled: true, desc: 'quota' })}<span class="why" id="quota">${t('{n} sujets sur {max}, le maximum', { n: 3, max: 3 })}</span>`
            : state === 'vide'
              ? btn(t('Proposer un sujet'), { href: '#/enseignant/sujets/nouveau' })
              : '',
      }),
    loading: () => loading(t('Chargement de vos sujets'), 'list', 3),
    fail: () => ({
      text: t("Vos sujets n'ont pas pu être chargés. Aucune proposition n'est perdue."),
    }),
    body: ({ state }) => {
      if (state === 'vide')
        return empty({
          title: t("Vous n'avez proposé aucun sujet"),
          text: t('Date limite : {date} à 23:59. Il vous faut au moins deux sujets soumis.', {
            date: jour('2026-02-04'),
          }),
        });
      return `<ul class="catalogue">${MINE.map((s) => {
        const side =
          s.statut === 'modifier'
            ? `${statutSujet(s.statut)}${btn(t('Modifier le sujet'), { sm: true, href: '#/enseignant/sujets/nouveau?s=modifier' })}`
            : `${statutSujet(s.statut)}<span>${tp(s.pris, '{n} affecté sur {total}', '{n} affectés sur {total}', { total: s.cap })}</span><a href="#/enseignant/candidatures">${tp(s.cand, '{n} candidature', '{n} candidatures')}</a>`;
        return `<li>${ref(s.ref)}<div><h3>${esc(s.titre)}</h3><p class="meta">${esc(s.domaine)} · ${esc(s.tech.join(', '))}</p>
          ${s.remarque ? `<div class="inset ink" style="margin-top:12px"><b>${t('Remarque de la scolarité, {date}', { date: jourCourt('2026-02-12') })}</b>${esc(s.remarque)}</div>` : ''}</div>
          <div class="side">${side}</div></li>`;
      }).join('')}</ul>`;
    },
  });

  // ---------- Proposer / modifier un sujet ----------
  page({
    path: '/enseignant/sujets/nouveau',
    role: 'enseignant',
    nav: '/enseignant/sujets',
    title: 'Proposer ou modifier un sujet',
    states: [
      ['ok', 'Nouveau'],
      ['modifier', 'À modifier'],
      ['erreur', 'Erreurs de saisie'],
      ['envoi', 'Envoi'],
      ['brouillon', 'Brouillon enregistré'],
      ['succes', 'Soumis'],
      ['echec', 'Échec'],
    ],
    head: ({ state }) =>
      head({
        crumbs: [
          [t('Mes sujets'), '#/enseignant/sujets'],
          [state === 'modifier' ? ref('PFE-2026-063') : t('Nouveau sujet')],
        ],
        title: state === 'modifier' ? t('Modifier le sujet') : t('Proposer un sujet'),
        lead:
          state === 'modifier'
            ? ''
            : t(
                'Sujet {n} sur {max}. Tous les champs sont obligatoires sauf les conditions particulières.',
                { n: 3, max: 3 },
              ),
      }),
    fail: () => ({
      title: t("Le sujet n'a pas été soumis"),
      text: t(
        'Le serveur ne répond pas. Ce que vous avez saisi est conservé dans ce navigateur : revenez sur cette page pour le retrouver.',
      ),
      code: 'SUJ-503',
    }),
    body: ({ state }) => {
      if (state === 'succes')
        return `${banner('ok', t('Sujet soumis'), t('Le sujet {ref} est transmis à la scolarité', { ref: ref('PFE-2026-076') }), `<p>${t('Il apparaît avec le statut « Soumis » dans vos sujets. Vous serez prévenu par courriel de la décision : validation, demande de modifications ou refus motivé.')}</p>`)}<div class="row">${btn(t('Voir mes sujets'), { href: '#/enseignant/sujets' })}</div>`;
      const mod = state === 'modifier';
      const err = state === 'erreur';
      const busy = state === 'envoi';
      const s = DB.sujet('PFE-2026-063');
      // Les valeurs des champs sont la saisie de l'enseignant : elles restent dans la langue où il l'a écrite
      const v = (a, b = '') => (mod ? a : b);
      const dis = busy ? 'disabled' : '';
      return `${mod ? `<div class="banner warn" role="region" aria-label="${t('Modifications demandées')}"><div class="banner-h">${t('Modifications demandées par la scolarité, le {date}', { date: jourCourt('2026-02-12') })}</div><div class="banner-b"><p>${esc(s.remarque)}</p><p class="small muted">${t('{nom} · resoumettez avant le {date}', { nom: 'Mme Farida Mansouri', date: jourCourt('2026-02-19') })}</p></div></div>` : ''}
        ${state === 'brouillon' ? banner('ok', t('Brouillon enregistré'), t('Le brouillon est enregistré à {heure}', { heure: '15:04' }), `<p>${t("Il n'est pas encore transmis à la scolarité. Soumettez-le avant le {date} à 23:59.", { date: jourCourt('2026-02-04') })}</p>`) : ''}
        ${
          err
            ? errSummary([
                ['s-titre', t('Saisissez le titre du sujet')],
                [
                  's-prob',
                  t('La problématique doit faire au moins {min} caractères', { min: 200 }),
                ],
                ['s-cap', t("Choisissez le nombre d'étudiants")],
              ])
            : ''
        }
        <form novalidate class="panel" style="max-width:820px">
          ${field({ id: 's-titre', label: t('Titre'), hint: t('{max} caractères au maximum', { max: 120 }), err: err ? t('saisissez le titre du sujet') : '', html: `<input class="input" ${dis} value="${err ? '' : esc(v(s.titre, 'Classification des réclamations clients par apprentissage faiblement supervisé'))}" %A>` })}
          ${field({ id: 's-dom', label: t('Domaine'), html: `<select class="select input w-md" ${dis} %A><option>Intelligence artificielle</option><option>Données</option><option>Génie logiciel</option></select>` })}
          ${field({ id: 's-desc', label: t('Description'), hint: t('Le contexte, les données ou le matériel disponibles'), html: `<textarea class="textarea" ${dis} %A>${esc(v("L'assistant répond aux questions des étudiants sur le règlement des études (rattrapages, absences, PFE) à partir des textes officiels de l'école. Contrairement à PFE-2026-042, il ne traite aucune donnée personnelle et ne fait pas de détection.", 'Une entreprise de télécommunications fournit 40 000 réclamations écrites dont 2 % seulement sont étiquetées.'))}</textarea>` })}
          ${field({ id: 's-prob', label: t('Problématique'), hint: t('Le problème à résoudre, en quelques phrases. {min} caractères au minimum.', { min: 200 }), err: err ? t('la problématique doit faire au moins {min} caractères', { min: 200 }) : '', html: `<textarea class="textarea" ${dis} %A>${err ? 'Comment classer les réclamations ?' : esc(v("Les étudiants posent chaque année les mêmes questions au service de la scolarité. Un assistant peut-il répondre de façon fiable en citant l'article exact du règlement, et reconnaître quand il ne sait pas ?", "Comment entraîner un classifieur fiable avec très peu d'exemples étiquetés, et mesurer son erreur sur les catégories rares qui comptent le plus pour le service client ?"))}</textarea><span class="count-line">${err ? t('{n} caractères, {min} au minimum', { n: 34, min: 200 }) : tp(212, '{n} caractère', '{n} caractères')}</span>` })}
          ${field({ id: 's-obj', label: t('Objectifs et résultats attendus'), hint: t('Un résultat par ligne'), html: `<textarea class="textarea" ${dis} %A>${esc(v('Un index des articles du règlement 2025\nUn assistant qui cite ses sources\nUne évaluation sur 150 questions réelles de la scolarité', 'Un jeu de données nettoyé\nUne comparaison de trois méthodes\nUn service de classement en ligne'))}</textarea>` })}
          <div class="form-grid">
            ${field({ id: 's-tech', label: t('Technologies et outils'), hint: t('Séparés par des virgules'), html: `<input class="input" ${dis} value="${esc(v('Python, LangChain, PostgreSQL', 'Python, PyTorch, Snorkel'))}" %A>` })}
            ${field({ id: 's-cap', label: t("Nombre d'étudiants"), hint: t('1 ou 2 selon le règlement'), err: err ? t("choisissez le nombre d'étudiants") : '', html: `<select class="select input w-sm" ${dis} %A>${err ? `<option>${t('Choisir')}</option>` : ''}<option>${tp(1, '{n} étudiant', '{n} étudiants')}</option><option>${tp(2, '{n} étudiant', '{n} étudiants')}</option></select>` })}
          </div>
          ${field({ id: 's-comp', label: t('Compétences souhaitées'), html: `<input class="input" ${dis} value="${esc(v('Python, bases du traitement du langage', 'Python, apprentissage automatique'))}" %A>` })}
          ${field({ id: 's-cond', label: t('Conditions particulières (facultatif)'), hint: t('Convention, travail sur site, matériel'), html: `<input class="input" ${dis} value="" %A>` })}
          ${field({ id: 's-enc', label: t('Encadrant'), hint: t("Repris de la base de l'école"), html: '<input class="input w-md" value="Pr Karim Benali" disabled %A>' })}
          <div class="form-actions">
            ${busy ? `<button class="btn btn-primary" disabled aria-busy="true"><span class="spin" aria-hidden="true"></span>${t('Envoi à la scolarité')}</button>` : btn(mod ? t('Soumettre de nouveau') : t('Soumettre à la scolarité'), { go: 'succes', pending: t('Envoi à la scolarité'), submit: true })}
            ${btn(t('Enregistrer le brouillon'), { kind: 'secondary', go: 'brouillon', disabled: busy })}
            <a href="#/enseignant/sujets">${t('Annuler')}</a>
          </div>
        </form>`;
    },
  });

  // ---------- Candidatures ----------
  const status = (c) =>
    ({
      attente: tag('warn', t('En attente')),
      acceptee: st(t('Acceptée le {date}', { date: jourCourt(c.le || '2026-03-03') })),
      refusee: off(t('Refusée le {date}', { date: jourCourt(c.le || '2026-03-03') })),
      indispo: off(t('Pas disponible')),
    })[c.statut];
  page({
    path: '/enseignant/candidatures',
    role: 'enseignant',
    nav: '/enseignant/candidatures',
    title: 'Candidatures reçues',
    states: [
      ['ok', 'Chargé'],
      ['chargement', 'Chargement'],
      ['vide', 'Aucune candidature'],
      ['confirmation', 'Confirmer'],
      ['erreur', 'Affectation impossible'],
      ['succes', 'Étudiante affectée'],
      ['echec', 'Échec'],
    ],
    head: () =>
      head({
        title: t('Candidatures'),
        lead: t(
          "Accepter une candidature affecte l'étudiant au sujet. Ses autres candidatures sont alors retirées.",
        ),
      }),
    loading: () => loading(t('Chargement des candidatures'), 'list', 4),
    fail: () => ({
      text: t(
        "Les candidatures n'ont pas pu être chargées. Aucune décision n'a été enregistrée depuis votre dernière action.",
      ),
    }),
    body: ({ state }) => {
      const s = DB.sujet('PFE-2026-042');
      // Onglets nommés d'après le titre court du sujet, saisi par l'enseignant
      const tabs = `<ul class="tabs-list">${MINE.filter((x) => x.statut === 'valide')
        .map(
          (x, i) =>
            `<li><a href="#/enseignant/candidatures" ${i === 0 ? 'aria-current="true"' : ''}>${x.ref.slice(-3) === '042' ? 'Anomalies bancaires' : 'Recommandation de cours'} <span class="ref muted">${x.ref.slice(-3)}</span></a></li>`,
        )
        .join('')}<li><a href="#/enseignant/candidatures">${t('Étudiants affectés')}</a></li></ul>`;
      if (state === 'vide')
        return `${tabs}<div class="tab-panel">${empty({ title: t('Aucune candidature pour ce sujet'), text: t("Les candidatures sont ouvertes jusqu'au {date}. Vous serez prévenu par courriel à chaque nouvelle candidature.", { date: jourCourt('2026-03-15') }) })}</div>`;
      const done = state === 'succes';
      const list = DB.CAND_042.map((c) =>
        done && c.e === 'AC'
          ? { ...c, statut: 'acceptee', le: '2026-06-11' }
          : done && c.e === 'OB'
            ? { ...c, statut: 'refusee', le: '2026-06-11', auto: true }
            : c,
      );
      const placesLeft = done ? 0 : 1;
      const rows = list
        .map((c) => {
          const p = E(c.e);
          const err = state === 'erreur' && c.e === 'OB';
          let act = '';
          if (c.statut === 'attente' && !err)
            act = `${btn(t('Accepter'), { sm: true, go: c.e === 'OB' ? 'erreur' : 'confirmation' })}${linkBtn(t('Refuser'), { sm: true, go: 'confirmation' })}`;
          return `<li class="${done && c.e === 'AC' ? 'ok' : ''}"><div><span class="name">${esc(p.nom)}</span> <span class="small muted">3CS · ${p.spec} · ${p.groupe} · ${t('candidature du {date}', { date: jourCourt(c.date) })}</span>
          ${c.msg ? `<q>${esc(c.msg)}</q>` : ''}
          ${c.statut === 'indispo' ? `<span class="small muted" style="display:block;margin-top:4px">${t('Déjà affecté au sujet {ref}', { ref: `<span class="ref">${c.autre}</span>` })}</span>` : ''}
          ${c.auto ? `<span class="small muted" style="display:block;margin-top:4px">${t("Refus automatique : le sujet est complet. L'étudiant est prévenu.")}</span>` : ''}
          ${err ? `<div class="inline-error" role="alert" style="margin-top:12px"><b>${t('{nom} ne peut pas être affecté', { nom: 'Omar Belkacem' })}</b>${t("{nom} l'a affecté au sujet {ref} il y a {n} minutes. Sa candidature ici est retirée automatiquement.", { nom: 'Dr Touati', ref: '<span class="ref">PFE-2026-023</span>', n: 4 })}</div>` : ''}
          </div><div class="row">${err ? off(t('Pas disponible')) : c.statut === 'attente' ? tag('warn', t('En attente')) : status(c)}${act}</div></li>`;
        })
        .join('');
      return `${done ? banner('ok', t('Enregistré'), t('{nom} est affectée à votre sujet', { nom: 'Amina Cherif' }), `<p>${t('Elle a reçu un courriel. Le sujet est maintenant complet : la candidature restante a été refusée automatiquement et {nom} est prévenu.', { nom: 'Omar Belkacem' })}</p>`) : ''}
        ${tabs}<div class="tab-panel">
          <div class="table-tools"><div><p class="item-title">${ref(s.ref)} ${esc(s.titre)}</p><p class="t2" style="margin-top:4px">${tp(placesLeft, '{n} place restante sur {total}', '{n} places restantes sur {total}', { total: s.cap })} · ${tp(list.length, '{n} candidature', '{n} candidatures')}</p></div></div>
          <nav class="filters" aria-label="${t('Filtrer les candidatures')}"><a aria-current="true">${t('Toutes ({n})', { n: 5 })}</a><a href="#/enseignant/candidatures">${t('En attente ({n})', { n: done ? 0 : 2 })}</a><a href="#/enseignant/candidatures">${t('Acceptées ({n})', { n: done ? 2 : 1 })}</a><a href="#/enseignant/candidatures">${t('Refusées ({n})', { n: done ? 2 : 1 })}</a></nav>
          <ul class="applicants" style="margin-top:16px">${rows}</ul></div>
        ${
          state === 'confirmation'
            ? dialog({
                title: t('Affecter {nom} au sujet {ref}', {
                  nom: 'Amina Cherif',
                  ref: '<span class="ref">PFE-2026-042</span>',
                }),
                body: `<p class="t2">${t("C'est la dernière place. Le sujet sera complet : la candidature de {autre} sera refusée automatiquement et il sera prévenu. Les autres candidatures de {nom} seront retirées.", { autre: 'Omar Belkacem', nom: 'Amina Cherif' })}</p>
                 <p class="t2" style="margin-top:8px">${t('Une affectation ne peut être annulée que par la scolarité.')}</p>`,
                actions: `${btn(t('Affecter {nom}', { nom: 'Amina Cherif' }), { go: 'succes', pending: t('Enregistrement') })}${linkBtn(t('Annuler'), { go: 'default', close: true })}`,
              })
            : ''
        }`;
    },
  });

  // ---------- Étudiants encadrés et autorisation de soutenance ----------
  page({
    path: '/enseignant/encadres',
    role: 'enseignant',
    nav: '/enseignant/encadres',
    title: 'Étudiants encadrés et autorisations',
    states: [
      ['ok', 'Chargé'],
      ['chargement', 'Chargement'],
      ['vide', 'Aucun étudiant'],
      ['erreur', 'Erreur de saisie'],
      ['envoi', 'Dépôt en cours'],
      ['succes', 'Autorisation déposée'],
      ['echec', 'Échec'],
    ],
    head: () =>
      head({
        title: t('Étudiants encadrés'),
        lead: t(
          "Déposez l'autorisation de soutenance quand le travail est prêt à être présenté. L'étudiant pourra alors déposer son mémoire final et son rapport de plagiat.",
        ),
      }),
    loading: () => loading(t('Chargement de vos étudiants'), 'table', 3),
    fail: () => ({
      text: t(
        "La liste n'a pas pu être chargée. Les autorisations déjà déposées sont enregistrées.",
      ),
    }),
    body: ({ state }) => {
      if (state === 'vide')
        return empty({
          title: t("Aucun étudiant n'est encore affecté à vos sujets"),
          text: t('Les étudiants apparaîtront ici dès que vous aurez accepté une candidature.'),
          actions: btn(t('Voir les candidatures'), { href: '#/enseignant/candidatures' }),
        });
      const ok = state === 'succes';
      const err = state === 'erreur';
      const pieces = (n) => tp(n, '{n} pièce sur {total}', '{n} pièces sur {total}', { total: 3 });
      const deposee = (d) => st(t('Déposée le {date}', { date: jourCourt(d) }));
      const rows = [
        [
          'NLo',
          'PFE-2026-042',
          ok ? deposee('2026-06-11') : tag('warn', t('À déposer')),
          pieces(ok ? 1 : 0),
          ok ? t('Pas encore programmée') : t('Pas encore possible'),
        ],
        [
          'AC',
          'PFE-2026-042',
          deposee('2026-05-28'),
          `${pieces(2)} · ${tag('error', t('Plagiat manquant'))}`,
          t('Pas encore possible'),
        ],
        [
          'RS',
          'PFE-2026-045',
          deposee('2026-05-20'),
          pieces(3),
          t('Réalisée le {date}', { date: jourCourt('2026-06-18') }),
        ],
      ]
        .map(
          ([e, r, a, d, s]) =>
            `<tr><td>${esc(E(e).nom)}<span class="ref">${E(e).mat}</span></td><td>${ref(r)}</td><td>${a}</td><td>${d}</td><td>${s}</td></tr>`,
        )
        .join('');
      const form = ok
        ? ''
        : `<div class="panel" style="max-width:720px">
        <h2>${t('Autorisation de soutenance de {nom}', { nom: 'Nadia Lounis' })}</h2>
        ${
          err
            ? errSummary([
                ['a-file', t("Choisissez le fichier de l'autorisation")],
                ['a-cert', t('Cochez la case pour attester que le travail est prêt')],
              ])
            : ''
        }
        <form novalidate>
        ${
          state === 'envoi'
            ? `<p class="b">autorisation_lounis.pdf · ${mo(0.2)}</p><div class="progress" role="progressbar" aria-label="${t("Dépôt de l'autorisation")}" aria-valuenow="40" aria-valuemin="0" aria-valuemax="100"><span style="width:40%"></span></div><p class="small muted">${t('{pourcent} · ne fermez pas la page', { pourcent: I18N.pourcent(40) })}</p>`
            : `${field({ id: 'a-file', label: t('Autorisation signée'), hint: t("Le formulaire de l'école, signé et scanné. PDF, {taille} au maximum.", { taille: mo(5) }), err: err ? t("choisissez le fichier de l'autorisation") : '', html: '<input type="file" class="file-input" accept="application/pdf" %A>' })}
             <fieldset class="field ${err ? 'has-error' : ''}"><legend>${t('Attestation')}</legend>${err ? `<span class="err-msg" id="a-cert-e">${t('Erreur : {message}', { message: t('cochez la case pour attester que le travail est prêt') })}</span>` : ''}
             <label class="check"><input type="checkbox" id="a-cert" ${err ? 'aria-invalid="true" aria-describedby="a-cert-e"' : ''}><span>${t("J'atteste que le travail de {nom} est suffisamment avancé pour être soutenu", { nom: 'Nadia Lounis' })}</span></label></fieldset>
             <div class="form-actions">${btn(t("Déposer l'autorisation"), { go: 'envoi', then: 'succes', submit: true })}<span class="why">${t('{nom} sera prévenue par courriel', { nom: 'Nadia Lounis' })}</span></div>`
        }
        </form></div>`;
      return `${ok ? banner('ok', t('Autorisation déposée'), t("L'autorisation de soutenance de {nom} est enregistrée", { nom: 'Nadia Lounis' }), `<p>${t('Elle a été prévenue et peut maintenant déposer son mémoire final et son rapport de plagiat.')}</p>`) : ''}
        <div class="stack-lg"><div class="table-wrap"><table class="table"><thead><tr><th>${t('Étudiant')}</th><th>${t('Sujet')}</th><th>${t('Autorisation')}</th><th>${t('Dossier')}</th><th>${t('Soutenance')}</th></tr></thead><tbody>${rows}</tbody></table></div>${form}</div>`;
    },
  });

  // ---------- Mes jurys et rapport de soutenance ----------
  page({
    path: '/enseignant/jurys',
    role: 'enseignant',
    nav: '/enseignant/jurys',
    title: 'Mes jurys et rapports',
    states: [
      ['ok', 'Chargé'],
      ['chargement', 'Chargement'],
      ['vide', 'Aucun jury'],
      ['erreur', 'Fichier refusé'],
      ['envoi', 'Dépôt en cours'],
      ['succes', 'Rapport déposé'],
      ['echec', 'Échec'],
    ],
    head: () =>
      head({
        title: t('Mes jurys'),
        lead: t(
          'Les soutenances où vous siégez. Le président du jury dépose le rapport après la soutenance.',
        ),
      }),
    loading: () => loading(t('Chargement de vos jurys'), 'table', 4),
    fail: () => ({
      text: t(
        "Vos jurys n'ont pas pu être chargés. Si vous veniez de déposer un rapport, vérifiez son état avant de le déposer de nouveau.",
      ),
    }),
    body: ({ state }) => {
      if (state === 'vide')
        return empty({
          title: t("Vous n'êtes membre d'aucun jury pour l'instant"),
          text: t(
            "La scolarité vous préviendra par courriel dès qu'une soutenance vous sera attribuée, avec la date, la salle et votre rôle.",
          ),
        });
      const ok = state === 'succes';
      const err = state === 'erreur';
      const role = (s) =>
        s.jury[0] === 'KB'
          ? t('Président')
          : s.jury[2] === 'KB'
            ? t('Encadrant')
            : t('Examinateur');
      const etat = (s) =>
        s.id === 'S-0414'
          ? ok
            ? st(t('Rapport déposé'))
            : tag('warn', t('Rapport attendu'))
          : {
              rapport: st(t('Rapport déposé')),
              realisee: st(t('Réalisée')),
              programmee: tag('ink', t('Programmée')),
            }[s.statut];
      const mine = DB.SOUT.filter((s) => s.jury.includes('KB'));
      const extra = {
        id: 'S-0430',
        e: 'DT',
        ref: 'PFE-2026-034',
        h: '14:00 – 15:00',
        salle: 'Amphi C',
        jury: ['LM', 'KB', 'HD'],
        statut: 'programmee',
      };
      const rows = [...mine, extra]
        .map(
          (s) =>
            `<tr><td>${jourCourt(s.id === 'S-0430' ? '2026-06-19' : '2026-06-18')} · ${s.h}</td><td>${s.salle || DB.SALLES[s.col]}</td><td>${esc(E(s.e).nom)}<span class="ref">${s.ref}</span></td><td>${role(s)}</td><td>${s.jury.map((j) => T(j).court).join(', ')}</td><td>${etat(s)}</td></tr>`,
        )
        .join('');
      const form = ok
        ? ''
        : `<div class="panel" style="max-width:720px"><h2>${t('Rapport de la soutenance de {nom}', { nom: 'Yacine Mebarki' })}</h2>
        <p class="t2" style="margin-bottom:24px">${jourCourt('2026-06-18')}, 09:30, ${t('salle {nom}', { nom: 'B14' })} · ${ref('PFE-2026-051')} · ${t('vous présidiez le jury')}</p>
        ${err ? errSummary([['r-file', t('Le fichier dépasse {taille}', { taille: mo(10) })]]) : ''}
        <form novalidate>
        ${
          state === 'envoi'
            ? `<p class="b">rapport_mebarki.pdf · ${mo(1.1)}</p><div class="progress" role="progressbar" aria-label="${t('Dépôt du rapport')}" aria-valuenow="80" aria-valuemin="0" aria-valuemax="100"><span style="width:80%"></span></div><p class="small muted">${t('{pourcent} · ne fermez pas la page', { pourcent: I18N.pourcent(80) })}</p>`
            : `${field({ id: 'r-file', label: t('Rapport de soutenance signé'), hint: t("Selon le modèle de l'école : observations du jury, décision, note. PDF, {taille} au maximum.", { taille: mo(10) }), err: err ? t('{fichier} fait {taille}. Réduisez la résolution du scan à {ppp} ppp puis déposez-le de nouveau', { fichier: 'rapport_mebarki_scan.pdf', taille: mo(23), ppp: 200 }) : '', html: '<input type="file" class="file-input" accept="application/pdf" %A>' })}
             ${field({ id: 'r-dec', label: t('Décision du jury'), html: `<select class="select input w-md" %A><option>${t('Admis')}</option><option>${t('Admis avec corrections')}</option><option>${t('Ajourné')}</option></select>` })}
             <div class="form-actions">${btn(t('Déposer le rapport'), { go: 'envoi', then: 'succes', submit: true })}<span class="why">${t('Le dossier sera archivé par la scolarité')}</span></div>`
        }
        </form></div>`;
      return `${ok ? banner('ok', t('Rapport déposé'), t('Le rapport de la soutenance de {nom} est enregistré', { nom: 'Yacine Mebarki' }), `<p>${t("Déposé par vous le {date} à {heure}. L'étudiant, son encadrante et la scolarité peuvent le consulter.", { date: jourCourt('2026-06-11'), heure: '15:12' })}</p>`) : ''}
        <div class="stack-lg"><div class="table-wrap"><table class="table"><thead><tr><th>${t('Date')}</th><th>${t('Salle')}</th><th>${t('Étudiant')}</th><th>${t('Votre rôle')}</th><th>${t('Jury')}</th><th>${t('État')}</th></tr></thead><tbody>${rows}</tbody></table></div>${form}</div>`;
    },
  });
})();
