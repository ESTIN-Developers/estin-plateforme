import { Controller, Get } from '@nestjs/common';
import { Public } from '@estin/identity-auth';

@Controller('pfe-stages')
export class HealthController {
  @Public()
  @Get('health')
  health(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
