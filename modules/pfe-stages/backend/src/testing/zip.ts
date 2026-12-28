import { crc32 } from 'node:zlib';

export interface ReadEntry {
  name: string;
  data: Buffer;
  /** Champ « extended timestamp ». */
  modifiedAt: Date;
}

/**
 * Relit une archive ZIP à partir de son index central, comme un outil d'extraction, et vérifie le
 * CRC de chaque entrée. Entrées stockées seulement.
 */
export function readZip(archive: Buffer): ReadEntry[] {
  const end = archive.length - 22;
  if (end < 0 || archive.readUInt32LE(end) !== 0x06054b50) throw new Error('Archive sans index.');
  const count = archive.readUInt16LE(end + 10);
  let position = archive.readUInt32LE(end + 16);

  return Array.from({ length: count }, () => {
    if (archive.readUInt32LE(position) !== 0x02014b50) throw new Error('Index illisible.');
    const flags = archive.readUInt16LE(position + 8);
    const method = archive.readUInt16LE(position + 10);
    const crc = archive.readUInt32LE(position + 16);
    const size = archive.readUInt32LE(position + 20);
    const nameLength = archive.readUInt16LE(position + 28);
    const extraLength = archive.readUInt16LE(position + 30);
    const local = archive.readUInt32LE(position + 42);
    const name = archive.toString('utf8', position + 46, position + 46 + nameLength);
    const modifiedAt = new Date(archive.readUInt32LE(position + 46 + nameLength + 5) * 1000);
    position += 46 + nameLength + extraLength;

    if (method !== 0 || (flags & 0x0808) !== 0x0808) throw new Error(`Entrée inattendue : ${name}`);
    const start = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28);
    const data = archive.subarray(start, start + size);
    if (crc32(data) !== crc) throw new Error(`CRC faux : ${name}`);
    return { name, data, modifiedAt };
  });
}
