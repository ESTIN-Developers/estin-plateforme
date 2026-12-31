import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { MaintenanceService } from './maintenance.service.js';

const FIRST_RUN_MS = 10_000;
const PERIOD_MS = 60 * 60_000;

/**
 * Rappels de maintenance : au démarrage de l'API hôte, puis chaque heure. Un arrêt ne perd rien, le
 * passage suivant rattrape ; plusieurs serveurs ne doublent pas les avis (clé de dédoublonnage).
 */
@Injectable()
export class ReminderScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('MaterielReminders');
  private timers: NodeJS.Timeout[] = [];

  constructor(private readonly maintenance: MaintenanceService) {}

  onApplicationBootstrap(): void {
    this.timers = [
      setTimeout(() => void this.run(), FIRST_RUN_MS),
      setInterval(() => void this.run(), PERIOD_MS),
    ];
    // Ne retiennent pas le processus à l'arrêt.
    for (const timer of this.timers) timer.unref();
  }

  onModuleDestroy(): void {
    for (const timer of this.timers) clearTimeout(timer);
  }

  private async run(): Promise<void> {
    try {
      await this.maintenance.remind();
    } catch (error) {
      this.logger.warn(`Rappels non envoyés, nouvel essai dans une heure : ${String(error)}`);
    }
  }
}
