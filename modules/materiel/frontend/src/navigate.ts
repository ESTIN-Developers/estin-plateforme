/**
 * Ouvre une autre page du module après une écriture ; `notice` (`?fait=…`) y affiche la confirmation.
 * Navigation complète, comme les liens de la coque : la page suivante relit toujours les données.
 */
export function goTo(path: string, notice?: string): void {
  window.location.assign(notice ? `${path}?fait=${notice}` : path);
}
