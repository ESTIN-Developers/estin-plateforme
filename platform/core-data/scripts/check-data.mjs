#!/usr/bin/env node
// Vérifie la cohérence du jeu de données fictives : unicité, formats d'identifiants, références.
// Usage : node platform/core-data/scripts/check-data.mjs

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const load = (name) => JSON.parse(readFileSync(join(DATA, `${name}.json`), 'utf8'));
const students = load('students');
const teachers = load('teachers');
const cohorts = load('cohorts');
const rooms = load('rooms');
const departments = load('departments');
const years = load('academic-years');

const errors = [];
const fail = (msg) => errors.push(msg);

function unique(items, key, label) {
  const seen = new Set();
  for (const x of items) {
    if (seen.has(x[key])) fail(`${label} : ${key} en double (${x[key]})`);
    seen.add(x[key]);
  }
}
function pattern(items, re, label) {
  for (const x of items) if (!re.test(x.id)) fail(`${label} : identifiant mal formé (${x.id})`);
}

pattern(students, /^etu-[0-9]{4}$/, 'étudiants');
pattern(teachers, /^ens-[0-9]{4}$/, 'enseignants');
pattern(cohorts, /^pro-[0-9]{4}-[0-9][a-z]{2}(-[a-z]{2,10})?$/, 'promotions');
pattern(rooms, /^sal-[a-z0-9-]{2,20}$/, 'salles');
pattern(departments, /^dep-[0-9]{4}$/, 'départements');
pattern(years, /^au-[0-9]{4}-[0-9]{4}$/, 'années');
for (const [items, label] of [
  [students, 'étudiants'],
  [teachers, 'enseignants'],
  [cohorts, 'promotions'],
  [rooms, 'salles'],
  [departments, 'départements'],
  [years, 'années'],
]) {
  unique(items, 'id', label);
}
unique(students, 'registrationNumber', 'étudiants');
unique(students, 'institutionalEmail', 'étudiants');
unique(teachers, 'institutionalEmail', 'enseignants');
unique(teachers, 'staffNumber', 'enseignants');

const depIds = new Set(departments.map((d) => d.id));
const yearIds = new Set(years.map((y) => y.id));
const teacherIds = new Set(teachers.map((t) => t.id));
const cohortById = new Map(cohorts.map((c) => [c.id, c]));

if (years.filter((y) => y.status === 'current').length !== 1)
  fail('années : il faut exactement une année « current »');
for (const d of departments) {
  if (d.headTeacherId && !teacherIds.has(d.headTeacherId))
    fail(`département ${d.id} : chef inconnu ${d.headTeacherId}`);
  if (d.headTeacherId && teachers.find((t) => t.id === d.headTeacherId).departmentId !== d.id)
    fail(`département ${d.id} : le chef n'appartient pas au département`);
}
for (const t of teachers)
  if (!depIds.has(t.departmentId)) fail(`enseignant ${t.id} : département inconnu`);
for (const c of cohorts) {
  if (!depIds.has(c.departmentId)) fail(`promotion ${c.id} : département inconnu`);
  if (!yearIds.has(c.academicYearId)) fail(`promotion ${c.id} : année inconnue`);
  const count = students.filter((s) => s.cohortId === c.id).length;
  if (count !== c.studentCount)
    fail(`promotion ${c.id} : studentCount ${c.studentCount} ≠ ${count} étudiants`);
}
for (const s of students) {
  const c = cohortById.get(s.cohortId);
  if (!c) {
    fail(`étudiant ${s.id} : promotion inconnue`);
    continue;
  }
  if (!c.groups.some((g) => g.id === s.groupId))
    fail(`étudiant ${s.id} : groupe hors de sa promotion`);
  if (
    s.level !== c.level ||
    s.departmentId !== c.departmentId ||
    s.academicYearId !== c.academicYearId
  ) {
    fail(`étudiant ${s.id} : champs recopiés incohérents avec la promotion`);
  }
}
// Garde-fou loi 18-07 : uniquement des domaines réservés aux tests.
for (const p of [...students, ...teachers]) {
  if (!/@(etu\.)?estin\.test$/.test(p.institutionalEmail))
    fail(`${p.id} : e-mail hors domaine fictif (${p.institutionalEmail})`);
}

if (errors.length) {
  console.error(`${errors.length} incohérence(s) :\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.log(
  `Jeu de données cohérent : ${students.length} étudiants, ${teachers.length} enseignants, ${cohorts.length} promotions, ${rooms.length} salles, ${departments.length} départements, ${years.length} années.`,
);
