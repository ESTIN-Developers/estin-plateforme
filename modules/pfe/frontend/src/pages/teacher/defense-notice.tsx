import { Alert, Ref, keepRefs } from '../../ui';
import type { Defense } from '../../api';
import { JuryTable, decisionLabel, defenseWhen } from '../../components/defense-details';
import { PATHS } from '../../paths';

/** Soutenance d'un dossier encadré : date, salle, décision, puis le jury. */
export function DefenseNotice({ defense }: { defense: Defense }) {
  const title =
    defense.status === 'scheduled'
      ? `Soutenance programmée le ${defenseWhen(defense)}`
      : defense.status === 'report-filed'
        ? 'Rapport de soutenance déposé'
        : 'Dossier archivé';
  const decision = decisionLabel(defense);
  return (
    <>
      <Alert tone="info" title={title}>
        {defense.status !== 'scheduled' && <p>Soutenance du {defenseWhen(defense)}.</p>}
        <p>Salle&nbsp;: {keepRefs(defense.room.label ?? defense.room.id)}.</p>
        {decision && <p>Décision du jury&nbsp;: {decision}.</p>}
        {defense.remarks && <p>Observations&nbsp;: {keepRefs(defense.remarks)}</p>}
        <a href={PATHS.teacherDefense(defense.ref)}>
          Voir la soutenance <Ref>{defense.ref}</Ref>
        </a>
      </Alert>
      <JuryTable jury={defense.jury} />
    </>
  );
}
