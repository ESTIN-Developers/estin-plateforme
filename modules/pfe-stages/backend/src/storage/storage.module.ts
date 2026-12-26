import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { DocumentStorage } from './document-storage.js';
import { pdfUploadOptions } from './pdf-upload.js';

@Module({ providers: [DocumentStorage], exports: [DocumentStorage] })
export class StorageModule {}

const multer = MulterModule.registerAsync({
  imports: [StorageModule],
  inject: [DocumentStorage],
  useFactory: pdfUploadOptions,
});

/** À importer par les fonctionnalités qui reçoivent des PDF avec `ReceivesPdf`. */
@Module({ imports: [StorageModule, multer], exports: [StorageModule, multer] })
export class PdfUploadModule {}
