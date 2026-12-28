import { describe, expect, it } from 'vitest';
import { readZip } from '../testing/zip.js';
import { zipStream, type ZipEntry } from './zip-stream.js';

const AT = new Date('2027-06-20T09:30:12Z');

async function collect(entries: ZipEntry[]): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of zipStream(entries)) chunks.push(chunk);
  return Buffer.concat(chunks);
}

const entry = (name: string, ...content: string[]): ZipEntry => ({
  name,
  modifiedAt: AT,
  content: content.map((text) => Buffer.from(text)),
});

describe('zipStream', () => {
  it('se relit : noms en UTF-8, contenu en plusieurs morceaux, date et CRC', async () => {
    const archive = await collect([entry('mémoire.pdf', '%PDF-', 'suite'), entry('vide.txt')]);
    expect(readZip(archive)).toEqual([
      { name: 'mémoire.pdf', data: Buffer.from('%PDF-suite'), modifiedAt: AT },
      { name: 'vide.txt', data: Buffer.alloc(0), modifiedAt: AT },
    ]);
  });

  it('ne lit l’entrée suivante qu’après avoir rendu la précédente', async () => {
    const read: string[] = [];
    function* source(name: string) {
      read.push(name);
      yield Buffer.from(name);
    }
    const output = zipStream(
      ['a', 'b'].map((name) => ({ name, modifiedAt: AT, content: source(name) })),
    );
    await output.next();
    await output.next();
    expect(read).toEqual(['a']);
  });

  it('une lecture qui échoue laisse une archive sans index', async () => {
    function* broken() {
      yield Buffer.from('début');
      throw new Error('disque illisible');
    }
    const chunks: Buffer[] = [];
    const read = async () => {
      const entries = [entry('a', 'entière'), { name: 'b', modifiedAt: AT, content: broken() }];
      for await (const chunk of zipStream(entries)) chunks.push(chunk);
    };
    await expect(read()).rejects.toThrow('disque illisible');
    expect(() => readZip(Buffer.concat(chunks))).toThrow('Archive sans index.');
  });
});
