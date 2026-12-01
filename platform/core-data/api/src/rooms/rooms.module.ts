import { Controller, Get, Injectable, Module, Param, Query } from '@nestjs/common';
import {
  CORE_DATA_ID_PATTERNS,
  type Room,
  type RoomPage,
} from '@estin/core-data-contracts';
import { Roles } from '@estin/identity-auth';
import { ALL_ROLES } from '../common/auth.js';
import { assertPattern, notFound } from '../common/errors.js';
import { mapRoom } from '../common/mappers.js';
import {
  matches,
  orderByIds,
  paginate,
  QueryReader,
  sortItems,
  toSearchParams,
} from '../common/query.js';
import type { Equipment } from '../generated/prisma/enums.js';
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
          : { equipment: { hasEvery: equipment as Equipment[] } }),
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
}

@Controller('rooms')
export class RoomsController {
  constructor(private readonly service: RoomsService) {}

  @Roles(...ALL_ROLES)
  @Get()
  list(@Query() query: Record<string, string | string[] | undefined>): Promise<RoomPage> {
    return this.service.list(toSearchParams(query));
  }

  @Roles(...ALL_ROLES)
  @Get(':roomId')
  get(@Param('roomId') roomId: string): Promise<Room> {
    return this.service.get(roomId);
  }
}

@Module({
  controllers: [RoomsController],
  providers: [RoomsService],
})
export class RoomsModule {}
