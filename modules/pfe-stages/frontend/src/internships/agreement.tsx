import { Fragment, type ReactNode } from 'react';
import { SPECIALTY_LABELS } from '../subjects/labels';
import css from './internships.module.css';
import { countryName, durationInMonths, formatLongDay } from './model';
import type { Internship } from './types';

/* Le texte est celui de la convention de stage de l'ESTIN : ne pas le reformuler ni le compléter. */
const ARTICLES = [
  "Article 1 – Objet. Le stage est effectué dans l'organisme d'accueil pour la réalisation du projet de fin d'études ; l'étudiant prépare un mémoire lié à ce projet.",
  "Article 2 – Accord de partenariat. Un stage dans un établissement étranger exige un accord de partenariat signé au préalable entre l'ESTIN-Béjaïa et l'organisme ; sans cet accord, le stage n'est pas validé.",
  "Article 3 – Finalité. Le stage permet à l'étudiant d'appliquer ses connaissances en réalisant un projet informatique complexe qui répond à un besoin concret de l'organisme.",
  "Article 4 – Statut. L'étudiant reste étudiant de l'ESTIN-Béjaïa pendant toute la durée du stage.",
  "Article 5 – Encadrement. Double encadrement : un encadrant académique désigné par l'ESTIN-Béjaïa, chargé du suivi pédagogique, et un co-encadrant désigné par l'organisme, chargé du suivi quotidien.",
  "Article 6 – Règlement. L'étudiant respecte le règlement intérieur de l'organisme (discipline, horaires, sécurité, confidentialité).",
  "Article 7 – Protection sociale. En Algérie, l'étudiant reste couvert par la sécurité sociale étudiante ; à l'étranger, il souscrit une assurance complémentaire.",
  "Article 8 – Avantages. L'organisme peut accorder des avantages en nature ou une indemnité ; à l'étranger, il prend en charge les frais de séjour.",
  "Article 9 – Résultats et confidentialité. Les résultats appartiennent conjointement à l'ESTIN-Béjaïa et à l'organisme ; le rapport peut rester confidentiel mais demeure accessible aux enseignants de l'ESTIN pour l'évaluation.",
  "Article 10 – Engagement. L'étudiant s'engage à effectuer tout le stage ; un abandon pour un autre stage interdit de soutenir un nouveau PFE la même année universitaire.",
];

const SIGNATURES = [
  "Pour l'ESTIN-Béjaïa",
  'Encadrant',
  'Co-encadrant',
  "Pour l'organisme d'accueil",
];

/** Ligne à remplir à la main. */
const blank = (
  <span className={css.blank}>
    <span className="ds-visually-hidden">à remplir à la main</span>
  </span>
);

function Party({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <p className={css.partyTitle}>{title}</p>
      {children}
    </section>
  );
}

/**
 * Convention de stage remplie avec une déclaration validée, à imprimer en trois originaux. Ce que
 * le module ne détient pas, ou que les documents de l'ESTIN ne tranchent pas (matricule, sécurité
 * sociale, niveau d'études…), reste une ligne à remplir à la main.
 */
export function Agreement({
  internship,
  student,
  supervisor,
}: {
  internship: Internship;
  /** Noms ; absents tant que le référentiel ne les a pas donnés. */
  student: string | undefined;
  supervisor: string | undefined;
}) {
  const {
    academicYear,
    specialty,
    organizationPhone,
    organizationEmail,
    coSupervisorPosition,
    startsOn,
    endsOn,
  } = internship;
  const rows: [string, ReactNode][] = [
    ['Nom et prénom', student ?? blank],
    ['Département', 'Département de la formation de 2nd cycle'],
    ["Niveau d'études", blank],
    ['Spécialité', specialty ? SPECIALTY_LABELS[specialty] : blank],
    ["N° d'inscription", blank],
    ['N° de sécurité sociale', blank],
    ['Téléphone', blank],
    ['E-mail', blank],
    ['Diplôme préparé', "Ingénieur d'État en informatique & Master"],
    ['Thème du stage', internship.topic],
    ['Encadrant (ESTIN-Béjaïa)', supervisor ?? blank],
    [
      "Encadrant (organisme d'accueil)",
      coSupervisorPosition
        ? `${internship.coSupervisorName} (${coSupervisorPosition})`
        : internship.coSupervisorName,
    ],
    ['Durée du stage', `${durationInMonths(startsOn, endsOn)} mois`],
    ['Date de début', formatLongDay(startsOn)],
    ['Date de fin', formatLongDay(endsOn)],
  ];

  return (
    <article className={css.agreement}>
      <header className={css.head}>
        <p>
          <strong>République Algérienne Démocratique et Populaire</strong>
        </p>
        <p>Ministère de l&apos;Enseignement Supérieur et de la Recherche Scientifique</p>
        <p>
          <strong>
            École supérieure en Sciences et Technologies de l&apos;Informatique et du Numérique
          </strong>
        </p>
        <div className={css.references}>
          <span>{`Réf. N° ........ ESTIN/${academicYear}`}</span>
          <span>{`Année universitaire ${academicYear}`}</span>
        </div>
        <h1>Convention de stage</h1>
      </header>

      <Party title="Entre">
        <p>
          <strong>
            École supérieure en Sciences et Technologies de l&apos;Informatique et du Numérique
          </strong>
        </p>
        <p>Adresse : campus d&apos;Amizour, route nationale 75, Amizour, Béjaïa, Algérie</p>
        <p>Représentée par : le directeur</p>
        <p>Téléphone : 034 82 49 16</p>
        <p>E-mail : contact@estin.dz</p>
      </Party>

      <Party title="Et">
        <p>
          <strong>{`Organisme d'accueil : ${internship.organizationName}`}</strong>
        </p>
        <p>{`Adresse : ${internship.organizationAddress}`}</p>
        <p>{`Pays : ${countryName(internship.organizationCountry)}`}</p>
        <p>{`Représenté par : ${internship.representativeName}`}</p>
        {organizationPhone && <p>{`Téléphone / fax : ${organizationPhone}`}</p>}
        {organizationEmail && <p>{`E-mail : ${organizationEmail}`}</p>}
      </Party>

      <section>
        <h2>Informations sur l&apos;étudiant</h2>
        <dl className={css.student}>
          {rows.map(([term, value]) => (
            <Fragment key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </Fragment>
          ))}
        </dl>
      </section>

      <section className={css.articles}>
        <h2>Il a été convenu et arrêté ce qui suit</h2>
        <ol>
          {ARTICLES.map((article) => (
            <li key={article}>{article}</li>
          ))}
        </ol>
      </section>

      <div className={css.closing}>
        <p>
          Établie en 3 exemplaires originaux (recto verso) : 1 pour l&apos;étudiant, 1 pour
          l&apos;organisme d&apos;accueil et 1 pour l&apos;ESTIN-Béjaïa.
        </p>
        <p>Fait à ........, le ........</p>
        <div className={css.signatures}>
          {SIGNATURES.map((signature) => (
            <p key={signature}>{signature}</p>
          ))}
        </div>
      </div>
    </article>
  );
}
