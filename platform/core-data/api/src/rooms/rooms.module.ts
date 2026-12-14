import {
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  CORE_DATA_API_PREFIX,
  CORE_DATA_ID_PATTERNS,
  type Room,
  type RoomPage,
} from '@estin/core-data-contracts';
import { Roles } from '@estin/identity-auth';
import { ALL_ROLES } from '../common/auth.js';
import {
  assertPattern,
  conflict,
  invalid,
  invalidFields,
  notFound,
} from '../common/errors.js';
import type { HeaderWriter } from '../common/http.js';
import { roomIdFromCode } from '../common/ids.js';
import { mapRoom } from '../common/mappers.js';
import {
  matches,
  orderByIds,
  paginate,
  QueryReader,
  sortItems,
  toSearchParams,
} from '../common/query.js';
import { PayloadReader } from '../common/validation.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const ROOM_TYPES = [
  'lecture_hall',
  'classroom',
  'computer_lab',
  'research_lab',
  'meeting_room',
] as const;
const EQUIPMENT = [
  'projector',
  'interactive_board',
  'computers',
  'sound_system',
  'video_conference',
  'air_conditioning',
  'isolated_network',
  'gpu_servers',
] as const;
const SORTS = ['code', '-code', 'capacity', '-capacity'] as const;

const ROOM_FIELDS = [
  'code',
  'label',
  'building',
  'floor',
  'type',
  'capacity',
  'examCapacity',
  'equipment',
  'accessible',
  'active',
] as const;

const ROOM_CODE = {
  pattern: /^[A-Z0-9][A-Z0-9-]{1,19}$/,
  patternMessage:
    'Le code doit comporter 2 à 20 caractères en majuscules, chiffres ou tirets.',
  maxLength: 20,
} as const;

type RoomTypeValue = (typeof ROOM_TYPES)[number];
type EquipmentValue = (typeof EQUIPMENT)[number];

interface RoomWrite {
  readonly code?: string;
  readonly label?: string;
  readonly building?: string;
  readonly floor?: number;
  readonly type?: RoomTypeValue;
  readonly capacity?: number;
  readonly examCapacity?: number;
  readonly equipment?: EquipmentValue[];
  readonly accessible?: boolean;
  readonly active?: boolean;
}

/** Valide la syntaxe du corps ; la cohérence capacité/examen est contrôlée avec les valeurs finales. */
function parseRoomBody(body: unknown, mode: 'create' | 'update'): RoomWrite {
  const create = mode === 'create';
  const reader = new PayloadReader(body, ROOM_FIELDS);

  const code = create
    ? reader.requiredString('code', ROOM_CODE)
    : reader.optionalString('code', ROOM_CODE);
  const label = create
    ? reader.requiredString('label', { maxLength: 100 })
    : reader.optionalString('label', { maxLength: 100 });
  const building = create
    ? reader.requiredString('building', { maxLength: 50 })
    : reader.optionalString('building', { maxLength: 50 });
  const floor = reader.integer('floor', { required: create, min: -5, max: 50 });
  const type = create
    ? reader.requiredEnum('type', ROOM_TYPES)
    : reader.optionalEnum('type', ROOM_TYPES);
  const capacity = reader.integer('capacity', {
    required: create,
    min: 1,
    max: 10000,
  });
  const examCapacity = reader.integer('examCapacity', {
    required: create,
    min: 0,
    max: 10000,
  });
  const equipment = create
    ? reader.stringArray('equipment', {
        required: true,
        maxItems: 8,
        values: EQUIPMENT,
      })
    : reader.stringArray('equipment', { maxItems: 8, values: EQUIPMENT });
  const accessible = create
    ? reader.boolean('accessible', { required: true })
    : reader.boolean('accessible');
  const active = create ? (reader.boolean('active') ?? true) : reader.boolean('active');

  if (
    capacity !== undefined &&
    examCapacity !== undefined &&
    examCapacity > capacity
  ) {
    reader.fail(
      'examCapacity',
      'MAXIMUM',
      "La capacité d'examen ne peut pas dépasser la capacité.",
    );
  }

  if (!create) {
    reader.requireNonEmpty();
  }
  reader.finish();

  return {
    ...(code === undefined || code === '' ? {} : { code }),
    ...(label === undefined || label === '' ? {} : { label }),
    ...(building === undefined || building === '' ? {} : { building }),
    ...(floor === undefined ? {} : { floor }),
    ...(type === undefined ? {} : { type }),
    ...(capacity === undefined ? {} : { capacity }),
    ...(examCapacity === undefined ? {} : { examCapacity }),
    ...(equipment === undefined ? {} : { equipment }),
    ...(accessible === undefined ? {} : { accessible }),
    ...(active === undefined ? {} : { active }),
  };
}

