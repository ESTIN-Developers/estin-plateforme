#!/usr/bin/env node
// Serveur de maquettes du référentiel, alimenté par le jeu de données fictives (../data).
// Implémente filtres, pagination, tri et erreurs du contrat contracts/referentiel.openapi.yaml.
// Aucune dépendance : node platform/core-data/mock/server.mjs [--port 4011]
//
// Authentification : un en-tête `Authorization: Bearer <jeton>` est exigé. Le jeton n'est PAS
// vérifié (c'est une maquette). S'il s'agit d'un JWT lisible portant des rôles, les règles
// d'accès du contrat (x-estin-roles, minimisation des champs) sont appliquées ; sinon l'appel
// est traité avec tous les droits. Voir mock/token.mjs pour fabriquer des jetons de test.

import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const load = (name) => JSON.parse(readFileSync(join(DATA, `${name}.json`), 'utf8'));
const db = {
  students: load('students'),
  teachers: load('teachers'),
  cohorts: load('cohorts'),
  rooms: load('rooms'),
  departments: load('departments'),
  academicYears: load('academic-years'),
};
const currentYearId = db.academicYears.find((y) => y.status === 'current')?.id;

const ALL = ['student', 'teacher', 'administration', 'department_head'];
const STAFF = ['teacher', 'administration', 'department_head'];
const PRIVILEGED = ['administration', 'department_head'];

// --- Erreurs au format commun ---
class ApiError extends Error {
  constructor(status, code, message, detail = null) {
    super(message);
    Object.assign(this, { status, code, detail });
  }
}
const invalid = (field, issue) =>
  new ApiError(400, 'VALIDATION_ERROR', 'Un ou plusieurs paramètres sont invalides.', [{ field, issue }]);
const notFound = (id) => new ApiError(404, 'NOT_FOUND', 'Ressource introuvable.', { id });

// --- Jeton ---
function readCaller(req) {
  const header = req.headers.authorization ?? '';
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  if (!match) throw new ApiError(401, 'UNAUTHENTICATED', 'Authentification requise.');
  const parts = match[1].split('.');
  if (parts.length < 2) return { roles: ALL, personId: null, enforced: false };
  try {
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    // Emplacements possibles des rôles, en attendant le format définitif de P1.
    const roles = claims.roles ?? claims.realm_access?.roles ?? [];
    const personId = claims.personId ?? claims.sub ?? null;
    const known = roles.filter((r) => ALL.includes(r));
    if (known.length === 0) return { roles: ALL, personId, enforced: false };
    return { roles: known, personId, enforced: true };
  } catch {
    return { roles: ALL, personId: null, enforced: false };
  }
}
function requireRoles(caller, allowed) {
  if (!caller.roles.some((r) => allowed.includes(r))) {
    throw new ApiError(403, 'FORBIDDEN', "Vous n'avez pas les droits nécessaires pour cette ressource.", { requiredRoles: allowed });
  }
}

// --- Paramètres ---
const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function intParam(qs, name, { min, max, def }) {
  const raw = qs.get(name);
  if (raw === null) return def;
  if (!/^-?\d+$/.test(raw)) throw invalid(name, 'doit être un entier');
  const n = Number(raw);
  if (n < min || (max !== undefined && n > max)) {
    throw invalid(name, max === undefined ? `doit être supérieur ou égal à ${min}` : `doit être compris entre ${min} et ${max}`);
  }
  return n;
}
function boolParam(qs, name, def) {
  const raw = qs.get(name);
  if (raw === null) return def;
  if (raw !== 'true' && raw !== 'false') throw invalid(name, 'doit valoir true ou false');
  return raw === 'true';
}
function enumParam(qs, name, values) {
  const raw = qs.get(name);
  if (raw === null) return undefined;
  if (!values.includes(raw)) throw invalid(name, `valeurs possibles : ${values.join(', ')}`);
  return raw;
}
function patternParam(qs, name, re) {
  const raw = qs.get(name);
  if (raw === null) return undefined;
  if (!re.test(raw)) throw invalid(name, 'format invalide');
  return raw;
}
function listParam(qs, name, { max = 100, values } = {}) {
  const raw = qs.get(name);
  if (raw === null) return undefined;
  const list = raw.split(',').map((s) => s.trim()).filter(Boolean);
  if (list.length > max) throw invalid(name, `${max} valeurs au plus`);
  if (values && list.some((v) => !values.includes(v))) throw invalid(name, `valeurs possibles : ${values.join(', ')}`);
  return list;
}
function queryParam(qs) {
  const q = qs.get('q');
  if (q === null) return undefined;
  if (q.length < 2 || q.length > 100) throw invalid('q', 'doit contenir entre 2 et 100 caractères');
  return norm(q);
}

