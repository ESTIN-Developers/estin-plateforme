import { Module } from '@nestjs/common';
import { PdfUploadModule } from '../storage/storage.module.js';
import { DefenseReportsController } from './defense-reports.controller.js';
import { DefenseReportsService } from './defense-reports.service.js';

@Module({
  imports: [PdfUploadModule],
  controllers: [DefenseReportsController],
  providers: [DefenseReportsService],
  exports: [DefenseReportsService],
})
export class DefenseReportsModule {}