/** Identifiant `sal-…` dérivé du code ; un code valide mais non « slugifiable » est un `422`. */
function roomIdFor(code: string): string {
  try {
    return roomIdFromCode(code);
  } catch {
    invalid(
      'code',
      'FORMAT',
      "Le code ne permet pas de construire un identifiant de salle.",
    );
  }
}

@Injectable()
export class RoomsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(search: URLSearchParams): Promise<RoomPage> {
    const reader = new QueryReader(search, [
      'page',
      'pageSize',
      'q',
      'ids',
      'type',
      'building',
      'minCapacity',
      // Alias accepté pour le critère de recette P2-S2-05 (`?capacity=100`), le contrat
      // publié utilisant `minCapacity`.
      'capacity',
      'equipment',
      'accessible',
      'active',
      'sort',
    ]);
    const page = reader.page();
    const pageSize = reader.pageSize();
    const q = reader.q();
    const ids = reader.list('ids', { max: 100, maxLength: 40 });
    const type = reader.enum('type', ROOM_TYPES);
    const building = reader.string('building', { maxLength: 50 });
    const minCapacity =
      reader.int('minCapacity', { min: 1 }) ?? reader.int('capacity', { min: 1 });
    const equipment = reader.list('equipment', { max: EQUIPMENT.length, values: EQUIPMENT });
    const accessible = reader.bool('accessible', undefined);
    const active = reader.bool('active', true) ?? true;
    const sort = reader.sort(SORTS, 'code');

    const rows = await this.prisma.room.findMany({
      where: {
        ...(ids === undefined ? {} : { id: { in: ids } }),
        ...(type === undefined ? {} : { type }),
        ...(building === undefined ? {} : { building }),
        ...(minCapacity === undefined ? {} : { capacity: { gte: minCapacity } }),
        ...(equipment === undefined || equipment.length === 0
          ? {}
          : { equipment: { hasEvery: equipment as EquipmentValue[] } }),
        ...(accessible === undefined ? {} : { accessible }),
        active,
      },
    });

    const filtered = rows.filter((room) =>
      matches(q, room.code, room.label, room.building, room.id),
    );
    const ordered =
      ids !== undefined && !reader.has('sort')
        ? orderByIds(filtered, ids)
        : sortItems(
            filtered,
            sort.replace(/^-/, ''),
            sort.startsWith('-') ? -1 : 1,
          );

