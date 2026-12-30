import { PrismaService } from '../dist/database/prisma.service.js';
import { seedDatabase } from '../dist/database/seed.js';
import { StorageService } from '../dist/storage/storage.service.js';

const prisma = new PrismaService();
const storage = new StorageService();

try {
  await seedDatabase(prisma, storage);
  console.log('Seed de démonstration pfe_iris terminé avec succès.');
} finally {
  await prisma.$disconnect();
}
