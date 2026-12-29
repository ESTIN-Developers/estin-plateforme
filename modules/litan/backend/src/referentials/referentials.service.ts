import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { LitanPrismaService } from '../database/litan-prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import { handlePrismaError, litanException, notFound, parseOrThrow } from '../common/errors.js';
import { ReferentielService } from '../referentiel/referentiel.service.js';

const nameSchema = z.object({
  name: z.string().trim().min(1, 'Le nom est obligatoire.').max(120),
});

const patchNameSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  isArchived: z.boolean().optional(),
});

const locationCreateSchema = z.object({
  name: z.string().trim().min(1, 'Le nom est obligatoire.').max(120),
  roomId: z.string().trim().max(40).nullable().optional(),
});

const locationPatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  roomId: z.string().trim().max(40).nullable().optional(),
  isArchived: z.boolean().optional(),
});

const supplierCreateSchema = z.object({
  name: z.string().trim().min(1, 'Le nom est obligatoire.').max(120),
  contact: z.string().trim().max(200).nullable().optional(),
});

const supplierPatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  contact: z.string().trim().max(200).nullable().optional(),
  isArchived: z.boolean().optional(),
});

const teamCreateSchema = z.object({
  name: z.string().trim().min(1, 'Le nom est obligatoire.').max(120),
  departmentId: z.string().trim().max(40).nullable().optional(),
});

const teamPatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  departmentId: z.string().trim().max(40).nullable().optional(),
  isArchived: z.boolean().optional(),
});

@Injectable()
export class ReferentialsService {
  constructor(
    private readonly prisma: LitanPrismaService,
    private readonly audit: AuditService,
    private readonly referentiel: ReferentielService,
  ) {}

  // ---------- Catégories ----------

  listCategories(includeArchived = false) {
    return this.prisma.category.findMany({
      where: includeArchived ? {} : { isArchived: false },
      include: { _count: { select: { equipments: true } } },
      orderBy: { name: 'asc' },
    });
  }

