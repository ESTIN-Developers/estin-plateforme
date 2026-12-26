/** Route de l'API du module : `apiPath('/subjects')`. */
export const apiPath = (path: string) => `/api/v1/pfe-stages${path}`;

/** Adresse d'une page du module dans la coque : `pagePath('/sujets')`, `pagePath('')` pour l'accueil. */
export const pagePath = (path: string) => `/pfe-stages${path}`;

/** Ouvre une page du module. Chargement complet : un module n'a pas accès au routeur de la coque. */
export const openPage = (path: string) => window.location.assign(pagePath(path));
