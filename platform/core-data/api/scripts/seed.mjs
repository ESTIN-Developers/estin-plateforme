#!/usr/bin/env node
// Alimente le schéma `core_data` avec le jeu de données fictives de P2 (`platform/core-data/data`).
//
// Le script est volontairement en JavaScript pur (client `pg`) : il tourne avec Node seul, sans
// compilation TypeScript, et peut donc être appelé par `pnpm db:setup` avant le build du service.
//
// Idempotence : les tables du référentiel sont vidées puis rechargées dans une transaction. C'est
// un *seed* de données de référence : il ne contient aucune donnée réelle (loi 18-07). Au Sprint 3,
// quand l'API d'écriture existera, ce script devra préserver les données saisies par la scolarité.
//
// Usage : DATABASE_URL=postgresql://... node scripts/seed.mjs

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA = join(HERE, '..', '..', 'data');

const EXPECTED = {
  departments: 3,
  academic_years: 2,
  semesters: 4,
  cohorts: 10,
  groups: 12,
  teachers: 24,
  students: 106,
  enrollments: 106,
  rooms: 21,
  import_jobs: 0,
  files: 0,
};

const load = (name) => JSON.parse(readFileSync(join(DATA, `${name}.json`), 'utf8'));

function placeholders(rowCount, columnCount, offset = 0) {
  return Array.from({ length: rowCount }, (_, row) => {
    const values = Array.from(
      { length: columnCount },
      (_, column) => `$${offset + row * columnCount + column + 1}`,
    );
    return `(${values.join(', ')})`;
  }).join(',\n');
}

