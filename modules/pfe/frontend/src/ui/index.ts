/**
 * Couche mince au-dessus du design system de P3 (`@estin/shell-ui`). Les pages n'importent que ce
 * dossier. Chaque composant rend celui de la coque et n'y ajoute que ce dont les pages ont besoin et
 * qu'il n'offre pas encore (focus sur un message, zone de texte, case à cocher, cote d'un seul
 * tenant) : classes `ds-*` de la coque, aucune feuille de style propre au module. Un manque comblé
 * par P3 se retire ici, sans toucher aux pages (demandes : `docs/coordination/interfaces.md`).
 */
export { PageHeader, type PageHeaderProps } from '@estin/shell-ui';
export * from './alert';
export * from './button';
export * from './data-table';
export * from './filter-group';
export * from './layout';
export * from './ref';
export * from './text-field';
export * from './api-client';
export * from './module-manifest';
