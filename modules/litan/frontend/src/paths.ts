export const LITAN_PATHS = {
  home: '/litan',
  catalogue: '/litan/catalogue',
  newEquipment: '/litan/materiel/nouveau',
  equipmentDetail: (id: string) => `/litan/materiel/${id}`,
  components: '/litan/composants',
  loans: '/litan/emprunts',
  maintenance: '/litan/maintenance',
  requests: '/litan/demandes',
  referentials: '/litan/referentiels',
  members: '/litan/membres',
  audit: '/litan/journal',
} as const;

export function litanPath(subpath: string): string {
  return subpath ? `/litan/${subpath}` : '/litan';
}
