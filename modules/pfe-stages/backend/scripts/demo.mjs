// Jeu de démonstration : un PFE à chaque étape, joué par les services du module. Les règles, l'historique,
// le journal et les avis sont donc ceux de l'application. Personnes fictives du référentiel de P2.
//
//   node platform/core-data/mock/server.mjs --port 4011
//   pnpm nx build @estin/pfe-stages-backend
//   CORE_DATA_URL=http://localhost:4011 pnpm --filter @estin/pfe-stages-backend demo
import 'reflect-metadata';
import { Readable } from 'node:stream';
import { createHash } from 'node:crypto';
import { ApplicationsService } from '../dist/applications/applications.service.js';
import { AssignmentsService } from '../dist/assignments/assignments.service.js';
import { academicYearOf } from '../dist/common/academic-year.js';
import { PrismaService } from '../dist/database/prisma.service.js';
import { DefenseReportsService } from '../dist/defense-reports/defense-reports.service.js';
import { DefensesService } from '../dist/defenses/defenses.service.js';
import { SchedulingService } from '../dist/defenses/scheduling.service.js';
import { SlotsService } from '../dist/defenses/slots.service.js';
import { DocumentsService } from '../dist/documents/documents.service.js';
import { InternshipsService } from '../dist/internships/internships.service.js';
import { ReferenceData } from '../dist/reference/reference-data.js';
import { DocumentStorage } from '../dist/storage/document-storage.js';
import { SubjectsService } from '../dist/subjects/subjects.service.js';

const DAY = 24 * 60 * 60 * 1000;
const today = new Date();
const clock = { current: today, now: () => clock.current };

const prisma = new PrismaService();
const reference = new ReferenceData();
const storage = new DocumentStorage();
const subjects = new SubjectsService(prisma, reference, clock);
const applications = new ApplicationsService(prisma, reference, clock);
const assignments = new AssignmentsService(prisma, clock);
const documents = new DocumentsService(prisma, storage, clock);
const slots = new SlotsService(prisma, reference, clock);
const scheduling = new SchedulingService(prisma, reference, clock);
const defenses = new DefensesService(prisma, clock);
const reports = new DefenseReportsService(prisma, storage, clock);
const internships = new InternshipsService(prisma, reference, clock);

// La maquette du référentiel accepte tout jeton opaque.
const person = (id, role) => ({ personId: id, roles: [role], token: 'demo' });
const teacher = (n) => person(`ens-${String(n).padStart(4, '0')}`, 'teacher');
const student = (n) => person(`etu-${String(n).padStart(4, '0')}`, 'student');
const office = person('adm-0001', 'administration');

const MOTIVATION =
  'Ce sujet prolonge mon projet de deuxième année et je maîtrise déjà une partie des outils demandés.';

/** Minuit à Alger, `days` jours après aujourd'hui, plus une heure décimale : 9.5 → 9 h 30. */
function at(days, hour) {
  const day = new Date(today.getTime() + days * DAY).toISOString().slice(0, 10);
  return new Date(new Date(`${day}T00:00:00+01:00`).getTime() + hour * 60 * 60 * 1000);
}

const subject = (title, domain, specialties, technologies, more = {}) => ({
  title,
  domain,
  specialties,
  technologies,
  description: `${title} : étude de l’existant, conception d’une solution, réalisation d’un prototype et évaluation sur des données de test.`,
  problem:
    'Les outils actuels demandent beaucoup de travail manuel et leurs résultats se vérifient mal.',
  objectives: 'Un état de l’art, un prototype documenté et une évaluation chiffrée.',
  prerequisites: '',
  constraints: '',
  capacity: 1,
  ...more,
});

async function submitted(author, content) {
  const { id } = await subjects.create(author, content);
  return subjects.submit(author, id);
}

async function approved(author, content) {
  const { id } = await submitted(author, content);
  return subjects.decide(office, id, { decision: 'approval' });
}

async function assigned(author, candidate, content) {
  const { id: subjectId } = await approved(author, content);
  const { id: applicationId } = await applications.apply(candidate, {
    subjectId,
    motivation: MOTIVATION,
  });
  return assignments.accept(author, { applicationId });
}

