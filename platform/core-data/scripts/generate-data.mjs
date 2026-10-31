#!/usr/bin/env node
// Génère le jeu de données fictives du référentiel (loi 18-07 : aucune donnée réelle).
// Déterministe : même graine => mêmes fichiers. Aucune dépendance.
// Usage : node platform/core-data/scripts/generate-data.mjs

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatGenerated } from './format.mjs';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const SEED = 20262027;

// PRNG mulberry32, pour un résultat reproductible.
function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(SEED);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const pad = (n, w = 4) => String(n).padStart(w, '0');

const LAST_NAMES = [
  ['Amrani', 'عمراني'],
  ['Belkacem', 'بلقاسم'],
  ['Saidi', 'سعيدي'],
  ['Bouzid', 'بوزيد'],
  ['Cherif', 'شريف'],
  ['Hamidi', 'حميدي'],
  ['Khelifi', 'خليفي'],
  ['Meziane', 'مزيان'],
  ['Rahmani', 'رحماني'],
  ['Slimani', 'سليماني'],
  ['Taleb', 'طالب'],
  ['Zerrouki', 'زروقي'],
  ['Amara', 'عمارة'],
  ['Hadjadj', 'حجاج'],
  ['Djebbar', 'جبار'],
  ['Lounis', 'لونيس'],
  ['Ferhat', 'فرحات'],
  ['Brahimi', 'براهيمي'],
  ['Boukhalfa', 'بوخالفة'],
  ['Toumi', 'تومي'],
  ['Kaci', 'قاسي'],
  ['Benamar', 'بن عمار'],
  ['Yahiaoui', 'يحياوي'],
  ['Benali', 'بن علي'],
  ['Haddad', 'حداد'],
  ['Mansouri', 'منصوري'],
  ['Laribi', 'العربي'],
  ['Ouali', 'والي'],
];
const FIRST_F = [
  ['Amina', 'أمينة'],
  ['Lina', 'لينا'],
  ['Sara', 'سارة'],
  ['Yasmine', 'ياسمين'],
  ['Meriem', 'مريم'],
  ['Imane', 'إيمان'],
  ['Nour', 'نور'],
  ['Kenza', 'كنزة'],
  ['Lydia', 'ليديا'],
  ['Thiziri', 'ثيزيري'],
  ['Ines', 'إيناس'],
  ['Rania', 'رانية'],
  ['Feriel', 'فريال'],
  ['Asma', 'أسماء'],
  ['Chaima', 'شيماء'],
];
const FIRST_M = [
  ['Yacine', 'ياسين'],
  ['Amine', 'أمين'],
  ['Rayan', 'ريان'],
  ['Karim', 'كريم'],
  ['Mehdi', 'مهدي'],
  ['Anis', 'أنيس'],
  ['Sofiane', 'سفيان'],
  ['Walid', 'وليد'],
  ['Islam', 'إسلام'],
  ['Nassim', 'نسيم'],
  ['Massinissa', 'ماسينيسا'],
  ['Adel', 'عادل'],
  ['Bilal', 'بلال'],
  ['Hamza', 'حمزة'],
  ['Idir', 'إيدير'],
];
const WILAYAS = [
  'Béjaïa',
  'Tizi Ouzou',
  'Sétif',
  'Alger',
  'Bouira',
  'Jijel',
  'Bordj Bou Arréridj',
  'Constantine',
  'Boumerdès',
  'Batna',
];

const usedNames = new Set();
function person() {
  for (;;) {
    const sex = rand() < 0.5 ? 'F' : 'M';
    const [firstName, firstNameAr] = pick(sex === 'F' ? FIRST_F : FIRST_M);
    const [lastName, lastNameAr] = pick(LAST_NAMES);
    const key = `${firstName}|${lastName}`;
    if (usedNames.has(key)) continue;
    usedNames.add(key);
    return { sex, firstName, firstNameAr, lastName, lastNameAr };
  }
}
const slug = (s) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
const email = (p, domain) => `${slug(p.firstName)}.${slug(p.lastName)}@${domain}`;

// --- Années universitaires ---
const academicYears = [
  {
    id: 'au-2025-2026',
    label: '2025-2026',
    startDate: '2025-09-14',
    endDate: '2026-07-02',
    status: 'closed',
    semesters: [
      { number: 1, startDate: '2025-09-14', endDate: '2026-01-29' },
      { number: 2, startDate: '2026-02-08', endDate: '2026-07-02' },
    ],
  },
  {
    id: 'au-2026-2027',
    label: '2026-2027',
    startDate: '2026-09-13',
    endDate: '2027-07-01',
    status: 'current',
    semesters: [
      { number: 1, startDate: '2026-09-13', endDate: '2027-01-28' },
      { number: 2, startDate: '2027-02-07', endDate: '2027-07-01' },
    ],
  },
];

