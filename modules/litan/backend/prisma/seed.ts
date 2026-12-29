// Jeu de démonstration du module LITAN (données fictives uniquement — loi 18-07).
// Utilise exclusivement les comptes de test de P1 et les salles/départements fictifs de P2.
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { litanDatabaseUrl } from '../src/database/database-url.js';

const prisma = new PrismaClient({
  adapter: new PrismaPg(
    { connectionString: litanDatabaseUrl(), options: '-c TimeZone=UTC' },
    { schema: 'litan' },
  ),
});

async function main() {
  const existing = await prisma.equipment.count();
  if (existing > 0) {
    console.log('Jeu de démonstration LITAN déjà présent — aucune modification.');
    return;
  }

  // Équipes du laboratoire (liées aux départements P2)
  const teamIa = await prisma.team.upsert({
    where: { name: 'Équipe IA & Systèmes Embarqués' },
    update: {},
    create: { name: 'Équipe IA & Systèmes Embarqués', departmentId: 'dep-0002' },
  });
  const teamCyb = await prisma.team.upsert({
    where: { name: 'Équipe Réseaux & Cybersécurité' },
    update: {},
    create: { name: 'Équipe Réseaux & Cybersécurité', departmentId: 'dep-0003' },
  });

  // Membres du laboratoire (comptes de test P1 uniquement)
  await prisma.labMember.createMany({
    skipDuplicates: true,
    data: [
      { personId: 'adm-0001', role: 'ADMIN', isActive: true },
      { personId: 'ens-0009', role: 'TEAM_LEAD', teamId: teamIa.id, isActive: true },
      { personId: 'ens-0010', role: 'MEMBER', teamId: teamIa.id, isActive: true },
      { personId: 'ens-0017', role: 'TEAM_LEAD', teamId: teamCyb.id, isActive: true },
      { personId: 'etu-0083', role: 'ASSOCIATE', teamId: teamIa.id, isActive: true },
    ],
  });

  // Référentiels
  const [catMesure, catCalcul, catIoT] = await Promise.all([
    prisma.category.upsert({
      where: { name: 'Instruments de mesure' },
      update: {},
      create: { name: 'Instruments de mesure' },
    }),
    prisma.category.upsert({
      where: { name: 'Stations de calcul' },
      update: {},
      create: { name: 'Stations de calcul' },
    }),
    prisma.category.upsert({
      where: { name: 'Cartes & IoT' },
      update: {},
      create: { name: 'Cartes & IoT' },
    }),
  ]);

  const [locLabo, locSalle] = await Promise.all([
    prisma.location.upsert({
      where: { name: 'Salle de TD B101 (Armoire LITAN)' },
      update: {},
      create: { name: 'Salle de TD B101 (Armoire LITAN)', roomId: 'sal-b101' },
    }),
    prisma.location.upsert({
      where: { name: 'Salle de TD B102 (Banc essais)' },
      update: {},
      create: { name: 'Salle de TD B102 (Banc essais)', roomId: 'sal-b102' },
    }),
  ]);

  const supplier = await prisma.supplier.upsert({
    where: { name: 'Fournisseur Scientifique Fictif' },
    update: {},
    create: {
      name: 'Fournisseur Scientifique Fictif',
      contact: 'contact@fournisseur-fictif.example',
    },
  });

  // Matériels
  const eqOscillo = await prisma.equipment.create({
    data: {
      reference: 'LIT-MES-001',
      designation: 'Oscilloscope numérique 4 voies 200 MHz',
      categoryId: catMesure.id,
      supplierId: supplier.id,
      locationId: locLabo.id,
      acquisitionDate: new Date('2025-09-15T00:00:00Z'),
      status: 'AVAILABLE',
      notes: 'Étalonnage annuel prévu en septembre.',
    },
  });

  const eqJetson = await prisma.equipment.create({
    data: {
      reference: 'LIT-IOT-002',
      designation: 'Kit NVIDIA Jetson Orin Nano',
      categoryId: catIoT.id,
      supplierId: supplier.id,
      locationId: locSalle.id,
      acquisitionDate: new Date('2026-01-10T00:00:00Z'),
      status: 'LOANED',
      currentPersonId: 'ens-0010',
    },
  });

  await prisma.equipment.create({
    data: {
      reference: 'LIT-GPU-003',
      designation: 'Station de calcul GPU (2× RTX)',
      categoryId: catCalcul.id,
      supplierId: supplier.id,
      locationId: locLabo.id,
      acquisitionDate: new Date('2025-03-01T00:00:00Z'),
      status: 'ASSIGNED',
      assignedTeamId: teamIa.id,
    },
  });

  // Composants & mouvements
  const compEsp = await prisma.component.create({
    data: {
      name: 'ESP32-S3 DevKit',
      type: 'Microcontrôleur',
      quantity: 14,
      minThreshold: 5,
      locationId: locLabo.id,
    },
  });
  await prisma.stockMovement.create({
    data: {
      componentId: compEsp.id,
      type: 'IN',
      reason: 'RECEIPT',
      quantity: 14,
      actorPersonId: 'adm-0001',
      note: 'Stock initial',
    },
  });

  const compCapteur = await prisma.component.create({
    data: {
      name: 'Capteur température/humidité BME280',
      type: 'Capteur',
      quantity: 3,
      minThreshold: 10,
      locationId: locSalle.id,
    },
  });
  await prisma.stockMovement.create({
    data: {
      componentId: compCapteur.id,
      type: 'IN',
      reason: 'RECEIPT',
      quantity: 3,
      actorPersonId: 'adm-0001',
      note: 'Stock initial (seuil bas pour démonstration)',
    },
  });

  // Emprunt actif
  const now = new Date();
  const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  await prisma.loan.create({
    data: {
      equipmentId: eqJetson.id,
      requesterPersonId: 'ens-0010',
      startDate: now,
      endDate: in7Days,
      status: 'APPROVED',
      validatedByPersonId: 'ens-0009',
      validatedAt: now,
    },
  });

  // Plan de maintenance préventive
  await prisma.maintenancePlan.create({
    data: {
      equipmentId: eqOscillo.id,
      intervalMonths: 12,
      nextDueAt: new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000),
      isActive: true,
    },
  });

  // Demande interne
  await prisma.request.create({
    data: {
      requesterPersonId: 'etu-0083',
      type: 'REPLENISHMENT',
      itemLabel: 'Capteurs BME280 supplémentaires',
      componentId: compCapteur.id,
      justification: 'Travaux pratiques capteurs IoT de la promotion.',
      quantity: 15,
      status: 'PENDING',
      statusHistory: [
        {
          status: 'PENDING',
          at: now.toISOString(),
          by: 'etu-0083',
          note: 'Création de la demande',
        },
      ],
    },
  });

  await prisma.auditLog.create({
    data: {
      actorPersonId: 'adm-0001',
      action: 'SEED_INIT',
      entityType: 'System',
      payload: { source: 'prisma/seed.ts' },
    },
  });

  console.log('Jeu de démonstration LITAN initialisé.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
