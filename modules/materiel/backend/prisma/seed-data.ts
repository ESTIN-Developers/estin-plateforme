import type { PrismaClient } from '../src/generated/prisma/client.js';
import type { LabRole, ReferenceKind } from '../src/generated/prisma/enums.js';
import { addDays, toColumn, today } from '../src/common/dates.js';
import { labelKey } from '../src/reference-values/reference-values.service.js';

/** Adhésions de démonstration : comptes de test de P1. `etu-0001` n'en a pas, pour tester le refus. */
const DEMO_MEMBERS: Record<string, LabRole> = {
  'ens-0010': 'team_lead',
  'ens-0002': 'permanent',
  'etu-0083': 'associate',
  'etu-0055': 'guest',
};

const REFERENCE_VALUES: Record<ReferenceKind, string[]> = {
  category: ['Informatique', 'Mesure', 'Fabrication', 'Robotique', 'Réseau'],
  location: ['Salle 1', 'Salle 2', 'Atelier', 'Réserve'],
  component_type: ['Carte', 'Capteur', 'Passif', 'Actionneur', 'Câble'],
  storage: ['Armoire A', 'Armoire B', 'Tiroir B2', 'Tiroir C1'],
};

export interface SeedOptions {
  adminId: string;
  /** Faux : seulement le premier administrateur et les listes de valeurs (mise en service). */
  demo: boolean;
}

/**
 * Jeu de données, entièrement fictif. Rejouable : ce qui existe n'est ni modifié ni dupliqué, et les
 * exemples ne sont créés que dans un inventaire vide.
 */
export async function seedMateriel(prisma: PrismaClient, options: SeedOptions): Promise<boolean> {
  const members = { ...(options.demo ? DEMO_MEMBERS : {}), [options.adminId]: 'admin' as LabRole };
  await prisma.member.createMany({
    data: Object.entries(members).map(([personId, role]) => ({ personId, role })),
    skipDuplicates: true,
  });
  await prisma.referenceValue.createMany({
    data: Object.entries(REFERENCE_VALUES).flatMap(([kind, labels]) =>
      labels.map((label) => ({ kind: kind as ReferenceKind, label, labelKey: labelKey(label) })),
    ),
    skipDuplicates: true,
  });
  if (!options.demo) return false;
  const [equipment, components] = await Promise.all([
    prisma.equipment.count(),
    prisma.component.count(),
  ]);
  if (equipment + components > 0) return false;
  await seedDemo(prisma, options.adminId);
  return true;
}

