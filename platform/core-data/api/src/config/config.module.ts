import { Global, Module } from '@nestjs/common';
import { loadConfig, type AppConfig } from './env.js';

/** Jeton d'injection de la configuration validée. */
export const APP_CONFIG = Symbol('APP_CONFIG');

/**
 * Module global de configuration : lit et valide l'environnement une seule fois.
 * `loadConfig()` lève si une variable est absente ou invalide, donc l'application ne démarre pas
 * dans un état à moitié configuré.
 */
@Global()
@Module({
  providers: [{ provide: APP_CONFIG, useFactory: (): AppConfig => loadConfig() }],
  exports: [APP_CONFIG],
})
export class CoreDataConfigModule {}
