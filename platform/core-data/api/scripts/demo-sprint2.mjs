#!/usr/bin/env node
// Démonstration locale du Sprint 2 — lot 1 (API d'écriture, contrat v1.0.0).
//
// Démarre le service compilé (`api/dist`) en mémoire sur un port libre avec un émetteur de jetons
// de test local (aucun Keycloak requis), déroule le scénario sur des données fictives préfixées
// `demo`, puis supprime ce qu'il a créé. Rejouable sans intervention manuelle.
//
// Prérequis : PostgreSQL migré et peuplé (`pnpm --filter @estin/core-data-api db:setup`) et
// service compilé (`pnpm --filter @estin/core-data-api build`).
// Usage : DATABASE_URL=postgresql://… node platform/core-data/api/scripts/demo-sprint2.mjs
// (ou via platform/core-data/scripts/demo-sprint2.ps1).

import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { configureApp } from '@estin/shell-nest';
import { createTestTokenIssuer } from '@estin/identity-auth/testing';
import { AppModule } from '../dist/app.module.js';
import { PrismaService } from '../dist/prisma/prisma.service.js';

const PREFIX = '/api/v1/core-data';
const DEMO_DOMAIN = '@demo.estin.test';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error(
    'DATABASE_URL est obligatoire (exemple : postgresql://estin:estin-dev@localhost:5432/estin?schema=core_data).',
  );
  process.exit(1);
}

let failures = 0;

function ok(label) {
  console.log(`  [OK] ${label}`);
}

function check(condition, label) {
  if (condition) {
    ok(label);
  } else {
    failures += 1;
    console.error(`  [ECHEC] ${label}`);
  }
}