    return paginate(ordered.map(mapRoom), page, pageSize);
  }

  async get(roomId: string): Promise<Room> {
    assertPattern(roomId, CORE_DATA_ID_PATTERNS.room, 'path.roomId');
    const row = await this.prisma.room.findUnique({ where: { id: roomId } });
    if (row === null) {
      notFound(roomId);
    }
    return mapRoom(row);
  }

  async create(body: unknown): Promise<Room> {
    const input = parseRoomBody(body, 'create');
    if (
      input.code === undefined ||
      input.label === undefined ||
      input.building === undefined ||
      input.floor === undefined ||
      input.type === undefined ||
      input.capacity === undefined ||
      input.examCapacity === undefined ||
      input.equipment === undefined ||
      input.accessible === undefined
    ) {
      throw new Error('Corps de création incomplet après validation.');
    }

    const id = roomIdFor(input.code);
    await this.assertCodeAvailable(input.code);
    await this.assertIdAvailable(id, input.code);

    try {
      await this.prisma.room.create({
        data: {
          id,
          code: input.code,
          label: input.label,
          building: input.building,
          floor: input.floor,
          type: input.type,
          capacity: input.capacity,
          examCapacity: input.examCapacity,
          equipment: input.equipment,
          accessible: input.accessible,
          active: input.active ?? true,
        },
      });
    } catch (error) {
      return this.rethrowRoomConflict(error, input.code);
    }

    return this.get(id);
  }

  async update(roomId: string, body: unknown): Promise<Room> {
    assertPattern(roomId, CORE_DATA_ID_PATTERNS.room, 'path.roomId');
    const input = parseRoomBody(body, 'update');

    const existing = await this.prisma.room.findUnique({ where: { id: roomId } });
    if (existing === null) {
      notFound(roomId);
    }

    const capacity = input.capacity ?? existing.capacity;
    const examCapacity = input.examCapacity ?? existing.examCapacity;
    if (examCapacity > capacity) {
      invalidFields([
        {
          path: 'examCapacity',
          rule: 'MAXIMUM',
          message: "La capacité d'examen ne peut pas dépasser la capacité.",
        },
      ]);
    }

    if (input.code !== undefined) {
      await this.assertCodeAvailable(input.code, roomId);
      const derivedId = roomIdFor(input.code);
      if (derivedId !== roomId) {
        await this.assertIdAvailable(derivedId, input.code);
      }
    }

    try {
      await this.prisma.room.update({
        where: { id: roomId },
        data: {
          ...(input.code === undefined ? {} : { code: input.code }),
          ...(input.label === undefined ? {} : { label: input.label }),
          ...(input.building === undefined ? {} : { building: input.building }),
          ...(input.floor === undefined ? {} : { floor: input.floor }),
          ...(input.type === undefined ? {} : { type: input.type }),
          ...(input.capacity === undefined ? {} : { capacity: input.capacity }),
          ...(input.examCapacity === undefined
            ? {}
            : { examCapacity: input.examCapacity }),
          ...(input.equipment === undefined ? {} : { equipment: input.equipment }),
          ...(input.accessible === undefined ? {} : { accessible: input.accessible }),
          ...(input.active === undefined ? {} : { active: input.active }),
        },
      });
    } catch (error) {
      return this.rethrowRoomConflict(error, input.code);
    }

    return this.get(roomId);
  }

  private async assertCodeAvailable(code: string, exceptId?: string): Promise<void> {
    const existing = await this.prisma.room.findUnique({
      where: { code },
      select: { id: true },
    });
    if (existing !== null && existing.id !== exceptId) {
      conflict('room', 'code', code, 'Une salle avec ce code existe déjà.');
    }
  }

  private async assertIdAvailable(id: string, code: string): Promise<void> {
    const existing = await this.prisma.room.findUnique({
      where: { id },
      select: { id: true },
    });
    if (existing !== null) {
      conflict(
        'room',
        'code',
        code,
        'Ce code entre en collision avec une salle existante.',
      );
    }
  }

  private rethrowRoomConflict(error: unknown, code: string | undefined): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002' &&
      code !== undefined
    ) {
      conflict('room', 'code', code, 'Une salle avec ce code existe déjà.');
    }
    throw error;
  }
}

@Controller('rooms')
export class RoomsController {
  constructor(private readonly service: RoomsService) {}

  @Roles(...ALL_ROLES)
  @Get()
  list(@Query() query: Record<string, string | string[] | undefined>): Promise<RoomPage> {
    return this.service.list(toSearchParams(query));
  }

  @Roles('administration')
  @Post()
  async create(
    @Body() body: unknown,
    @Res({ passthrough: true }) response: HeaderWriter,
  ): Promise<Room> {
    const created = await this.service.create(body);
    response.header('Location', `${CORE_DATA_API_PREFIX}/rooms/${created.id}`);
    return created;
  }

  @Roles(...ALL_ROLES)
  @Get(':roomId')
  get(@Param('roomId') roomId: string): Promise<Room> {
    return this.service.get(roomId);
  }

  @Roles('administration')
  @Patch(':roomId')
  update(@Param('roomId') roomId: string, @Body() body: unknown): Promise<Room> {
    return this.service.update(roomId, body);
  }
}

@Module({
  controllers: [RoomsController],
  providers: [RoomsService],
})
export class RoomsModule {}
