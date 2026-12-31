// `pnpm --filter @estin/materiel-backend db:seed`, après `db:migrate`. Sans effet sur ce qui existe.
//   MATERIEL_ADMIN_PERSON_ID  premier administrateur (adm-0001 par défaut)
//   MATERIEL_SEED_DEMO=false  sans les exemples fictifs : mise en service réelle
import { PERSON_ID } from '../src/common/validation.js';
import { MaterielPrismaService } from '../src/database/materiel-prisma.service.js';
import { seedMateriel } from './seed-data.js';

const adminId = process.env['MATERIEL_ADMIN_PERSON_ID'] ?? 'adm-0001';
if (!PERSON_ID.test(adminId)) {
  console.error(`MATERIEL_ADMIN_PERSON_ID invalide : « ${adminId} » (attendu : adm-0001).`);
  process.exit(1);
}

const prisma = new MaterielPrismaService();
try {
  const demo = process.env['MATERIEL_SEED_DEMO'] !== 'false';
  const created = await seedMateriel(prisma, { adminId, demo });
  console.log(`Administrateur du laboratoire : ${adminId}. Listes de valeurs prêtes.`);
  if (demo) {
    console.log(
      created
        ? 'Exemples fictifs créés (24 matériels, 5 composants, demandes, maintenance).'
        : 'Exemples non créés : l’inventaire contient déjà des données.',
    );
  }
} finally {
  await prisma.$disconnect();
}
