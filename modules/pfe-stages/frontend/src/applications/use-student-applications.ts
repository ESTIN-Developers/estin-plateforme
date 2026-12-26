'use client';

import type { Assignment } from '../assignments/types';
import { combine } from '../lib/combine';
import { apiPath } from '../lib/paths';
import { useApi, type List } from '../lib/use-api';
import type { Application, ApplicationSettings } from './types';

/** Ce qui décide de ce qu'un étudiant peut faire : ses candidatures, son affectation, la limite. */
export function useStudentApplications() {
  const applications = useApi<List<Application>>(apiPath('/applications'));
  const assignments = useApi<List<Assignment>>(apiPath('/assignments'));
  const settings = useApi<ApplicationSettings>(apiPath('/applications/settings'));
  return combine({ applications, assignments, settings });
}
