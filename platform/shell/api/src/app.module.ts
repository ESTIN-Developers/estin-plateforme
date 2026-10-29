import { Module } from '@nestjs/common';
import { ShellAuthModule } from '@estin/shell-nest';
import { ShellController } from './shell.controller.js';
import { BUSINESS_MODULES } from './modules.js';

@Module({
  imports: [
    // Guard global « fermé par défaut » : emplacement réservé au guard de P1 (@estin/identity-auth).
    ShellAuthModule,
    ...BUSINESS_MODULES,
  ],
  controllers: [ShellController],
})
export class AppModule {}