const tokens = createTestTokenIssuer();
const moduleRef = await Test.createTestingModule({
  imports: [AppModule.forRoot(tokens.moduleOptions)],
}).compile();
const app = moduleRef.createNestApplication({ rawBody: true });
app.useBodyParser('text', { type: ['text/csv', 'text/plain'], limit: '6mb' });
configureApp(app);
app.setGlobalPrefix(PREFIX.replace(/^\//, ''));
await app.listen(0, '127.0.0.1');

const address = app.getHttpServer().address();
const port = typeof address === 'object' && address !== null ? address.port : 0;
const baseUrl = `http://127.0.0.1:${port}${PREFIX}`;
const prisma = app.get(PrismaService);

const admin = `Bearer ${tokens.tokenFor('adm-0001')}`;
const teacher = `Bearer ${tokens.tokenFor('ens-0010')}`;
const student = `Bearer ${tokens.tokenFor('etu-0083')}`;

async function call(method, path, { token, body } = {}) {
  const headers = {};
  if (token !== undefined) headers.Authorization = token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let parsed = text;
  try {
    parsed = text === '' ? undefined : JSON.parse(text);
  } catch {
    // Réponse non JSON : conservée telle quelle.
  }
  return { status: response.status, headers: response.headers, body: parsed };
}

async function cleanupDemoData() {
  const students = await prisma.student.findMany({
    where: { institutionalEmail: { endsWith: DEMO_DOMAIN } },
    select: { id: true },
  });
  const studentIds = students.map((item) => item.id);
  if (studentIds.length > 0) {
    await prisma.enrollment.deleteMany({ where: { studentId: { in: studentIds } } });
    await prisma.student.deleteMany({ where: { id: { in: studentIds } } });
  }
  await prisma.teacher.deleteMany({
    where: { institutionalEmail: { endsWith: DEMO_DOMAIN } },
  });
  await prisma.importJob.deleteMany({ where: { fileName: 'demo-import.csv' } });
  await prisma.room.deleteMany({
    where: { OR: [{ code: { startsWith: 'DEMO-' } }, { id: 'sal-demo-1' }] },
  });
}

const studentPayload = {
  registrationNumber: '2026-9501',
  lastName: 'Demo',
  firstName: 'Lina',
  sex: 'F',
  birthDate: '2005-06-01',
  birthPlace: 'Tlemcen',
  institutionalEmail: `lina.demo${DEMO_DOMAIN}`,
  entryYear: 2026,
  enrollment: {
    academicYearId: 'au-2026-2027',
    cohortId: 'pro-2026-1cs-ia',
    groupId: 'grp-2026-1cs-ia-g1',
    status: 'enrolled',
  },
};

const teacherPayload = {
  staffNumber: 'ENS-9501',
  title: 'M.',
  lastName: 'Demo',
  firstName: 'Samir',
  sex: 'M',
  institutionalEmail: `samir.demo${DEMO_DOMAIN}`,
  departmentId: 'dep-0002',
  grade: 'MCB',
  employmentStatus: 'permanent',
  domains: ['IA'],
};

const roomPayload = {
  code: 'DEMO-1',
  label: 'Salle de demonstration',
  building: 'Bloc Z',
  floor: 1,
  type: 'classroom',
  capacity: 30,
  examCapacity: 15,
  equipment: ['projector'],
  accessible: true,
};

try {
  console.log('Demo Sprint 2 — P2 Noyau de donnees (contrat v1.0.0)');
  console.log(`Service local : ${baseUrl}`);
  await cleanupDemoData();

  // --- 1. Étudiant : création + inscription, puis lecture par role ---
  console.log('\n1. Etudiant — creation (POST /students)');
  const studentCreated = await call('POST', '/students', { token: admin, body: studentPayload });
  check(studentCreated.status === 201, `201 Created (recu ${studentCreated.status})`);
  const studentId = studentCreated.body?.id;
  check(
    typeof studentId === 'string' && /^etu-[0-9]{4}$/.test(studentId),
    `identifiant genere : ${String(studentId)}`,
  );
  const studentLocation = studentCreated.headers.get('location');
  check(
    studentLocation === `${PREFIX}/students/${String(studentId)}`,
    `en-tete Location : ${String(studentLocation)}`,
  );
  check(
    studentCreated.body?.level === '1CS' &&
      studentCreated.body?.cohortId === 'pro-2026-1cs-ia' &&
      studentCreated.body?.status === 'enrolled',
    'inscription annuelle projetee (niveau 1CS, statut enrolled)',
  );

  const rereadAdmin = await call('GET', `/students/${String(studentId)}`, { token: admin });
  check(
    rereadAdmin.status === 200 &&
      rereadAdmin.body?.birthDate === '2005-06-01' &&
      rereadAdmin.body?.birthPlace === 'Tlemcen',
    'relecture administration : champs sensibles presents',
  );
  const rereadTeacher = await call('GET', `/students/${String(studentId)}`, { token: teacher });
  check(
    rereadTeacher.status === 200 &&
      !('birthDate' in (rereadTeacher.body ?? {})) &&
      !('birthPlace' in (rereadTeacher.body ?? {})),
    'relecture enseignant : birthDate et birthPlace absents (loi 18-07)',
  );

  const studentPatched = await call('PATCH', `/students/${String(studentId)}`, {
    token: admin,
    body: {
      enrollment: {
        academicYearId: 'au-2026-2027',
        cohortId: 'pro-2026-1cs-ia',
        groupId: 'grp-2026-1cs-ia-g1',
        status: 'suspended',
      },
    },
  });
  check(
    studentPatched.status === 200 && studentPatched.body?.status === 'suspended',
    `PATCH /students/${String(studentId)} : statut suspendu`,
  );

  // --- 2. Enseignant ---
  console.log('\n2. Enseignant — creation et modification');
  const teacherCreated = await call('POST', '/teachers', { token: admin, body: teacherPayload });
  const teacherId = teacherCreated.body?.id;
  check(teacherCreated.status === 201, `201 Created (recu ${teacherCreated.status})`);
  check(
    typeof teacherId === 'string' && /^ens-[0-9]{4}$/.test(teacherId),
    `identifiant genere : ${String(teacherId)}`,
  );
  check(
    teacherCreated.headers.get('location') === `${PREFIX}/teachers/${String(teacherId)}`,
    `en-tete Location : ${String(teacherCreated.headers.get('location'))}`,
  );
  check(
    teacherCreated.body?.title === 'M.' && teacherCreated.body?.active === true,
    'titre M. expose au format contrat, actif par defaut',
  );
  const teacherPatched = await call('PATCH', `/teachers/${String(teacherId)}`, {
    token: admin,
    body: { grade: 'MCA', domains: ['Cybersecurite'], active: false },
  });
  check(
    teacherPatched.status === 200 &&
      teacherPatched.body?.grade === 'MCA' &&
      teacherPatched.body?.active === false &&
      teacherPatched.body?.lastName === 'Demo',
    'PATCH enseignant : grade, domaines et desactivation modifies, autres champs conserves',
  );

  // --- 3. Salle ---
  console.log('\n3. Salle — creation et modification sans changer d’identifiant');
  const roomCreated = await call('POST', '/rooms', { token: admin, body: roomPayload });
  const roomId = roomCreated.body?.id;
  check(roomCreated.status === 201, `201 Created (recu ${roomCreated.status})`);
  check(roomId === 'sal-demo-1', `identifiant derive du code : ${String(roomId)}`);
  check(
    roomCreated.headers.get('location') === `${PREFIX}/rooms/sal-demo-1`,
    `en-tete Location : ${String(roomCreated.headers.get('location'))}`,
  );
  const roomPatched = await call('PATCH', `/rooms/${String(roomId)}`, {
    token: admin,
    body: { code: 'DEMO-2', capacity: 35, examCapacity: 18, active: false },
  });
  check(
    roomPatched.status === 200 &&
      roomPatched.body?.id === 'sal-demo-1' &&
      roomPatched.body?.code === 'DEMO-2' &&
      roomPatched.body?.capacity === 35 &&
      roomPatched.body?.active === false,
    'PATCH salle : code modifie, identifiant sal-demo-1 stable',
  );

  // --- 4. Lecture filtree ---
  console.log('\n4. Lecture — coherence apres ecriture');
  const list = await call(
    'GET',
    '/students?cohortId=pro-2026-1cs-ia&academicYearId=au-2026-2027&pageSize=100',
    { token: admin },
  );
  check(
    list.status === 200 &&
      Array.isArray(list.body?.data) &&
      list.body.data.some((item) => item.id === studentId),
    'GET /students?cohortId=…&academicYearId=… contient le nouvel etudiant',
  );
  const teacherReread = await call('GET', `/teachers/${String(teacherId)}`, { token: admin });
  check(
    teacherReread.status === 200 && teacherReread.body?.grade === 'MCA',
    'GET /teachers/{id} relit la fiche modifiee',
  );
  const roomReread = await call('GET', `/rooms/${String(roomId)}`, { token: admin });
  check(
    roomReread.status === 200 && roomReread.body?.code === 'DEMO-2',
    'GET /rooms/{id} relit la salle modifiee',
  );

  // --- 5. Erreurs ---
  console.log('\n5. Erreurs — 401, 403, 404, 409, 422');

  const unauthenticated = await call('POST', '/students', { body: studentPayload });
  check(
    unauthenticated.status === 401 && unauthenticated.body?.code === 'AUTH_TOKEN_MISSING',
    `401 AUTH_TOKEN_MISSING sans jeton (recu ${unauthenticated.status})`,
  );

  const forbidden = await call('POST', '/students', { token: teacher, body: studentPayload });
  check(
    forbidden.status === 403 && forbidden.body?.code === 'AUTH_FORBIDDEN',
    `403 AUTH_FORBIDDEN avec un jeton teacher (recu ${forbidden.status})`,
  );

  const forbiddenStudent = await call('POST', '/rooms', { token: student, body: roomPayload });
  check(
    forbiddenStudent.status === 403 && forbiddenStudent.body?.code === 'AUTH_FORBIDDEN',
    `403 AUTH_FORBIDDEN avec un jeton student (recu ${forbiddenStudent.status})`,
  );

  const duplicateStudent = await call('POST', '/students', {
    token: admin,
    body: { ...studentPayload, institutionalEmail: `doublon.demo${DEMO_DOMAIN}` },
  });
  check(
    duplicateStudent.status === 409 &&
      duplicateStudent.body?.code === 'RESOURCE_CONFLICT' &&
      duplicateStudent.body?.detail?.field === 'registrationNumber',
    `409 RESOURCE_CONFLICT sur matricule deja utilise (recu ${duplicateStudent.status})`,
  );

  const duplicateTeacher = await call('POST', '/teachers', {
    token: admin,
    body: { ...teacherPayload, institutionalEmail: `doublon.prof.demo${DEMO_DOMAIN}` },
  });
  check(
    duplicateTeacher.status === 409 && duplicateTeacher.body?.code === 'RESOURCE_CONFLICT',
    `409 RESOURCE_CONFLICT sur matricule enseignant deja utilise (recu ${duplicateTeacher.status})`,
  );

  const duplicateRoom = await call('POST', '/rooms', {
    token: admin,
    body: { ...roomPayload, code: 'DEMO-2' },
  });
  check(
    duplicateRoom.status === 409 && duplicateRoom.body?.code === 'RESOURCE_CONFLICT',
    `409 RESOURCE_CONFLICT sur code de salle deja utilise (recu ${duplicateRoom.status})`,
  );

  const invalidStudent = await call('POST', '/students', {
    token: admin,
    body: {
      registrationNumber: '2026-1',
      lastName: '',
      sex: 'X',
      birthDate: '2005-02-30',
      institutionalEmail: 'pas-un-email',
      entryYear: 1999,
      enrollment: {
        academicYearId: 'au-2026-2027',
        cohortId: 'pro-2026-1cs-ia',
        groupId: 'grp-2026-1cs-ia-g1',
        status: 'inconnu',
      },
    },
  });
  const fields = invalidStudent.body?.detail?.fields;
  check(
    invalidStudent.status === 422 &&
      invalidStudent.body?.code === 'VALIDATION_FAILED' &&
      Array.isArray(fields) &&
      fields.length >= 5,
    `422 VALIDATION_FAILED avec detail.fields[] (${Array.isArray(fields) ? fields.length : 0} erreurs accumulees)`,
  );
  if (Array.isArray(fields)) {
    for (const field of fields) {
      console.log(
        `         - ${String(field.path)} [${String(field.rule)}] ${String(field.message)}`,
      );
    }
  }

  const notFound = await call('PATCH', '/students/etu-9999', {
    token: admin,
    body: { lastName: 'Inconnu' },
  });
  check(
    notFound.status === 404 && notFound.body?.code === 'RESOURCE_NOT_FOUND',
    `404 RESOURCE_NOT_FOUND sur identifiant inconnu (recu ${notFound.status})`,
  );

  console.log('\n6. Import CSV des ?tudiants (lot 2) : simulation puis application.');
  const csvHeader =
    'registrationNumber;lastName;firstName;sex;birthDate;birthPlace;institutionalEmail;entryYear;academicYearId;cohortId;groupId;status';
  const csvRows = [
    '2026-9601;Demo;Import;F;2004-05-06;Oran;import.demo1' +
      DEMO_DOMAIN +
      ';2026;au-2026-2027;pro-2026-1cs-ia;grp-2026-1cs-ia-g1;enrolled',
    '2026-9602;Demo;Import;M;2003-09-10;Alger;import.demo2' +
      DEMO_DOMAIN +
      ';2026;au-2026-2027;pro-2026-1cs-ia;grp-2026-1cs-ia-g1;enrolled',
  ];
  const importCsv = async (query) => {
    const response = await fetch(`${baseUrl}/imports/students${query}`, {
      method: 'POST',
      headers: { Authorization: admin, 'Content-Type': 'text/csv; charset=utf-8' },
      body: [csvHeader, ...csvRows].join('\n'),
    });
    return { status: response.status, body: await response.json() };
  };
  const demoImportCount = () =>
    prisma.student.count({
      where: {
        institutionalEmail: { endsWith: DEMO_DOMAIN },
        registrationNumber: { startsWith: '2026-96' },
      },
    });

  const dryRun = await importCsv('?dryRun=true&fileName=demo-import.csv');
  check(
    dryRun.status === 200 &&
      dryRun.body.data?.dryRun === true &&
      dryRun.body.data?.createdRows === 2,
    `dry-run : 2 lignes valides simul?es (recu ${dryRun.status})`,
  );
  check((await demoImportCount()) === 0, 'dry-run : aucune fiche ?tudiante cr??e');

  const applied = await importCsv('?fileName=demo-import.csv&dryRun=false');
  check(
    applied.status === 200 &&
      applied.body.data?.dryRun === false &&
      applied.body.data?.createdRows === 2 &&
      applied.body.data?.status === 'completed',
    `application : 2 ?tudiants cr??s, rapport completed (recu ${applied.status})`,
  );
  check((await demoImportCount()) === 2, 'base : 2 fiches ?tudiantes pr?sentes apr?s application');

  const report = await call('GET', `/imports/${applied.body.data?.id}`, { token: admin });
  check(
    report.status === 200 && report.body?.data?.id === applied.body.data?.id,
    `GET /imports/{importId} relit le rapport (recu ${report.status})`,
  );

  console.log(
    '\n7. Lots 3 et 4 (qualit?, notifications, fichiers) : non int?gr?s dans cette d?mo.',
  );
} catch (error) {
  failures += 1;
  console.error(
    '\nErreur pendant la demonstration :',
    error instanceof Error ? error.message : error,
  );
} finally {
  try {
    await cleanupDemoData();
    console.log('\nNettoyage : donnees de demonstration supprimees.');
  } catch (error) {
    failures += 1;
    console.error('Nettoyage impossible :', error instanceof Error ? error.message : error);
  }
  await app.close();
}

if (failures > 0) {
  console.error(`\nDemonstration en echec : ${failures} verification(s) non satisfaite(s).`);
  process.exitCode = 1;
} else {
  console.log('\nDemonstration terminee : toutes les verifications sont satisfaites.');
}
