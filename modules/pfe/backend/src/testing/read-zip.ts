import { crc32, inflateRawSync } from 'node:zlib';

/**
 * Lecture d'une archive ZIP en mémoire, pour les tests (fichiers Excel exportés) : chaque entrée du
 * répertoire central, décompressée, avec le contrôle de son CRC-32. Lève si l'archive est mal formée.
 */
export function readZip(archive: Buffer): Map<string, Buffer> {
  const endSignature = 0x06054b50;
  let end = archive.length - 22;
  while (end >= 0 && archive.readUInt32LE(end) !== endSignature) end -= 1;
  if (end < 0) throw new Error('Archive ZIP : fin du répertoire central introuvable');

  const count = archive.readUInt16LE(end + 10);
  let offset = archive.readUInt32LE(end + 16);
  const entries = new Map<string, Buffer>();
  for (let i = 0; i < count; i += 1) {
    if (archive.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error(`Archive ZIP : entrée ${i} du répertoire central mal formée`);
    }
    const method = archive.readUInt16LE(offset + 10);
    const crc = archive.readUInt32LE(offset + 16);
    const compressedSize = archive.readUInt32LE(offset + 20);
    const size = archive.readUInt32LE(offset + 24);
    const nameLength = archive.readUInt16LE(offset + 28);
    const extraLength = archive.readUInt16LE(offset + 30);
    const commentLength = archive.readUInt16LE(offset + 32);
    const local = archive.readUInt32LE(offset + 42);
    const name = archive.toString('utf8', offset + 46, offset + 46 + nameLength);

    if (archive.readUInt32LE(local) !== 0x04034b50) {
      throw new Error(`Archive ZIP : en-tête local de ${name} mal formé`);
    }
    const dataStart =
      local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28);
    const raw = archive.subarray(dataStart, dataStart + compressedSize);
    const data = method === 8 ? inflateRawSync(raw) : Buffer.from(raw);
    if (data.length !== size) throw new Error(`Archive ZIP : taille de ${name} incorrecte`);
    if (crc32(data) !== crc) throw new Error(`Archive ZIP : CRC-32 de ${name} incorrect`);
    entries.set(name, data);

    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}
