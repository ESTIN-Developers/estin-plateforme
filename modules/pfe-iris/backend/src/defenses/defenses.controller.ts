import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { Caller, type RequestCaller } from '../common/caller.decorator.js';
import { DefensesService } from './defenses.service.js';
import {
  parseDefenseCancel,
  parseDefenseListQuery,
  parseDefenseWrite,
  type DefenseCheckResponse,
  type DefenseListResponse,
  type DefenseResponse,
} from './defenses.types.js';

/** Routes de programmation et cycle de vie des soutenances (`/api/v1/pfe-iris/defenses`). */
@Controller('pfe-iris/defenses')
export class DefensesController {
  constructor(private readonly defenses: DefensesService) {}

  @Get()
  @Roles('student', 'teacher', 'department-head', 'administration')
  list(
    @Caller() caller: RequestCaller,
    @Query() query: Record<string, unknown>,
  ): Promise<DefenseListResponse> {
    return this.defenses.list(caller, parseDefenseListQuery(query));
  }

  @Post()
  @Roles('administration')
  schedule(@Caller() caller: RequestCaller, @Body() body: unknown): Promise<DefenseResponse> {
    return this.defenses.schedule(caller, parseDefenseWrite(body));
  }

  @Post('checks')
  @HttpCode(HttpStatus.OK)
  @Roles('administration')
  checks(@Body() body: unknown): Promise<DefenseCheckResponse> {
    return this.defenses.check(parseDefenseWrite(body));
  }

  @Get(':id')
  @Roles('student', 'teacher', 'department-head', 'administration')
  getById(@Caller() caller: RequestCaller, @Param('id') id: string): Promise<DefenseResponse> {
    return this.defenses.getById(caller, id);
  }

  @Put(':id')
  @Roles('administration')
  update(
    @Caller() caller: RequestCaller,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<DefenseResponse> {
    return this.defenses.update(caller, id, parseDefenseWrite(body));
  }

  @Post(':id/completion')
  @HttpCode(HttpStatus.OK)
  @Roles('administration')
  markHeld(@Caller() caller: RequestCaller, @Param('id') id: string): Promise<DefenseResponse> {
    return this.defenses.markHeld(caller, id);
  }

  @Post(':id/cancellation')
  @HttpCode(HttpStatus.OK)
  @Roles('administration')
  cancel(
    @Caller() caller: RequestCaller,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<DefenseResponse> {
    return this.defenses.cancel(caller, id, parseDefenseCancel(body));
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @Roles('administration')
  archive(@Caller() caller: RequestCaller, @Param('id') id: string): Promise<DefenseResponse> {
    return this.defenses.archive(caller, id);
  }
}
