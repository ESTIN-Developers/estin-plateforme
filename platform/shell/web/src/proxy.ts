import { createIdentityProxy } from '@estin/identity-web/next';

// Connexion obligatoire hors des pages publiques (portail, /connexion, /api/*) ;
// /administration/* réservé au rôle administration (403 sinon).
export const proxy = createIdentityProxy();

// `/api/v1/*` a son relais (app/api/v1/[...path]) : ici, les dépôts seraient mis en mémoire (10 Mo au plus).
export const config = { matcher: ['/((?!api/|_next/static|_next/image|favicon.ico).*)'] };