// --- Départements ---
const departments = [
  { id: 'dep-0001', code: 'CP', name: 'Département du cycle préparatoire', headTeacherId: null },
  {
    id: 'dep-0002',
    code: 'IA',
    name: 'Département intelligence artificielle et science des données',
    headTeacherId: null,
  },
  { id: 'dep-0003', code: 'CYB', name: 'Département cybersécurité', headTeacherId: null },
];

// --- Enseignants (8 par département) ---
const DOMAINS = {
  'dep-0001': [
    'Analyse mathématique',
    'Algèbre linéaire',
    'Algorithmique',
    'Physique',
    'Électronique',
    'Probabilités et statistiques',
    'Architecture des ordinateurs',
    'Langues',
  ],
  'dep-0002': [
    'Apprentissage automatique',
    'Apprentissage profond',
    'Traitement automatique des langues',
    'Vision par ordinateur',
    'Bases de données',
    'Recherche opérationnelle',
    'Génie logiciel',
    'Science des données',
  ],
  'dep-0003': [
    'Cryptographie',
    'Sécurité des réseaux',
    "Systèmes d'exploitation",
    'Réseaux',
    'Analyse de logiciels malveillants',
    'Sécurité des applications web',
    'Systèmes distribués',
    'Informatique légale',
  ],
};
const GRADES = ['PR', 'MCA', 'MCB', 'MAA', 'MAA', 'MAB', 'MCB', 'MAB'];
const teachers = [];
let ensSeq = 0;
for (const dep of departments) {
  DOMAINS[dep.id].forEach((domain, i) => {
    ensSeq += 1;
    const p = person();
    const grade = GRADES[i];
    const employment = i === 7 ? 'adjunct' : 'permanent';
    teachers.push({
      id: `ens-${pad(ensSeq)}`,
      staffNumber: `ENS-${pad(ensSeq)}`,
      title: grade === 'PR' ? 'Pr' : grade.startsWith('MC') ? 'Dr' : p.sex === 'F' ? 'Mme' : 'M.',
      lastName: p.lastName,
      firstName: p.firstName,
      lastNameAr: p.lastNameAr,
      firstNameAr: p.firstNameAr,
      sex: p.sex,
      institutionalEmail: email(p, 'estin.test'),
      departmentId: dep.id,
      grade,
      employmentStatus: employment,
      domains: [domain],
      active: true,
    });
  });
  // Chef de département : le premier enseignant permanent de rang magistral (PR).
  dep.headTeacherId = teachers.find((t) => t.departmentId === dep.id && t.grade === 'PR').id;
}

// --- Promotions et groupes ---
const LEVELS = { '1CP': 0, '2CP': 1, '1CS': 2, '2CS': 3, '3CS': 4 };
const LEVEL_LABELS = {
  '1CP': '1re année cycle préparatoire',
  '2CP': '2e année cycle préparatoire',
  '1CS': '1re année cycle supérieur',
  '2CS': '2e année cycle supérieur',
  '3CS': '3e année cycle supérieur',
};
const SPEC_LABELS = {
  'dep-0002': 'Intelligence artificielle et science des données',
  'dep-0003': 'Cybersécurité',
};
// [année de début, niveau, département, nombre de groupes, étudiants par groupe]
const COHORT_PLAN = [
  [2026, '1CP', 'dep-0001', 2, 12],
  [2026, '2CP', 'dep-0001', 2, 10],
  [2026, '1CS', 'dep-0002', 1, 10],
  [2026, '1CS', 'dep-0003', 1, 10],
  [2026, '2CS', 'dep-0002', 1, 9],
  [2026, '2CS', 'dep-0003', 1, 9],
  [2026, '3CS', 'dep-0002', 1, 8],
  [2026, '3CS', 'dep-0003', 1, 8],
  [2025, '3CS', 'dep-0002', 1, 4],
  [2025, '3CS', 'dep-0003', 1, 4],
];