  async createCategory(input: unknown, actorPersonId: string) {
    const data = parseOrThrow(nameSchema, input);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.category.create({ data: { name: data.name } });
        await this.audit.log(
          {
            actorPersonId,
            action: 'CATEGORY_CREATE',
            entityType: 'Category',
            entityId: created.id,
            payload: { name: created.name },
          },
          tx,
        );
        return created;
      });
    } catch (err) {
      handlePrismaError(err, 'Une catégorie portant ce nom existe déjà.');
    }
  }

  async updateCategory(id: string, input: unknown, actorPersonId: string) {
    const data = parseOrThrow(patchNameSchema, input);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const updated = await tx.category.update({ where: { id }, data });
        await this.audit.log(
          {
            actorPersonId,
            action: 'CATEGORY_UPDATE',
            entityType: 'Category',
            entityId: id,
            payload: data,
          },
          tx,
        );
        return updated;
      });
    } catch (err) {
      handlePrismaError(err, 'Une catégorie portant ce nom existe déjà.');
    }
  }

  async deleteCategory(id: string, actorPersonId: string) {
    const count = await this.prisma.equipment.count({ where: { categoryId: id } });
    if (count > 0) {
      throw litanException(
        409,
        'CATEGORY_IN_USE',
        'Impossible de supprimer une catégorie utilisée par du matériel.',
      );
    }
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.category.delete({ where: { id } });
        await this.audit.log(
          { actorPersonId, action: 'CATEGORY_DELETE', entityType: 'Category', entityId: id },
          tx,
        );
      });
      return { deleted: true, id };
    } catch (err) {
      handlePrismaError(err);
    }
  }

  // ---------- Emplacements ----------

  listLocations(includeArchived = false) {
    return this.prisma.location.findMany({
      where: includeArchived ? {} : { isArchived: false },
      include: { _count: { select: { equipments: true, components: true } } },
      orderBy: { name: 'asc' },
    });
  }

  async createLocation(input: unknown, actorPersonId: string) {
    const data = parseOrThrow(locationCreateSchema, input);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.location.create({
          data: { name: data.name, roomId: data.roomId || null },
        });
        await this.audit.log(
          {
            actorPersonId,
            action: 'LOCATION_CREATE',
            entityType: 'Location',
            entityId: created.id,
            payload: { name: created.name, roomId: created.roomId },
          },
          tx,
        );
        return created;
      });
    } catch (err) {
      handlePrismaError(err, 'Un emplacement portant ce nom ou cette salle existe déjà.');
    }
  }

  async updateLocation(id: string, input: unknown, actorPersonId: string) {
    const data = parseOrThrow(locationPatchSchema, input);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const updated = await tx.location.update({ where: { id }, data });
        await this.audit.log(
          {
            actorPersonId,
            action: 'LOCATION_UPDATE',
            entityType: 'Location',
            entityId: id,
            payload: data,
          },
          tx,
        );
        return updated;
      });
    } catch (err) {
      handlePrismaError(err, 'Un emplacement portant ce nom ou cette salle existe déjà.');
    }
  }

  async deleteLocation(id: string, actorPersonId: string) {
    const [eqCount, compCount] = await Promise.all([
      this.prisma.equipment.count({ where: { locationId: id } }),
      this.prisma.component.count({ where: { locationId: id } }),
    ]);
    if (eqCount > 0 || compCount > 0) {
      throw litanException(
        409,
        'LOCATION_IN_USE',
        'Impossible de supprimer un emplacement utilisé par du matériel ou des composants.',
      );
    }
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.location.delete({ where: { id } });
        await this.audit.log(
          { actorPersonId, action: 'LOCATION_DELETE', entityType: 'Location', entityId: id },
          tx,
        );
      });
      return { deleted: true, id };
    } catch (err) {
      handlePrismaError(err);
    }
  }

  async syncEstinRooms(actorPersonId: string) {
    const rooms = await this.referentiel.listRooms();
    let created = 0;
    let linked = 0;
    for (const room of rooms) {
      const existingByRoom = await this.prisma.location.findUnique({ where: { roomId: room.id } });
      if (existingByRoom) continue;
      const label = room.label || room.code || room.id;
      const existingByName = await this.prisma.location.findUnique({ where: { name: label } });
      if (existingByName) {
        await this.prisma.location.update({
          where: { id: existingByName.id },
          data: { roomId: room.id },
        });
        linked++;
      } else {
        await this.prisma.location.create({
          data: { name: label, roomId: room.id },
        });
        created++;
      }
    }
    await this.audit.log({
      actorPersonId,
      action: 'LOCATION_SYNC_ESTIN',
      entityType: 'Location',
      payload: { totalRooms: rooms.length, created, linked },
    });
    return { totalRooms: rooms.length, created, linked };
  }

  // ---------- Fournisseurs ----------

  listSuppliers(includeArchived = false) {
    return this.prisma.supplier.findMany({
      where: includeArchived ? {} : { isArchived: false },
      include: { _count: { select: { equipments: true } } },
      orderBy: { name: 'asc' },
    });
  }

  async createSupplier(input: unknown, actorPersonId: string) {
    const data = parseOrThrow(supplierCreateSchema, input);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.supplier.create({
          data: { name: data.name, contact: data.contact ?? null },
        });
        await this.audit.log(
          {
            actorPersonId,
            action: 'SUPPLIER_CREATE',
            entityType: 'Supplier',
            entityId: created.id,
            payload: { name: created.name },
          },
          tx,
        );
        return created;
      });
    } catch (err) {
      handlePrismaError(err, 'Un fournisseur portant ce nom existe déjà.');
    }
  }

  async updateSupplier(id: string, input: unknown, actorPersonId: string) {
    const data = parseOrThrow(supplierPatchSchema, input);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const updated = await tx.supplier.update({ where: { id }, data });
        await this.audit.log(
          {
            actorPersonId,
            action: 'SUPPLIER_UPDATE',
            entityType: 'Supplier',
            entityId: id,
            payload: data,
          },
          tx,
        );
        return updated;
      });
    } catch (err) {
      handlePrismaError(err, 'Un fournisseur portant ce nom existe déjà.');
    }
  }

  async deleteSupplier(id: string, actorPersonId: string) {
    const count = await this.prisma.equipment.count({ where: { supplierId: id } });
    if (count > 0) {
      throw litanException(
        409,
        'SUPPLIER_IN_USE',
        'Impossible de supprimer un fournisseur lié à du matériel.',
      );
    }
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.supplier.delete({ where: { id } });
        await this.audit.log(
          { actorPersonId, action: 'SUPPLIER_DELETE', entityType: 'Supplier', entityId: id },
          tx,
        );
      });
      return { deleted: true, id };
    } catch (err) {
      handlePrismaError(err);
    }
  }

  // ---------- Équipes ----------

  listTeams(includeArchived = false) {
    return this.prisma.team.findMany({
      where: includeArchived ? {} : { isArchived: false },
      include: { _count: { select: { members: true, equipments: true } } },
      orderBy: { name: 'asc' },
    });
  }

  async createTeam(input: unknown, actorPersonId: string) {
    const data = parseOrThrow(teamCreateSchema, input);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.team.create({
          data: { name: data.name, departmentId: data.departmentId || null },
        });
        await this.audit.log(
          {
            actorPersonId,
            action: 'TEAM_CREATE',
            entityType: 'Team',
            entityId: created.id,
            payload: { name: created.name, departmentId: created.departmentId },
          },
          tx,
        );
        return created;
      });
    } catch (err) {
      handlePrismaError(err, 'Une équipe portant ce nom existe déjà.');
    }
  }

  async updateTeam(id: string, input: unknown, actorPersonId: string) {
    const data = parseOrThrow(teamPatchSchema, input);
    const exists = await this.prisma.team.findUnique({ where: { id } });
    if (!exists) throw notFound('Team', id);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const updated = await tx.team.update({ where: { id }, data });
        await this.audit.log(
          {
            actorPersonId,
            action: 'TEAM_UPDATE',
            entityType: 'Team',
            entityId: id,
            payload: data,
          },
          tx,
        );
        return updated;
      });
    } catch (err) {
      handlePrismaError(err, 'Une équipe portant ce nom existe déjà.');
    }
  }

  async deleteTeam(id: string, actorPersonId: string) {
    const [members, equipments] = await Promise.all([
      this.prisma.labMember.count({ where: { teamId: id } }),
      this.prisma.equipment.count({ where: { assignedTeamId: id } }),
    ]);
    if (members > 0 || equipments > 0) {
      throw litanException(
        409,
        'TEAM_IN_USE',
        'Impossible de supprimer une équipe qui a des membres ou du matériel affecté.',
      );
    }
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.team.delete({ where: { id } });
        await this.audit.log(
          { actorPersonId, action: 'TEAM_DELETE', entityType: 'Team', entityId: id },
          tx,
        );
      });
      return { deleted: true, id };
    } catch (err) {
      handlePrismaError(err);
    }
  }
}
