import { Controller, Get, Param } from '@nestjs/common';
import { Public, Roles } from '@estin/shell-nest';
import { PfeIrisService, type Greeting, type ModuleStatus } from './pfe-iris.service.js';

/**
 * Routes du module, servies sous /api/v1/pfe-iris (préfixe ajouté par la coque).
 * Fermé par défaut : chaque route déclare `@Roles(...)` ; `@Public()` est réservé à la sonde de santé.
 * Toute route figure dans contracts/openapi.yaml.
 */
@Controller('pfe-iris')
export class PfeIrisController {
  constructor(private readonly service: PfeIrisService) {}

  @Public()
  @Get('health')
  health(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Roles('student', 'teacher', 'administration', 'department-head')
  @Get()
  status(): ModuleStatus {
    return this.service.getStatus();
  }

  @Roles('student', 'teacher', 'administration', 'department-head')
  @Get('greetings/:name')
  greet(@Param('name') name: string): Greeting {
    return this.service.greet(name);
  }
}
