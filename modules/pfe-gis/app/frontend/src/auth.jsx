import { createContext, useContext, useState } from 'react';
import { api, session } from './api.js';

const AuthContext = createContext(null);

// Where each role lands after signing in.
export const HOME = {
  ENSEIGNANT: '/teacher/subjects',
  ETUDIANT: '/catalog',
  ADMIN_PFE: '/admin/review',
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(session.user());

  // Opens a session with { email } or { number } (demo account), or with
  // { credential, role } (Google) or { state, code } then { state, role } (ESTIN
  // platform). Without a role, the answer can be the list of roles to choose from
  // instead of a session; its proof is what to send again with the chosen role.
  async function signIn(proof) {
    const path = proof.credential
      ? '/auth/google'
      : proof.state
        ? '/auth/platform'
        : '/auth/sign-in';
    const res = await api(path, { method: 'POST', body: proof });
    if (res.roles)
      return {
        choice: {
          name: res.name,
          roles: res.roles,
          proof: res.state ? { state: res.state } : proof,
        },
      };
    session.save(res.token, res.user);
    setUser(res.user);
    return { home: HOME[res.user.role] };
  }

  async function signOut() {
    await api('/auth/sign-out', { method: 'POST' }).catch(() => {});
    forget();
  }

  function forget() {
    session.clear();
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, signIn, signOut, forget }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
