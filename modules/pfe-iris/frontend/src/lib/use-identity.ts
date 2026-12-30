'use client';

import { useEffect, useState } from 'react';
import { ApiClientError, apiGet } from '@estin/shell-ui';

export interface IdentityUser {
  personId: string;
  roles: string[];
  departmentId: string | null;
  username: string;
  name: string;
  email: string | null;
}

export type IdentityState =
  | { kind: 'loading' }
  | { kind: 'ready'; user: IdentityUser }
  | { kind: 'error'; status: number; message: string };

export function isAdmin(user: IdentityUser): boolean {
  return user.roles.includes('administration');
}

export function isTeacher(user: IdentityUser): boolean {
  return user.roles.includes('teacher') || user.roles.includes('department-head');
}

export function isStudent(user: IdentityUser): boolean {
  return user.roles.includes('student');
}

export function useIdentity(): IdentityState {
  const [state, setState] = useState<IdentityState>({ kind: 'loading' });

  useEffect(() => {
    let active = true;
    apiGet<IdentityUser>('/api/v1/identity/me')
      .then((user) => {
        if (active) setState({ kind: 'ready', user });
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiClientError) {
          setState({ kind: 'error', status: error.status, message: error.message });
        } else {
          setState({
            kind: 'error',
            status: 0,
            message: "Impossible de récupérer votre session d'utilisateur.",
          });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  return state;
}