async function seedDemo(prisma: PrismaClient, adminId: string): Promise<void> {
  const values = await prisma.referenceValue.findMany();
  const ref = (kind: ReferenceKind, label: string): string => {
    const found = values.find((value) => value.kind === kind && value.label === label);
    if (!found) throw new Error(`Valeur absente : ${kind} ${label}`);
    return found.id;
  };
  const day = (offset: number) => toColumn(addDays(today(), offset));
  const instant = (offset: number, hour = 9) =>
    new Date(`${addDays(today(), offset)}T${String(hour).padStart(2, '0')}:00:00.000Z`);
  const lead = 'ens-0010';
  const permanent = 'ens-0002';
  const associate = 'etu-0083';

  await prisma.$transaction(
    async (tx) => {
      const add = async (
        reference: string,
        designation: string,
        category: string,
        location: string,
        extra: {
          state?: 'available' | 'in_use' | 'broken' | 'under_maintenance' | 'retired';
          currentUserId?: string;
          supplier?: string;
          acquired?: number;
        } = {},
      ) =>
        tx.equipment.create({
          data: {
            reference,
            referenceKey: reference.toUpperCase(),
            designation,
            categoryId: ref('category', category),
            locationId: ref('location', location),
            state: extra.state ?? 'available',
            currentUserId: extra.currentUserId ?? null,
            supplier: extra.supplier ?? null,
            acquiredOn: extra.acquired === undefined ? null : day(extra.acquired),
            createdAt: instant(-60),
          },
        });

      const laptop = await add('LIT-PC-014', 'PC portable 15 pouces', 'Informatique', 'Salle 2', {
        state: 'in_use',
        currentUserId: permanent,
        supplier: 'Fournisseur Exemple A',
        acquired: -54,
      });
      const scope = await add('LIT-OSC-002', 'Oscilloscope 100 MHz', 'Mesure', 'Atelier', {
        supplier: 'Fournisseur Exemple B',
        acquired: -400,
      });
      const printer = await add('LIT-IMP-001', 'Imprimante 3D', 'Fabrication', 'Atelier', {
        state: 'broken',
        supplier: 'Fournisseur Exemple B',
        acquired: -300,
      });
      await add('LIT-ROB-003', 'Kit robot mobile', 'Robotique', 'Salle 1', { acquired: -120 });
      await add('LIT-PC-001', 'Station de travail', 'Informatique', 'Réserve', {
        state: 'retired',
      });
      await add('LIT-RES-001', 'Commutateur 24 ports', 'Réseau', 'Salle 1', { state: 'in_use' });
      await add('LIT-ALI-001', 'Alimentation de laboratoire', 'Mesure', 'Atelier', {
        state: 'under_maintenance',
      });
      for (let index = 2; index <= 18; index += 1) {
        const number = String(index).padStart(3, '0');
        await add(`LIT-ECR-${number}`, `Écran 24 pouces n° ${index}`, 'Informatique', 'Salle 2', {
          supplier: 'Fournisseur Exemple A',
          acquired: -200,
        });
      }

      await tx.equipmentMovement.createMany({
        data: [
          {
            equipmentId: laptop.id,
            type: 'relocation',
            fromLocationId: ref('location', 'Réserve'),
            toLocationId: ref('location', 'Salle 2'),
            authorId: lead,
            createdAt: instant(-40),
          },
          {
            equipmentId: laptop.id,
            type: 'assignment',
            userId: associate,
            authorId: lead,
            createdAt: instant(-35),
          },
          {
            equipmentId: laptop.id,
            type: 'return',
            userId: associate,
            authorId: lead,
            createdAt: instant(-25),
          },
          {
            equipmentId: laptop.id,
            type: 'assignment',
            userId: permanent,
            authorId: lead,
            createdAt: instant(-17),
          },
        ],
      });

      const component = async (
        name: string,
        type: string,
        storage: string,
        quantity: number,
        threshold: number,
        borrowed = 0,
      ) => {
        const created = await tx.component.create({
          data: {
            name,
            typeId: ref('component_type', type),
            storageId: ref('storage', storage),
            quantity,
            threshold,
            enteredOn: day(-87),
            lastExitOn: borrowed ? day(-17) : null,
          },
        });
        await tx.stockMovement.create({
          data: {
            componentId: created.id,
            type: 'entry',
            delta: quantity + borrowed,
            quantityAfter: quantity + borrowed,
            authorId: lead,
            createdAt: instant(-87),
          },
        });
        if (borrowed) {
          await tx.loan.create({
            data: {
              componentId: created.id,
              borrowerId: permanent,
              quantity: borrowed,
              borrowedAt: instant(-17),
            },
          });
          await tx.stockMovement.create({
            data: {
              componentId: created.id,
              type: 'loan',
              delta: -borrowed,
              quantityAfter: quantity,
              authorId: permanent,
              createdAt: instant(-17),
            },
          });
        }
        if (quantity <= threshold) {
          await tx.stockAlert.create({
            data: { componentId: created.id, openKey: created.id, quantity, threshold },
          });
          await tx.notification.createMany({
            data: [adminId, lead].map((recipientId) => ({
              recipientId,
              type: 'low_stock' as const,
              subject: name,
              targetId: created.id,
            })),
          });
        }
        return created;
      };
      await component('Carte Arduino Uno', 'Carte', 'Armoire A', 5, 5, 2);
      await component('Capteur ultrason HC-SR04', 'Capteur', 'Tiroir B2', 3, 5);
      await component('Résistance 220 Ω', 'Passif', 'Tiroir C1', 450, 100);
      await component('Servomoteur SG90', 'Actionneur', 'Armoire A', 14, 4, 1);
      await component('Câble Ethernet 2 m', 'Câble', 'Armoire B', 30, 10);

      const request = async (
        type: 'new_equipment' | 'restocking' | 'other',
        designation: string,
        quantity: number,
        justification: string,
        requesterId: string,
        steps: ['pending' | 'approved' | 'in_progress' | 'delivered' | 'refused', number][],
        reason?: string,
      ) => {
        const last = steps[steps.length - 1];
        await tx.supplyRequest.create({
          data: {
            type,
            designation,
            quantity,
            justification,
            requesterId,
            status: last?.[0] ?? 'pending',
            decisionReason: reason ?? null,
            createdAt: instant(steps[0]?.[1] ?? 0),
            events: {
              create: steps.map(([status, offset]) => ({
                status,
                authorId: status === 'pending' ? requesterId : lead,
                reason: status === 'refused' ? (reason ?? null) : null,
                createdAt: instant(offset, status === 'pending' ? 9 : 14),
              })),
            },
          },
        });
      };
      await request(
        'new_equipment',
        'Oscilloscope numérique',
        1,
        'Nécessaire aux essais de cartes du projet IoT.',
        permanent,
        [
          ['pending', -15],
          ['approved', -14],
        ],
      );
      await request(
        'restocking',
        'Câbles HDMI',
        5,
        'Remplacer les câbles usés de la salle 2.',
        associate,
        [['pending', -3]],
      );
      await request(
        'restocking',
        'Capteurs ultrason HC-SR04',
        20,
        'Stock faible avant les travaux pratiques.',
        permanent,
        [['pending', -2]],
      );
      await request(
        'restocking',
        'Câbles réseau',
        10,
        'Câblage du nouveau banc de test.',
        permanent,
        [
          ['pending', -37],
          ['approved', -35],
          ['in_progress', -30],
          ['delivered', -20],
        ],
      );
      await request(
        'new_equipment',
        'Station de soudage',
        1,
        'Second poste de soudage.',
        permanent,
        [
          ['pending', -32],
          ['refused', -31],
        ],
        'Une station est déjà disponible à l’atelier.',
      );

      const anomaly = await tx.anomaly.create({
        data: {
          equipmentId: printer.id,
          description: 'La buse ne chauffe plus depuis ce matin.',
          reporterId: associate,
          status: 'in_progress',
          createdAt: instant(-6),
          handledById: lead,
          handledAt: instant(-5),
        },
      });
      await tx.intervention.create({
        data: {
          equipmentId: printer.id,
          anomalyId: anomaly.id,
          type: 'diagnosis',
          performedOn: day(-5),
          description: 'Résistance chauffante hors service, pièce commandée.',
          technicianId: permanent,
          authorId: lead,
        },
      });
      await tx.anomaly.create({
        data: {
          equipmentId: scope.id,
          description: 'La sonde du canal 2 donne une mesure instable.',
          reporterId: permanent,
          createdAt: instant(-1),
        },
      });
      await tx.maintenancePlan.createMany({
        data: [
          { equipmentId: scope.id, title: 'Étalonnage', plannedOn: day(5), periodDays: 365 },
          {
            equipmentId: printer.id,
            title: 'Graissage des axes',
            plannedOn: day(40),
            periodDays: 90,
          },
        ],
      });
    },
    { timeout: 30_000 },
  );
}