const ID = {
  student: /^etu-[0-9]{4}$/,
  teacher: /^ens-[0-9]{4}$/,
  department: /^dep-[a-z]{2,10}$/,
  academicYear: /^au-[0-9]{4}-[0-9]{4}$/,
  cohort: /^pro-[0-9]{4}-[0-9][a-z]{2}(-[a-z]{2,10})?$/,
  group: /^grp-[0-9]{4}-[0-9][a-z]{2}(-[a-z]{2,10})?-g[0-9]{1,2}$/,
  room: /^sal-[a-z0-9-]{2,20}$/,
};
const LEVELS = ['1CP', '2CP', '1CS', '2CS', '3CS'];
const EQUIPMENT = ['projector', 'interactive_board', 'computers', 'sound_system', 'video_conference', 'air_conditioning', 'isolated_network', 'gpu_servers'];

function paginate(qs, items, sortValues, defaultSort) {
  const page = intParam(qs, 'page', { min: 1, def: 1 });
  const pageSize = intParam(qs, 'pageSize', { min: 1, max: 100, def: 20 });
  if (sortValues) {
    const sort = enumParam(qs, 'sort', sortValues) ?? defaultSort;
    const key = sort.replace(/^-/, '');
    const dir = sort.startsWith('-') ? -1 : 1;
    items = [...items].sort((a, b) => dir * String(a[key]).localeCompare(String(b[key]), 'fr', { numeric: true }) || a.id.localeCompare(b.id));
  }
  const totalItems = items.length;
  return {
    data: items.slice((page - 1) * pageSize, page * pageSize),
    pagination: { page, pageSize, totalItems, totalPages: Math.ceil(totalItems / pageSize) },
  };
}
const byIds = (items, ids) => (ids ? items.filter((x) => ids.includes(x.id)) : items);
const matches = (q, ...fields) => !q || fields.flat().some((f) => f && norm(f).includes(q));
function getOne(items, id, re) {
  if (!re.test(id)) throw invalid('id', 'format invalide');
  const found = items.find((x) => x.id === id);
  if (!found) throw notFound(id);
  return found;
}
function filterBy(items, criteria) {
  return items.filter((x) => Object.entries(criteria).every(([k, v]) => v === undefined || x[k] === v));
}

// Minimisation : date et lieu de naissance réservés aux rôles privilégiés et à l'intéressé.
function projectStudent(s, caller) {
  if (!caller.enforced || caller.roles.some((r) => PRIVILEGED.includes(r)) || caller.personId === s.id) return s;
  const { birthDate, birthPlace, ...rest } = s;
  return rest;
}

