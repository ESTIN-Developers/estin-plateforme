import { describe, expect, it } from 'vitest';
import { attachmentDisposition, cleanFileName } from './file-name.js';

describe('nom de fichier enregistré', () => {
  it.each([
    ['garde les espaces et les accents', 'Mémoire final v2.pdf', 'Mémoire final v2.pdf'],
    ['garde l’arabe', 'مذكرة التخرج.pdf', 'مذكرة التخرج.pdf'],
    ['retire un chemin', '/etc/passwd', 'passwd'],
    ['retire une remontée de dossier', '../../secret/mémoire.pdf', 'mémoire.pdf'],
    ['retire un chemin Windows', 'C:\\Users\\moi\\mémoire.pdf', 'mémoire.pdf'],
    ['retire un chemin mêlé', 'a/b\\c/d.pdf', 'd.pdf'],
    ['retire les caractères de contrôle', 'mem\u0000oi\r\nre\t.pdf', 'memoire.pdf'],
    ['retire les séparateurs de ligne', 'a\u2028b.pdf', 'ab.pdf'],
    ['retire les octets illisibles', 'm\uFFFD\uFFFDemoire.pdf', 'memoire.pdf'],
    ['rogne les espaces', '  x.pdf  ', 'x.pdf'],
    ['remplace un nom vide', '', 'document.pdf'],
    ['remplace un nom blanc', '   ', 'document.pdf'],
    ['remplace « . »', '.', 'document.pdf'],
    ['remplace « .. »', '..', 'document.pdf'],
    ['remplace un chemin seul', 'dossier/', 'document.pdf'],
  ])('%s', (_rule, sent, kept) => {
    expect(cleanFileName(sent)).toBe(kept);
  });

  it('coupe à 255 caractères en gardant l’extension', () => {
    const cut = cleanFileName(`${'é'.repeat(300)}.pdf`);
    expect([...cut]).toHaveLength(255);
    expect(cut.endsWith('é.pdf')).toBe(true);
    expect([...cleanFileName('😀'.repeat(300))]).toHaveLength(255);
  });
});

describe('en-tête de téléchargement', () => {
  it('donne le nom exact en UTF-8 et un repli ASCII', () => {
    expect(attachmentDisposition("Mémoire d'été (v2).pdf")).toBe(
      `attachment; filename="Memoire d'ete (v2).pdf"; ` +
        "filename*=UTF-8''M%C3%A9moire%20d%27%C3%A9t%C3%A9%20%28v2%29.pdf",
    );
  });

  it('ne laisse pas un nom sortir des guillemets', () => {
    expect(attachmentDisposition('a"; x=\\.pdf')).toContain('filename="a_; x=_.pdf";');
  });
});
