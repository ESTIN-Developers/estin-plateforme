import type { Assignment } from '../assignments/types';
import type { Internship, InternshipContent, InternshipStatus } from './types';

/** Pays de l'ESTIN ; un stage ailleurs demande un accord de partenariat (convention, art. 2). */
export const HOME_COUNTRY = 'DZ';

/** Codes ISO 3166-1 alpha-2 ; les noms viennent d'`Intl.DisplayNames`. */
const COUNTRY_CODES = (
  'DZ AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ ' +
  'BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO ' +
  'EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW ' +
  'GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY ' +
  'KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV ' +
  'MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY ' +
  'QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG ' +
  'TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'
).split(' ');

const regions = new Intl.DisplayNames(['fr'], { type: 'region' });
export const countryName = (code: string) => regions.of(code) ?? code;

const collator = new Intl.Collator('fr');
const homeFirst = (code: string) => (code === HOME_COUNTRY ? 0 : 1);

/** L'Algérie d'abord, puis les autres pays par ordre alphabétique. */
export const COUNTRY_OPTIONS = COUNTRY_CODES.map((value) => ({
  value,
  label: countryName(value),
})).sort((a, b) => homeFirst(a.value) - homeFirst(b.value) || collator.compare(a.label, b.label));

const longDay = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });

/** « 1 février 2027 », pour un jour `AAAA-MM-JJ`. */
export const formatLongDay = (day: string) => longDay.format(new Date(day));

export const periodText = (
  { startsOn, endsOn }: InternshipContent,
  format: (day: string) => string,
) => `Du ${format(startsOn)} au ${format(endsOn)}`;

/** Ajoute des mois comme l'API : le jour est ramené à la fin du mois visé. */
function addMonths(day: Date, months: number): Date {
  const result = new Date(day);
  result.setUTCMonth(result.getUTCMonth() + months);
  if (result.getUTCDate() !== day.getUTCDate()) result.setUTCDate(0);
  return result;
}

/** Mois entiers du stage, dernier jour compris (du 1er février au 31 mai : 4) ; au moins 1. */
export function durationInMonths(startsOn: string, endsOn: string): number {
  const start = new Date(startsOn);
  const dayAfter = new Date(endsOn);
  dayAfter.setUTCDate(dayAfter.getUTCDate() + 1);
  let months = 0;
  while (months < 12 && addMonths(start, months + 1) <= dayAfter) months += 1;
  return Math.max(months, 1);
}

/** Un seul stage par PFE (convention, art. 10) : une déclaration refusée ou retirée ne compte pas. */
export const isOpen = (status: InternshipStatus) => status === 'submitted' || status === 'approved';

/** L'affectation active de l'étudiant et la déclaration qui l'occupe déjà. */
export function declarationState(assignments: Assignment[], internships: Internship[]) {
  const assignment = assignments.find(({ status }) => status === 'active');
  const open =
    assignment &&
    internships.find(
      ({ assignmentId, status }) => assignmentId === assignment.id && isOpen(status),
    );
  return { assignment, open };
}