function values(rows, columns) {
  return rows.flatMap((row) => columns.map((column) => row[column] ?? null));
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL est obligatoire pour le seed (PostgreSQL).');
  }

  const academicYears = load('academic-years');
  const departments = load('departments');
  const cohorts = load('cohorts');
  const teachers = load('teachers');
  const students = load('students');
  const rooms = load('rooms');

  const semesters = academicYears.flatMap((year) =>
    year.semesters.map((semester) => ({ ...semester, academicYearId: year.id })),
  );
  const groups = cohorts.flatMap((cohort) =>
    cohort.groups.map((group) => ({ ...group, cohortId: cohort.id })),
  );

  const client = new pg.Client({ connectionString });
  await client.connect();

  try {
    await client.query('BEGIN');

    // Recharge complète et déterministe du référentiel.
    await client.query(`
      TRUNCATE TABLE
        core_data.files,
        core_data.import_jobs,
        core_data.enrollments,
        core_data.groups,
        core_data.students,
        core_data.cohorts,
        core_data.teachers,
        core_data.departments,
        core_data.semesters,
        core_data.academic_years,
        core_data.rooms
      RESTART IDENTITY CASCADE
    `);

    // 1. Années universitaires et semestres.
    {
      const columns = ['id', 'label', 'startDate', 'endDate', 'status', 'updatedAt'];
      const rows = academicYears.map((year) => ({ ...year, updatedAt: new Date() }));
      await client.query(
        `INSERT INTO core_data.academic_years (id, label, start_date, end_date, status, updated_at)
         VALUES ${placeholders(rows.length, columns.length)}`,
        values(rows, columns),
      );
    }
    {
      const columns = ['academicYearId', 'number', 'startDate', 'endDate'];
      await client.query(
        `INSERT INTO core_data.semesters (academic_year_id, number, start_date, end_date)
         VALUES ${placeholders(semesters.length, columns.length)}`,
        values(semesters, columns),
      );
    }

    // 2. Départements (le chef est renseigné après les enseignants : clé étrangère circulaire).
    {
      const columns = ['id', 'code', 'name', 'updatedAt'];
      const rows = departments.map((department) => ({ ...department, updatedAt: new Date() }));
      await client.query(
        `INSERT INTO core_data.departments (id, code, name, updated_at)
         VALUES ${placeholders(rows.length, columns.length)}`,
        values(rows, columns),
      );
    }

    // 3. Enseignants.
    {
      const columns = [
        'id',
        'staffNumber',
        'title',
        'lastName',
        'firstName',
        'lastNameAr',
        'firstNameAr',
        'sex',
        'institutionalEmail',
        'departmentId',
        'grade',
        'employmentStatus',
        'domains',
        'active',
        'updatedAt',
      ];
      const rows = teachers.map((teacher) => ({ ...teacher, updatedAt: new Date() }));
      await client.query(
        `INSERT INTO core_data.teachers
           (id, staff_number, title, last_name, first_name, last_name_ar, first_name_ar, sex,
            institutional_email, department_id, grade, employment_status, domains, active, updated_at)
         VALUES ${placeholders(rows.length, columns.length)}`,
        values(rows, columns),
      );
    }

    // 4. Chefs de département.
    for (const department of departments) {
      await client.query(
        `UPDATE core_data.departments
            SET head_teacher_id = $1, updated_at = now()
          WHERE id = $2`,
        [department.headTeacherId ?? null, department.id],
      );
    }

    // 5. Promotions et groupes.
    {
      const columns = [
        'id',
        'code',
        'label',
        'level',
        'cycle',
        'departmentId',
        'academicYearId',
        'updatedAt',
      ];
      const rows = cohorts.map((cohort) => ({ ...cohort, updatedAt: new Date() }));
      await client.query(
        `INSERT INTO core_data.cohorts
           (id, code, label, level, cycle, department_id, academic_year_id, updated_at)
         VALUES ${placeholders(rows.length, columns.length)}`,
        values(rows, columns),
      );
    }
    {
      const columns = ['id', 'code', 'label', 'cohortId'];
      await client.query(
        `INSERT INTO core_data.groups (id, code, label, cohort_id)
         VALUES ${placeholders(groups.length, columns.length)}`,
        values(groups, columns),
      );
    }

    // 6. Étudiants et inscriptions annuelles.
    {
      const columns = [
        'id',
        'registrationNumber',
        'lastName',
        'firstName',
        'lastNameAr',
        'firstNameAr',
        'sex',
        'birthDate',
        'birthPlace',
        'institutionalEmail',
        'entryYear',
        'updatedAt',
      ];
      const rows = students.map((student) => ({ ...student, updatedAt: new Date() }));
      await client.query(
        `INSERT INTO core_data.students
           (id, registration_number, last_name, first_name, last_name_ar, first_name_ar, sex,
            birth_date, birth_place, institutional_email, entry_year, updated_at)
         VALUES ${placeholders(rows.length, columns.length)}`,
        values(rows, columns),
      );
    }
    {
      const columns = ['id', 'academicYearId', 'cohortId', 'groupId', 'status', 'updatedAt'];
      const enrollments = students.map((student) => ({
        id: student.id,
        academicYearId: student.academicYearId,
        cohortId: student.cohortId,
        groupId: student.groupId,
        status: student.status,
        updatedAt: new Date(),
      }));
      await client.query(
        `INSERT INTO core_data.enrollments
           (student_id, academic_year_id, cohort_id, group_id, status, updated_at)
         VALUES ${placeholders(enrollments.length, columns.length)}`,
        values(enrollments, columns),
      );
    }

    // 7. Salles.
    {
      const columns = [
        'id',
        'code',
        'label',
        'building',
        'floor',
        'type',
        'capacity',
        'examCapacity',
        'equipment',
        'accessible',
        'active',
        'updatedAt',
      ];
      const rows = rooms.map((room) => ({ ...room, updatedAt: new Date() }));
      await client.query(
        `INSERT INTO core_data.rooms
           (id, code, label, building, floor, type, capacity, exam_capacity, equipment,
            accessible, active, updated_at)
         VALUES ${placeholders(rows.length, columns.length)}`,
        values(rows, columns),
      );
    }

    const counts = await client.query(`
      SELECT
        (SELECT count(*) FROM core_data.departments)    AS departments,
        (SELECT count(*) FROM core_data.academic_years) AS academic_years,
        (SELECT count(*) FROM core_data.semesters)      AS semesters,
        (SELECT count(*) FROM core_data.cohorts)        AS cohorts,
        (SELECT count(*) FROM core_data.groups)         AS groups,
        (SELECT count(*) FROM core_data.teachers)       AS teachers,
        (SELECT count(*) FROM core_data.students)       AS students,
        (SELECT count(*) FROM core_data.enrollments)    AS enrollments,
        (SELECT count(*) FROM core_data.rooms)          AS rooms,
        (SELECT count(*) FROM core_data.import_jobs)    AS import_jobs,
        (SELECT count(*) FROM core_data.files)          AS files
    `);

    const actual = Object.fromEntries(
      Object.entries(counts.rows[0]).map(([key, value]) => [key, Number(value)]),
    );
    const mismatches = Object.entries(EXPECTED).filter(
      ([key, expected]) => actual[key] !== expected,
    );
    if (mismatches.length > 0) {
      throw new Error(
        `Seed incomplet : ${mismatches
          .map(([key, expected]) => `${key} attendu ${expected}, obtenu ${actual[key]}`)
          .join(' ; ')}`,
      );
    }

    // Les identifiants créés par l'API sortent de séquences (ADR-0008). Après un rechargement,
    // on les place juste au-dessus du jeu de données pour que la première création soit
    // `etu-0107` / `ens-0025` : jamais de collision, jamais de réutilisation d'un numéro.
    await client.query(`
      SELECT setval(
        'core_data.student_id_seq',
        COALESCE(
          (SELECT MAX(SUBSTRING("id" FROM 5)::INTEGER) FROM core_data.students WHERE "id" ~ '^etu-[0-9]{4}$'),
          0
        ) + 1,
        false
      )
    `);
    await client.query(`
      SELECT setval(
        'core_data.teacher_id_seq',
        COALESCE(
          (SELECT MAX(SUBSTRING("id" FROM 5)::INTEGER) FROM core_data.teachers WHERE "id" ~ '^ens-[0-9]{4}$'),
          0
        ) + 1,
        false
      )
    `);
    await client.query(`
      SELECT setval('core_data.import_job_id_seq', 1, false)
    `);
    await client.query(`
      SELECT setval('core_data.file_id_seq', 1, false)
    `);

    await client.query('COMMIT');
    console.log('Seed terminé :', actual);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
