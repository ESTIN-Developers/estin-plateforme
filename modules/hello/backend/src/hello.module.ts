import { Module } from '@nestjs/common';
import { HelloController } from './hello.controller.js';
import { HelloService } from './hello.service.js';

/** Module NestJS importé par l'application hôte (platform/shell/api/src/modules.ts). */
@Module({
  controllers: [HelloController],
  providers: [HelloService],
})
export class HelloModule {}