// --- Routes ---
const routes = [
  ['/students', (qs, caller) => {
    requireRoles(caller, STAFF);
    const q = queryParam(qs);
    let items = filterBy(byIds(db.students, listParam(qs, 'ids')), {
      cohortId: patternParam(qs, 'cohortId', ID.cohort),
      groupId: patternParam(qs, 'groupId', ID.group),
      departmentId: patternParam(qs, 'departmentId', ID.department),
      level: enumParam(qs, 'level', LEVELS),
      academicYearId: patternParam(qs, 'academicYearId', ID.academicYear) ?? (qs.has('ids') || qs.has('cohortId') || qs.has('groupId') ? undefined : currentYearId),
      status: enumParam(qs, 'status', ['enrolled', 'suspended', 'withdrawn', 'graduated']),
    });
    items = items.filter((s) => matches(q, s.lastName, s.firstName, s.registrationNumber, s.institutionalEmail, s.id));
    const page = paginate(qs, items, ['lastName', '-lastName', 'registrationNumber', '-registrationNumber', 'id', '-id'], 'lastName');
    return { ...page, data: page.data.map((s) => projectStudent(s, caller)) };
  }],
  ['/students/:id', (qs, caller, id) => {
    requireRoles(caller, ALL);
    const s = getOne(db.students, id, ID.student);
    if (caller.enforced && caller.roles.every((r) => r === 'student') && caller.personId !== id) {
      throw new ApiError(403, 'FORBIDDEN', 'Un étudiant ne peut consulter que sa propre fiche.', { requiredRoles: STAFF });
    }
    return projectStudent(s, caller);
  }],
  ['/teachers', (qs, caller) => {
    requireRoles(caller, ALL);
    const q = queryParam(qs);
    const items = filterBy(byIds(db.teachers, listParam(qs, 'ids')), {
      departmentId: patternParam(qs, 'departmentId', ID.department),
      grade: enumParam(qs, 'grade', ['PR', 'MCA', 'MCB', 'MAA', 'MAB']),
      employmentStatus: enumParam(qs, 'employmentStatus', ['permanent', 'adjunct']),
      active: boolParam(qs, 'active', true),
    }).filter((t) => matches(q, t.lastName, t.firstName, t.staffNumber, t.institutionalEmail, t.domains, t.id));
    return paginate(qs, items, ['lastName', '-lastName', 'id', '-id'], 'lastName');
  }],
  ['/teachers/:id', (qs, caller, id) => (requireRoles(caller, ALL), getOne(db.teachers, id, ID.teacher))],
  ['/cohorts', (qs, caller) => {
    requireRoles(caller, ALL);
    const ids = listParam(qs, 'ids');
    const items = filterBy(byIds(db.cohorts, ids), {
      academicYearId: patternParam(qs, 'academicYearId', ID.academicYear) ?? (ids ? undefined : currentYearId),
      departmentId: patternParam(qs, 'departmentId', ID.department),
      level: enumParam(qs, 'level', LEVELS),
      cycle: enumParam(qs, 'cycle', ['preparatory', 'higher']),
    });
    return paginate(qs, items);
  }],
  ['/cohorts/:id', (qs, caller, id) => (requireRoles(caller, ALL), getOne(db.cohorts, id, ID.cohort))],
  ['/rooms', (qs, caller) => {
    requireRoles(caller, ALL);
    const q = queryParam(qs);
    const minCapacity = intParam(qs, 'minCapacity', { min: 1, def: undefined });
    const equipment = listParam(qs, 'equipment', { max: EQUIPMENT.length, values: EQUIPMENT });
    const items = filterBy(byIds(db.rooms, listParam(qs, 'ids')), {
      type: enumParam(qs, 'type', ['lecture_hall', 'classroom', 'computer_lab', 'research_lab', 'meeting_room']),
      building: qs.get('building') ?? undefined,
      accessible: boolParam(qs, 'accessible', undefined),
      active: boolParam(qs, 'active', true),
    })
      .filter((r) => minCapacity === undefined || r.capacity >= minCapacity)
      .filter((r) => !equipment || equipment.every((e) => r.equipment.includes(e)))
      .filter((r) => matches(q, r.code, r.label, r.building, r.id));
    return paginate(qs, items, ['code', '-code', 'capacity', '-capacity'], 'code');
  }],
  ['/rooms/:id', (qs, caller, id) => (requireRoles(caller, ALL), getOne(db.rooms, id, ID.room))],
  ['/departments', (qs, caller) => (requireRoles(caller, ALL), { data: db.departments })],
  ['/departments/:id', (qs, caller, id) => (requireRoles(caller, ALL), getOne(db.departments, id, ID.department))],
  ['/academic-years', (qs, caller) => {
    requireRoles(caller, ALL);
    const status = enumParam(qs, 'status', ['planned', 'current', 'closed']);
    const items = filterBy(db.academicYears, { status }).sort((a, b) => b.startDate.localeCompare(a.startDate));
    return { data: items };
  }],
  ['/academic-years/:id', (qs, caller, id) => (requireRoles(caller, ALL), getOne(db.academicYears, id, ID.academicYear))],
];

const PREFIX = '/api/v1/core-data';
function route(pathname) {
  if (!pathname.startsWith(PREFIX)) return null;
  const rest = pathname.slice(PREFIX.length).replace(/\/$/, '');
  for (const [pattern, handler] of routes) {
    const [, base, param] = /^(\/[a-z-]+)(\/:id)?$/.exec(pattern);
    if (!param && rest === base) return [handler];
    if (param && rest.startsWith(`${base}/`) && !rest.slice(base.length + 1).includes('/')) {
      return [handler, decodeURIComponent(rest.slice(base.length + 1))];
    }
  }
  return null;
}

function send(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  });
  res.end(status === 204 ? undefined : JSON.stringify(body));
}

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'OPTIONS') return send(res, 204, '');
  try {
    const found = route(url.pathname);
    if (!found) throw new ApiError(404, 'NOT_FOUND', 'Route inconnue.', { path: url.pathname });
    if (req.method !== 'GET') throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'Le référentiel est en lecture seule.', { method: req.method });
    const caller = readCaller(req);
    const [handler, id] = found;
    send(res, 200, handler(url.searchParams, caller, id));
  } catch (err) {
    if (err instanceof ApiError) return send(res, err.status, { code: err.code, message: err.message, detail: err.detail });
    console.error(err);
    send(res, 500, { code: 'INTERNAL_ERROR', message: 'Une erreur interne est survenue.', detail: null });
  } finally {
    console.log(`${req.method} ${req.url} -> ${res.statusCode}`);
  }
});

const portArg = process.argv.indexOf('--port');
const port = Number(portArg > -1 ? process.argv[portArg + 1] : process.env.PORT ?? 4011);
server.listen(port, () => {
  console.log(`Référentiel (maquette, données fictives) : http://localhost:${port}${PREFIX}`);
});
