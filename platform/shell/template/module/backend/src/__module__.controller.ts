import { Controller, Get, Param } from '@nestjs/common';
import { Public, Roles } from '@estin/shell-nest';
import { __Module__Service, type Greeting, type ModuleStatus } from './__module__.service.js';

/**
 * Routes du module, servies sous /api/v1/__module__ (préfixe ajouté par la coque).
 * Fermé par défaut : chaque route déclare `@Roles(...)` ; `@Public()` est réservé à la sonde de santé.
 * Toute route figure dans contracts/openapi.yaml.
 */
@Controller('__module__')
export class __Module__Controller {
  constructor(private readonly service: __Module__Service) {}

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
