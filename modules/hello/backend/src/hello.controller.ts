import { Controller, Get, Param } from '@nestjs/common';
import { Public, Roles } from '@estin/shell-nest';
import { HelloService, type Greeting, type ModuleStatus } from './hello.service.js';

/**
 * Routes du module, servies sous /api/v1/hello (préfixe ajouté par la coque).
 * Fermé par défaut : chaque route déclare `@Roles(...)` ; `@Public()` est réservé à la sonde de santé.
 * Toute route figure dans contracts/openapi.yaml.
 */
@Controller('hello')
export class HelloController {
  constructor(private readonly service: HelloService) {}

  @Public()
  @Get('health')
  health(): { status: 'ok' } {
    return { status: 'ok' };
  }

  /**
   * Exception propre au module de démonstration : cette route est publique pour que la coque
   * affiche « Hello module » sans authentification (Sprint 0, avant la bibliothèque de P1).
   * Un module créé depuis le gabarit garde `@Roles(...)` ici.
   */
  @Public()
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
