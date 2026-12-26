import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { CurrentCaller, type Caller } from '../common/caller.js';
import { SlotsService } from './slots.service.js';

@Roles('administration')
@Controller('pfe-stages/defense-slots')
export class SlotsController {
  constructor(private readonly slots: SlotsService) {}

  @Get()
  async list(@Query() query: Record<string, unknown>) {
    return { items: await this.slots.list(query) };
  }

  @Post()
  create(@CurrentCaller() caller: Caller, @Body() body: unknown) {
    return this.slots.create(caller, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.slots.remove(id);
  }
}
