/**
 * Kit d'interface du module PFE, au design d'origine (« Sceau ») : composants, client d'API et
 * manifeste des pages. Même API (props, rôles ARIA, textes) que les éléments du design system de la
 * coque qu'il remplace ; le rendu utilise les classes de `sceau.css`, que l'application web importe
 * une fois (`@estin/pfe-frontend/sceau.css`).
 */
export * from './alert';
export * from './button';
export * from './data-table';
export * from './filter-group';
export * from './nav-toggle';
export * from './notifications-read';
export * from './page-header';
export * from './ref';
export * from './text-field';
export * from './use-unread-notifications';
export * from './api-client';
export * from './module-manifest';