const cohorts = [];
const students = [];
let etuSeq = 0;
const regSeqByYear = {};
for (const [year, level, depId, nGroups, perGroup] of COHORT_PLAN) {
  const dep = departments.find((d) => d.id === depId);
  const suffix = depId === 'dep-0001' ? '' : `-${dep.code.toLowerCase()}`;
  const id = `pro-${year}-${level.toLowerCase()}${suffix}`;
  const yearId = `au-${year}-${year + 1}`;
  const code = depId === 'dep-0001' ? level : `${level}-${dep.code}`;
  const label = `${LEVEL_LABELS[level]}${SPEC_LABELS[depId] ? ` — ${SPEC_LABELS[depId]}` : ''} (${year}-${year + 1})`;
  const groups = Array.from({ length: nGroups }, (_, g) => ({
    id: `grp-${year}-${level.toLowerCase()}${suffix}-g${g + 1}`,
    code: `G${g + 1}`,
    label: `Groupe ${g + 1}`,
  }));
  const closed = yearId === 'au-2025-2026';
  const entryYear = year - LEVELS[level];
  for (const group of groups) {
    for (let k = 0; k < perGroup; k++) {
      etuSeq += 1;
      regSeqByYear[entryYear] = (regSeqByYear[entryYear] ?? 0) + 1;
      const p = person();
      const birthYear = entryYear - 18 - (rand() < 0.2 ? 1 : 0);
      const month = 1 + Math.floor(rand() * 12);
      const day = 1 + Math.floor(rand() * 28);
      let status = 'enrolled';
      if (closed) status = 'graduated';
      else if (etuSeq % 29 === 0) status = 'suspended';
      else if (etuSeq % 41 === 0) status = 'withdrawn';
      students.push({
        id: `etu-${pad(etuSeq)}`,
        registrationNumber: `${entryYear}-${pad(regSeqByYear[entryYear])}`,
        lastName: p.lastName,
        firstName: p.firstName,
        lastNameAr: p.lastNameAr,
        firstNameAr: p.firstNameAr,
        sex: p.sex,
        birthDate: `${birthYear}-${pad(month, 2)}-${pad(day, 2)}`,
        birthPlace: pick(WILAYAS),
        institutionalEmail: email(p, 'etu.estin.test'),
        cohortId: id,
        groupId: group.id,
        level,
        departmentId: depId,
        academicYearId: yearId,
        entryYear,
        status,
      });
    }
  }
  cohorts.push({
    id,
    code,
    label,
    level,
    cycle: LEVELS[level] < 2 ? 'preparatory' : 'higher',
    departmentId: depId,
    academicYearId: yearId,
    groups,
    studentCount: nGroups * perGroup,
  });
}

// --- Salles ---
const rooms = [];
function room(code, label, building, floor, type, capacity, equipment, accessible = true) {
  rooms.push({
    id: `sal-${code.toLowerCase()}`,
    code,
    label,
    building,
    floor,
    type,
    capacity,
    examCapacity: Math.floor(capacity / 2),
    equipment,
    accessible,
    active: true,
  });
}
room('AMPHI-A', 'Amphithéâtre A', 'Bloc A', 0, 'lecture_hall', 220, [
  'projector',
  'sound_system',
  'air_conditioning',
]);
room('AMPHI-B', 'Amphithéâtre B', 'Bloc A', 0, 'lecture_hall', 150, ['projector', 'sound_system']);
for (let i = 1; i <= 6; i++)
  room(
    `B10${i}`,
    `Salle de TD B10${i}`,
    'Bloc B',
    1,
    'classroom',
    40,
    i % 2 ? ['projector'] : ['projector', 'interactive_board'],
    i <= 3,
  );
for (let i = 1; i <= 4; i++)
  room(`B20${i}`, `Salle de TD B20${i}`, 'Bloc B', 2, 'classroom', 36, ['projector'], false);
for (let i = 1; i <= 5; i++)
  room(`C10${i}`, `Salle de TP C10${i}`, 'Bloc C', 1, 'computer_lab', 24, [
    'computers',
    'projector',
    'air_conditioning',
  ]);
room(
  'C201',
  'Laboratoire de cybersécurité',
  'Bloc C',
  2,
  'research_lab',
  16,
  ['computers', 'isolated_network'],
  false,
);
room(
  'C202',
  "Laboratoire d'intelligence artificielle",
  'Bloc C',
  2,
  'research_lab',
  16,
  ['computers', 'gpu_servers'],
  false,
);
room('D001', 'Salle de réunion du conseil', 'Bloc D', 0, 'meeting_room', 20, [
  'projector',
  'video_conference',
]);
room('D002', 'Salle de soutenance', 'Bloc D', 0, 'meeting_room', 60, [
  'projector',
  'video_conference',
  'sound_system',
]);
rooms.find((r) => r.id === 'sal-b204').active = false; // salle en travaux, pour tester le filtre

// --- Écriture ---
mkdirSync(OUT, { recursive: true });
const files = {
  'academic-years.json': academicYears,
  'departments.json': departments,
  'teachers.json': teachers,
  'cohorts.json': cohorts,
  'students.json': students,
  'rooms.json': rooms,
};
for (const [name, content] of Object.entries(files)) {
  const file = join(OUT, name);
  writeFileSync(file, await formatGenerated(file, JSON.stringify(content, null, 2)));
}
console.log(
  Object.entries(files)
    .map(([n, c]) => `${n}: ${c.length}`)
    .join('\n'),
);
