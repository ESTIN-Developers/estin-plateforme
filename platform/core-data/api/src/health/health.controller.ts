import { Controller, Get } from '@nestjs/common';
import { Public } from '@estin/shell-nest';
import { SERVICE_VERSION } from '../version.js';

/** Santé du service : `GET /api/v1/core-data/health`, sans jeton. */
@Controller('health')
export class HealthController {
  @Public()
  @Get()
  health(): { status: 'ok'; version: string } {
    return { status: 'ok', version: SERVICE_VERSION };
  }
}
