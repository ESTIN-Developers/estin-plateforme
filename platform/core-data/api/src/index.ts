export { AppModule } from './app.module.js';
export { CoreDataModule } from './core-data.module.js';
export { CoreDataConfigModule, APP_CONFIG } from './config/config.module.js';
export { loadConfig, type AppConfig, type LogLevel } from './config/env.js';
export { PrismaModule } from './prisma/prisma.module.js';
export { PrismaService } from './prisma/prisma.service.js';
export { SERVICE_VERSION } from './version.js';
