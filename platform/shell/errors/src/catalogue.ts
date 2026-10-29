/**
 * Catalogue des codes d'erreur génériques de la plateforme.
 * Source de vérité : ce fichier. `catalogue.json` en est la copie publiée (un test vérifie l'égalité).
 */
export interface CatalogueEntry {
  /** Code machine stable. */
  code: string;
  /** Statut HTTP associé. */
  status: number;
  /** Message par défaut, en français, affichable à l'utilisateur. */
  message: string;
  /** Quand l'utiliser. */
  usage: string;
  /** Équipe propriétaire du code. */
  owner: 'P1' | 'P3';
}

export const ERROR_CATALOGUE = [
  {
    code: 'REQUEST_MALFORMED',
    status: 400,
    message: 'La requête est mal formée.',
    usage:
      'Corps JSON illisible, type de contenu non pris en charge, paramètre impossible à interpréter.',
    owner: 'P3',
  },
  {
    code: 'AUTH_TOKEN_MISSING',
    status: 401,
    message: 'Vous devez vous connecter pour accéder à cette ressource.',
    usage:
      "Aucun en-tête « Authorization: Bearer ». Réservé à P1 (bibliothèque d'authentification).",
    owner: 'P1',
  },
  {
    code: 'AUTH_TOKEN_INVALID',
    status: 401,
    message: "Votre session n'est pas valide. Veuillez vous reconnecter.",
    usage: 'Signature, émetteur, audience ou type de jeton invalides. Réservé à P1.',
    owner: 'P1',
  },
  {
    code: 'AUTH_TOKEN_EXPIRED',
    status: 401,
    message: 'Votre session a expiré. Veuillez vous reconnecter.',
    usage: 'Jeton expiré. Réservé à P1.',
    owner: 'P1',
  },
  {
    code: 'AUTH_FORBIDDEN',
    status: 403,
    message: "Vous n'avez pas les droits nécessaires pour cette action.",
    usage:
      'Jeton valide mais aucun rôle autorisé (fermé par défaut), ou ressource hors de la portée de l’utilisateur. Réservé à P1 ; un module peut le renvoyer pour un contrôle de portée.',
    owner: 'P1',
  },
  {
    code: 'RESOURCE_NOT_FOUND',
    status: 404,
    message: "La ressource demandée n'existe pas.",
    usage: 'Identifiant inconnu (ou ressource hors portée dont l’existence est sensible).',
    owner: 'P3',
  },
  {
    code: 'ROUTE_NOT_FOUND',
    status: 404,
    message: "Cette adresse d'API n'existe pas.",
    usage: 'Aucune route ne correspond sous /api/. Produit par la coque, pas par les modules.',
    owner: 'P3',
  },
  {
    code: 'RESOURCE_CONFLICT',
    status: 409,
    message: "L'opération est en conflit avec l'état actuel de la ressource.",
    usage: 'Doublon sur une clé unique, modification concurrente, transition d’état interdite.',
    owner: 'P3',
  },
  {
    code: 'PAYLOAD_TOO_LARGE',
    status: 413,
    message: 'La requête est trop volumineuse.',
    usage: 'Corps de requête ou fichier au-delà de la limite autorisée.',
    owner: 'P3',
  },
  {
    code: 'VALIDATION_FAILED',
    status: 422,
    message: 'La requête contient des champs invalides.',
    usage:
      'Requête bien formée mais contenu non conforme au contrat ou aux règles métier. detail.fields liste les champs fautifs.',
    owner: 'P3',
  },
  {
    code: 'RATE_LIMITED',
    status: 429,
    message: 'Trop de requêtes. Réessayez dans quelques instants.',
    usage: 'Limite de débit atteinte.',
    owner: 'P3',
  },
  {
    code: 'INTERNAL_ERROR',
    status: 500,
    message: "Une erreur inattendue s'est produite. Réessayez plus tard.",
    usage:
      "Toute exception non prévue. Le message ne révèle rien de l'erreur réelle ; detail ne contient que requestId.",
    owner: 'P3',
  },
  {
    code: 'SERVICE_UNAVAILABLE',
    status: 503,
    message: 'Le service est momentanément indisponible. Réessayez plus tard.',
    usage: 'Une dépendance (base de données, noyau de données, Keycloak) ne répond pas.',
    owner: 'P3',
  },
] as const satisfies readonly CatalogueEntry[];

/** Codes génériques, utilisables tels quels : `ErrorCode.VALIDATION_FAILED`. */
export type ErrorCode = (typeof ERROR_CATALOGUE)[number]['code'];

export const ErrorCode = Object.fromEntries(ERROR_CATALOGUE.map((e) => [e.code, e.code])) as {
  readonly [K in ErrorCode]: K;
};

export function findCatalogueEntry(code: string): CatalogueEntry | undefined {
  return ERROR_CATALOGUE.find((entry) => entry.code === code);
}
