import { createIdentityProxy } from '@estin/identity-web/next';

// Connexion obligatoire hors des pages publiques (portail, /connexion, /api/*) ;
// /administration/* réservé au rôle administration (403 sinon).
export const proxy = createIdentityProxy();

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
