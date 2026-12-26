import { Controller, Get } from '@nestjs/common';
import { Public } from '@estin/identity-auth';

/**
 * Routes du module, servies sous /api/v1/pfe (préfixe ajouté par configureApp).
 * Fermé par défaut : chaque route déclare `@Roles(...)` ; `@Public()` est réservé à la sonde de santé.
 * Toute route figure dans contracts/openapi.yaml (vérifié par contract.spec.ts).
 */
@Controller('pfe')
export class PfeController {
  @Public()
  @Get('health')
  health(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
