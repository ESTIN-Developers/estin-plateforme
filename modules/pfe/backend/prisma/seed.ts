// `pnpm --filter @estin/pfe-backend db:seed` (prisma db seed) : remplit le schéma `pfe` de
// PFE_DATABASE_URL avec le jeu de démonstration, après `db:migrate`, et range ses pièces (PDF fictifs)
// dans le dossier de stockage du module. Sans effet si une campagne existe.
import { PfePrismaService } from '../src/database/pfe-prisma.service.js';
import { StorageService } from '../src/storage/storage.service.js';
import { seedPfe } from './seed-data.js';

const prisma = new PfePrismaService();

try {
  // Pièces du dossier complet rangées dans PFE_STORAGE_DIR, sinon modules/pfe/backend/storage/.
  const rempli = await seedPfe(prisma, new StorageService());
  console.log(
    rempli
      ? 'Jeu de démonstration PFE créé (campagne 2026-2027 : comptes de test de P1, étudiants de 3CS de P2).'
      : 'Le schéma pfe contient déjà une campagne : rien à faire.',
  );
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
