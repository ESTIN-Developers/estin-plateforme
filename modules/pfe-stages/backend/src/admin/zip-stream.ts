import { crc32 } from 'node:zlib';

export interface ZipEntry {
  name: string;
  modifiedAt: Date;
  content: AsyncIterable<Buffer> | Iterable<Buffer>;
}

/** Tailles et CRC après les données (bit 3) ; noms en UTF-8 (bit 11). */
const FLAGS = 0x0808;
const VERSION = 20;
const STORED = 0;

/** Champs d'un enregistrement ZIP, en little-endian : `[largeur en octets, valeur]`. */
function fields(...values: [2 | 4, number][]): Buffer {
  const buffer = Buffer.alloc(values.reduce((total, [width]) => total + width, 0));
  let offset = 0;
  for (const [width, value] of values) offset = buffer.writeUIntLE(value, offset, width);
  return buffer;
}

/** Date au format MS-DOS, à 2 secondes près et sans fuseau : on l'écrit en UTC. */
function dosDateTime(date: Date): Buffer {
  const time =
    (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | (date.getUTCSeconds() >> 1);
  const day =
    ((date.getUTCFullYear() - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate();
  return fields([2, time], [2, day]);
}

/** Champ « extended timestamp » : l'instant exact, que les outils affichent à l'heure locale. */
const timestampField = (date: Date) =>
  Buffer.concat([
    fields([2, 0x5455], [2, 5]),
    Buffer.from([1]),
    fields([4, Math.floor(date.getTime() / 1000)]),
  ]);

/**
 * Archive ZIP produite au fil de l'eau, sans rien garder que l'index final. Les entrées sont
 * stockées sans compression (les PDF le sont déjà). Pas de ZIP64 : moins de 4 Gio au total. Une
 * erreur en cours de lecture laisse l'archive sans index, donc refusée par tous les outils.
 */
export async function* zipStream(entries: Iterable<ZipEntry>): AsyncGenerator<Buffer> {
  const directory: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const extra = timestampField(entry.modifiedAt);
    const common = Buffer.concat([
      fields([2, VERSION], [2, FLAGS], [2, STORED]),
      dosDateTime(entry.modifiedAt),
    ]);
    const lengths = fields([2, name.length], [2, extra.length]);
    const header = Buffer.concat([
      fields([4, 0x04034b50]),
      common,
      fields([4, 0], [4, 0], [4, 0]),
      lengths,
      name,
      extra,
    ]);
    yield header;

    let crc = 0;
    let size = 0;
    for await (const chunk of entry.content) {
      crc = crc32(chunk, crc);
      size += chunk.length;
      yield chunk;
    }
    const sizes = fields([4, crc], [4, size], [4, size]);
    const descriptor = Buffer.concat([fields([4, 0x08074b50]), sizes]);
    yield descriptor;

    directory.push(
      Buffer.concat([
        fields([4, 0x02014b50], [2, VERSION]),
        common,
        sizes,
        lengths,
        // Ni commentaire, ni autre volume, ni attributs.
        fields([2, 0], [2, 0], [2, 0], [4, 0], [4, offset]),
        name,
        extra,
      ]),
    );
    offset += header.length + size + descriptor.length;
  }
  const index = Buffer.concat(directory);
  yield index;
  const count = directory.length;
  yield fields(
    [4, 0x06054b50],
    [2, 0],
    [2, 0],
    [2, count],
    [2, count],
    [4, index.length],
    [4, offset],
    [2, 0],
  );
}
