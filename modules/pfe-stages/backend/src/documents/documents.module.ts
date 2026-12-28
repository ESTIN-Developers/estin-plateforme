import { Module } from '@nestjs/common';
import { PdfUploadModule } from '../storage/storage.module.js';
import { DocumentsController } from './documents.controller.js';
import { DocumentsService } from './documents.service.js';

@Module({
  imports: [PdfUploadModule],
  controllers: [DocumentsController],
  providers: [DocumentsService],
  exports: [PdfUploadModule, DocumentsService],
})
export class DocumentsModule {}
