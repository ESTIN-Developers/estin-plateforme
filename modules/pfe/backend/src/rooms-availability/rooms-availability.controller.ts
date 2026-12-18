import { Body, Controller, Get, Inject, Param, Put } from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import { toActor } from '../common/current-actor.js';
import { BodyPipe } from '../common/validation.js';
import {
  ROOM_AVAILABILITY_RULES,
  roomIdPipe,
  type RoomAvailabilityInput,
  type RoomAvailabilityView,
} from './rooms-availability.dto.js';
import { RoomsAvailabilityService } from './rooms-availability.service.js';

/** Salles du référentiel ouvertes ou fermées aux soutenances (tag `rooms-availability` du contrat). */
@Controller('pfe/rooms-availability')
export class RoomsAvailabilityController {
  constructor(@Inject(RoomsAvailabilityService) private readonly rooms: RoomsAvailabilityService) {}

  /** listRoomsAvailability */
  @Roles('administration')
  @Get()
  list(): Promise<{ data: RoomAvailabilityView[] }> {
    return this.rooms.list();
  }

  /** setRoomAvailability */
  @Roles('administration')
  @Put(':roomId')
  set(
    @CurrentUser() user: AuthenticatedUser,
    @Param('roomId', roomIdPipe()) roomId: string,
    @Body(new BodyPipe(ROOM_AVAILABILITY_RULES)) input: RoomAvailabilityInput,
  ): Promise<RoomAvailabilityView> {
    return this.rooms.set(toActor(user), roomId, input);
  }
}
