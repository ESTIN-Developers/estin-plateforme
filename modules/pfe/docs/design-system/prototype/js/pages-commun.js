// Écrans communs : plan du prototype, connexion, erreurs d'accès.
(() => {
  const { page, esc, ref, btn, head, banner, errSummary, field, failure, empty, PAGES } = UI;
  const { t, tp } = I18N;

  page({
    path: '/',
    title: 'Plan du prototype',
    hidden: true,
    head: () =>
      head({
        title: t('Gestion des PFE · plan des écrans'),
        lead: t(
          "Chaque écran existe dans ses états : chargement, chargé, vide, erreur de saisie ou de règle, échec du serveur, succès après action. Changez d'état avec la barre du bas.",
        ),
      }),
    body: () => {
      const col = (role, title, who) => {
        const list = PAGES.filter((p) => !p.hidden && (p.role || 'commun') === role);
        return `<div><h2>${title}</h2><p class="who">${who}</p><ol>${list.map((p) => `<li><a href="#${esc(p.example || p.path)}">${esc(t(p.title))}</a><span class="st">${(p.states || [['ok', 'Chargé']]).map((s) => esc(t(s[1]))).join(' · ')}</span></li>`).join('')}</ol></div>`;
      };
      return `<div class="plan">
        ${col('etudiant', t('Étudiante'), t('Amina Cherif, 3CS · SIL'))}
        ${col('enseignant', t('Enseignant'), t('Pr Karim Benali, intelligence artificielle'))}
        ${col('admin', t('Administration'), t('Mme Farida Mansouri, scolarité'))}
      </div>
      <div class="plan" style="margin-top:48px">${col('commun', t('Commun'), t("Avant la connexion et erreurs d'accès"))}</div>`;
    },
  });

  // ---------- Connexion ----------
  const logo = () =>
    `<img class="login-logo" src="../logos/pfe-logo.svg" alt="${t("PFE, plateforme de gestion des projets de fin d'études")}">`;
  page({
    path: '/connexion',
    title: 'Connexion',
    bare: true,
    states: [
      ['ok', 'Chargé'],
      ['chargement', 'Connexion en cours'],
      ['erreur', 'Erreur'],
      ['google', 'Refus Google'],
      ['bloque', 'Compte bloqué'],
      ['session', 'Session expirée'],
      ['echec', 'Échec'],
    ],
    body: ({ state }) => {
      const err = state === 'erreur';
      const busy = state === 'chargement';
      const top =
        {
          erreur: errSummary([
            [
              'l-mail',
              `${t("L'adresse ou le mot de passe ne correspond à aucun compte.")} ${tp(3, 'Il vous reste {n} essai', 'Il vous reste {n} essais')}`,
            ],
          ]),
          // Retour de Google : compte de l'école inconnu de la plateforme (jamais créé), ou compte hors estin.dz
          google: `<div class="error-summary" role="alert" tabindex="-1" data-autofocus><h2>${t('Il y a un problème')}</h2><ul><li>${t('Aucun compte de la plateforme ne correspond à {email}. Les comptes viennent des listes de la scolarité : adressez-vous à elle si vous devriez en avoir un', { email: 'm.nouveau@estin.dz' })}</li></ul></div>`,
          bloque: `<div class="inline-error" style="margin-bottom:32px" role="alert"><b>${tp(15, 'Compte bloqué pendant {n} minute', 'Compte bloqué pendant {n} minutes')}</b>${t('Cinq essais ont échoué pour {email}. Vous pourrez réessayer à {heure}, ou réinitialiser votre mot de passe dès maintenant.', { email: 'a.cherif@estin.dz', heure: '14:47' })}</div>`,
          session: banner(
            '',
            t('Information'),
            t('Votre session a expiré'),
            `<p>${t('Pour protéger les dossiers, la plateforme vous déconnecte après 30 minutes sans activité. Reconnectez-vous pour reprendre où vous en étiez.')}</p>`,
          ),
          echec: failure({
            title: t('La connexion est impossible pour le moment'),
            text: t(
              "Le serveur d'authentification de l'école ne répond pas. Vos identifiants n'ont pas été vérifiés.",
            ),
            code: 'AUTH-504',
          }),
        }[state] || '';
      if (state === 'echec')
        return `<div class="login-wrap"><div class="login-form">${logo()}${top}</div>${side()}</div>`;
      return `<div class="login-wrap">
        <form class="login-form" novalidate>
          ${logo()}
          <h1 class="page-title" tabindex="-1">${t('Se connecter')}</h1>
          <p class="lead" style="margin-bottom:32px">${t("Avec le compte de l'école, le même que pour l'ENT.")}</p>
          ${top}
          ${field({ id: 'l-mail', label: t('Adresse électronique'), hint: t('Par exemple {email}', { email: 'a.cherif@estin.dz' }), err: err ? t("vérifiez l'adresse et le mot de passe") : '', html: `<input class="input" type="email" autocomplete="username" value="${err || state === 'bloque' || busy ? 'a.cherif@estin.dz' : ''}" ${busy || state === 'bloque' ? 'disabled' : ''} %A>` })}
          ${field({ id: 'l-pw', label: t('Mot de passe'), err, html: `<input class="input" type="password" autocomplete="current-password" ${busy ? 'value="motdepasse" disabled' : ''} ${state === 'bloque' ? 'disabled' : ''} %A>` })}
          <div class="row" style="margin-top:8px">
            ${
              busy
                ? `<button class="btn btn-primary" disabled aria-busy="true"><span class="spin" aria-hidden="true"></span>${t('Connexion en cours')}</button>`
                : btn(t('Se connecter'), {
                    disabled: state === 'bloque',
                    go: '#/etudiant',
                    pending: t('Connexion en cours'),
                    submit: true,
                  })
            }
            <a href="#/connexion">${t('Mot de passe oublié')}</a>
          </div>
          <div class="login-or" role="separator" aria-label="${t('ou')}"><span aria-hidden="true">${t('ou')}</span></div>
          ${btn(t('Se connecter avec Google'), { kind: 'secondary', disabled: busy, go: '#/etudiant', pending: t('Connexion en cours'), desc: 'l-google-h' })}
          <p class="hint" id="l-google-h" style="margin-top:8px">${t('Avec votre adresse @estin.dz uniquement')}</p>
        </form>${side()}</div>`;
    },
  });
  const side = () => `<aside class="login-side" aria-label="${t('Le parcours du PFE')}">
    <h2 class="item-title" style="margin-bottom:16px">${t('Le parcours du PFE sur la plateforme')}</h2>
    <ol>
      <li><span><b>${t('Les enseignants proposent leurs sujets')}</b>${t('Deux ou trois chacun, vérifiés par la scolarité avant publication')}</span></li>
      <li><span><b>${t('Les étudiants candidatent')}</b>${t("Jusqu'à trois sujets, avec un message pour l'encadrant")}</span></li>
      <li><span><b>${t("L'encadrant choisit")}</b>${t("L'affectation est enregistrée et l'étudiant prévenu")}</span></li>
      <li><span><b>${t('Le dossier se complète')}</b>${t('Autorisation de soutenance, mémoire final, rapport de plagiat')}</span></li>
      <li><span><b>${t('La soutenance est programmée')}</b>${t('Salle, créneau et jury de trois enseignants')}</span></li>
      <li><span><b>${t('Le rapport est déposé')}</b>${t('Le dossier est archivé')}</span></li>
    </ol></aside>`;

  // ---------- Erreurs d'accès ----------
  page({
    path: '/acces-refuse',
    title: 'Accès refusé',
    head: () => '',
    body: () =>
      `<div>${empty({ title: t("Vous n'avez pas accès à ce document"), text: t("Le mémoire {ref} n'est consultable que par l'étudiante concernée, son encadrant, les membres de son jury et la scolarité. Votre tentative est enregistrée dans le journal.", { ref: ref('PFE-2026-045') }), actions: `${btn(t('Revenir à mon espace'), { href: '#/etudiant' })}` })}</div>`,
  });
  page({
    path: '/introuvable',
    title: 'Page introuvable',
    body: () =>
      `<div>${empty({ title: t("Cette page n'existe pas"), text: t("L'adresse est peut-être incomplète, ou le dossier a été archivé. Vérifiez la cote PFE dans l'adresse."), actions: btn(t('Revenir au plan'), { href: '#/' }) })}</div>`,
  });
  page({
    path: '/aide',
    title: 'État du service',
    hidden: true,
    body: () => `<div>${head({ title: t('État du service') })}
      <table class="table" style="max-width:640px"><thead><tr><th>${t('Service')}</th><th>${t('État')}</th></tr></thead><tbody>
      <tr><td>${t('Connexion')}</td><td><span class="state">${t('En service')}</span></td></tr>
      <tr><td>${t('Dépôt de documents')}</td><td><span class="tag tag-error">${t('Interrompu depuis {heure}', { heure: '14:20' })}</span></td></tr>
      <tr><td>${t('Notifications par courriel')}</td><td><span class="state">${t('En service')}</span></td></tr></tbody></table></div>`,
  });
})();