/** Une page qui porte `text`, lisible par tout lecteur de PDF. */
function pdf(text) {
  const ascii = text
    .normalize('NFD')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/[()\\]/g, '');
  const stream = `BT /F1 16 Tf 72 760 Td (${ascii}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  const start = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.join('')}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

async function received(name, text) {
  const content = pdf(text);
  return {
    originalname: name,
    key: await storage.save(Readable.from([content])),
    size: content.length,
    sha256: createHash('sha256').update(content).digest('hex'),
  };
}

async function upload(assignment, ...types) {
  const names = {
    authorization: 'autorisation-de-soutenance.pdf',
    thesis: 'mémoire-de-fin-d’études.pdf',
    plagiarism_report: 'rapport-de-plagiat.pdf',
  };
  for (const type of types) {
    const by = type === 'authorization' ? assignment.supervisorId : assignment.studentId;
    const role = type === 'authorization' ? 'teacher' : 'student';
    const file = await received(names[type], `Document de demonstration : ${names[type]}`);
    await documents.upload(person(by, role), assignment.id, type, file);
  }
}
const uploadAll = (assignment) =>
  upload(assignment, 'authorization', 'thesis', 'plagiarism_report');

const openSlot = (roomId, startsAt, minutes = 90) =>
  slots.create(office, {
    roomId,
    startsAt: startsAt.toISOString(),
    endsAt: new Date(startsAt.getTime() + minutes * 60 * 1000).toISOString(),
  });

const schedule = (assignment, slot, president, member) =>
  scheduling.schedule(office, {
    assignmentId: assignment.id,
    slotId: slot.id,
    examiners: [
      { teacherId: president.personId, role: 'president' },
      { teacherId: member.personId, role: 'member' },
    ],
  });

const internship = (organizationName, more = {}) => ({
  organizationName,
  organizationAddress: 'Zone industrielle, Béjaïa',
  organizationCountry: 'DZ',
  representativeName: 'Nadia Belkacem, directrice des ressources humaines',
  organizationPhone: '034 00 00 00',
  organizationEmail: 'contact@entreprise.example',
  coSupervisorName: 'Yacine Amrani',
  coSupervisorPosition: 'Ingénieur principal',
  coSupervisorEmail: 'y.amrani@entreprise.example',
  topic: 'Conception et mise en service d’un prototype',
  workProgram: 'Étude de l’existant, conception, réalisation, puis essais avec l’équipe technique.',
  startsOn: `${secondYear}-02-01`,
  endsOn: `${secondYear}-05-31`,
  confidentialReport: false,
  ...more,
});

const academicYear = academicYearOf(today);
const secondYear = academicYear.slice(5);
const AI = 'ai_data_science';
const CYBER = 'cybersecurity';

async function play() {
  // Sujets : un par état.
  await subjects.create(
    teacher(10),
    subject('Résumé automatique de cours en vidéo', 'ai', [AI], ['Python', 'Whisper']),
  );
  await submitted(
    teacher(18),
    subject(
      'Analyse de journaux système à la recherche d’intrusions',
      'cybersecurity',
      [CYBER],
      ['Elasticsearch', 'Python'],
    ),
  );
  const reviewed = await submitted(
    teacher(2),
    subject(
      'Assistant de révision pour le cycle préparatoire',
      'software',
      [AI, CYBER],
      ['Next.js'],
    ),
  );
  await subjects.startReview(office, reviewed.id);
  const returned = await submitted(
    teacher(10),
    subject('Prévision de la consommation électrique du campus', 'ai', [AI], ['Python', 'PyTorch']),
  );
  await subjects.decide(office, returned.id, {
    decision: 'change_request',
    reason: 'Précisez l’origine des relevés de consommation et le livrable attendu.',
  });
  const refused = await submitted(
    teacher(18),
    subject(
      'Outil de test d’intrusion sur le réseau de l’école',
      'cybersecurity',
      [CYBER],
      ['Kali'],
    ),
  );
  await subjects.decide(office, refused.id, {
    decision: 'rejection',
    reason: 'Le réseau de l’école ne peut pas servir de cible sans autorisation écrite.',
  });

  // Un sujet demandé par deux étudiants, un autre sans candidature.
  const wanted = await approved(
    teacher(10),
    subject('Détection d’anomalies dans des séries temporelles', 'ai', [AI], ['Python', 'Kafka'], {
      capacity: 2,
    }),
  );
  for (const n of [83, 86]) {
    await applications.apply(student(n), { subjectId: wanted.id, motivation: MOTIVATION });
  }
  await approved(
    teacher(19),
    subject('Chiffrement de bout en bout d’une messagerie', 'cybersecurity', [CYBER], ['Rust']),
  );

  // Des PFE affectés, du dossier incomplet au dossier archivé.
  const incomplete = await assigned(
    teacher(10),
    student(84),
    subject(
      'Recherche sémantique dans les mémoires de l’école',
      'ai',
      [AI],
      ['Python', 'PostgreSQL'],
    ),
  );
  await upload(incomplete, 'authorization', 'thesis');

  const complete = await assigned(
    teacher(9),
    student(85),
    subject('Reconnaissance de plaques pour le parking du campus', 'ai', [AI], ['OpenCV']),
  );
  await uploadAll(complete);
  await internships.declare(
    student(85),
    internship('Vision Systems', {
      organizationCountry: 'FR',
      organizationAddress: '12 rue de la République, Lyon',
    }),
  );

  const planned = await assigned(
    teacher(18),
    student(91),
    subject(
      'Authentification sans mot de passe pour les services de l’école',
      'cybersecurity',
      [CYBER],
      ['WebAuthn', 'Go'],
    ),
  );
  await uploadAll(planned);
  const { id: declaration } = await internships.declare(
    student(91),
    internship('Soummam Logistique'),
  );
  await internships.decide(office, declaration, { decision: 'approval' });
  await schedule(planned, await openSlot('sal-amphi-a', at(20, 9)), teacher(17), teacher(10));

  const held = await assigned(
    teacher(17),
    student(92),
    subject(
      'Cartographie des dépendances vulnérables d’un parc logiciel',
      'cybersecurity',
      [CYBER],
      ['Neo4j', 'Python'],
    ),
  );
  await uploadAll(held);
  const archived = await assigned(
    teacher(19),
    student(93),
    subject('Pare-feu applicatif pour objets connectés', 'networks', [CYBER], ['Rust', 'MQTT']),
  );
  await uploadAll(archived);

  // Une soutenance ne se programme que dans le futur : les passées se préparent dix jours plus tôt.
  clock.current = at(-10, 8);
  const heldDefense = await schedule(
    held,
    await openSlot('sal-b101', at(-2, 9)),
    teacher(10),
    teacher(18),
  );
  const archivedDefense = await schedule(
    archived,
    await openSlot('sal-b101', at(-5, 14)),
    teacher(18),
    teacher(17),
  );
  clock.current = at(-2, 9.5);
  await defenses.hold(teacher(10), heldDefense.id);
  await defenses.hold(teacher(18), archivedDefense.id);
  const report = await received('pv-de-soutenance.pdf', 'Rapport de soutenance de demonstration');
  await reports.upload(teacher(18), archivedDefense.id, report);
  await defenses.archive(office, archivedDefense.id);
  clock.current = today;

  // Des plages libres pour programmer, et un sujet de l'an dernier à réutiliser.
  for (const [roomId, days, hour] of [
    ['sal-amphi-a', 20, 11],
    ['sal-b102', 20, 9],
    ['sal-b102', 21, 9],
  ]) {
    await openSlot(roomId, at(days, hour));
  }
  await prisma.subject.create({
    data: {
      ...subject('Classification de documents administratifs', 'ai', [AI], ['Python', 'spaCy']),
      supervisorId: teacher(10).personId,
      academicYear: `${Number(secondYear) - 2}-${Number(secondYear) - 1}`,
      status: 'approved',
    },
  });
}

try {
  if (await prisma.subject.count()) {
    console.error('La base contient déjà des sujets : le jeu de démonstration n’est pas chargé.');
    process.exitCode = 1;
  } else {
    await play();
    console.log('Jeu de démonstration chargé.');
  }
} finally {
  await prisma.$disconnect();
}
