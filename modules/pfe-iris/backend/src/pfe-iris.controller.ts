import { Controller, Get } from '@nestjs/common';
import { Public } from '@estin/identity-auth';

/**
 * Contrôleur système du module `pfe-iris`, servi sous `/api/v1/pfe-iris`.
 * Fermé par défaut via le guard global `@estin/identity-auth` : seul `/health` est `@Public()`.
 */
@Controller('pfe-iris')
export class PfeIrisController {
  @Public()
  @Get('health')
  health(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
