import { describe, expect, it } from 'vitest';
import { escapeLike, frenchList, readableSize } from './text.js';

describe('textes', () => {
  it('escapeLike : %, _ et \\ cherchés tels quels dans un LIKE (contains de Prisma)', () => {
    expect(escapeLike('PFE-2027')).toBe('PFE-2027');
    expect(escapeLike('100%_a\\b')).toBe('100\\%\\_a\\\\b');
  });

  it('readableSize : en Mo dès 1 Mo (une décimale), sinon en Ko (1 Ko au moins)', () => {
    expect(readableSize(1.5 * 1024 * 1024)).toBe('1,5 Mo');
    expect(readableSize(20 * 1024 * 1024)).toBe('20 Mo');
    expect(readableSize(1024 * 1024)).toBe('1 Mo');
    expect(readableSize(300 * 1024)).toBe('300 Ko');
    expect(readableSize(40)).toBe('1 Ko');
  });

  it('frenchList : « a », « a et b », « a, b et c »', () => {
    expect(frenchList([])).toBe('');
    expect(frenchList(['a'])).toBe('a');
    expect(frenchList(['a', 'b'])).toBe('a et b');
    expect(frenchList(['a', 'b', 'c'])).toBe('a, b et c');
  });
});
