import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ClosedByDefaultGuard } from './closed-by-default.guard.js';

/**
 * EMPLACEMENT DU GUARD GLOBAL DE P1.
 *
 * Importé une seule fois par l'application hôte (et par `createModuleTestApp`).
 * Livraison de `@estin/identity-auth` : remplacer `ClosedByDefaultGuard` par le guard de P1
 * (et importer son module de configuration ici). Les modules métier n'ont rien à changer.
 */
@Module({
  providers: [{ provide: APP_GUARD, useClass: ClosedByDefaultGuard }],
})
export class ShellAuthModule {}
