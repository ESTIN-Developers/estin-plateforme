import { describe, expect, it } from 'vitest';
import { DEFAULT_FILES_DIR, loadConfig } from './env.js';

const VALID_DATABASE_URL = 'postgresql://estin:estin-dev@localhost:5432/estin?schema=core_data';

describe('loadConfig', () => {
  it('applique les valeurs par défaut', () => {
    const config = loadConfig({ DATABASE_URL: VALID_DATABASE_URL });

    expect(config).toEqual({
      port: 3333,
      databaseUrl: VALID_DATABASE_URL,
      identityIssuerUrl: 'http://localhost:8080/realms/estin',
      logLevel: 'info',
      filesDir: DEFAULT_FILES_DIR,
    });
  });

  it('accepte un dossier de stockage explicite', () => {
    const config = loadConfig({
      DATABASE_URL: VALID_DATABASE_URL,
      CORE_DATA_FILES_DIR: './var/files',
    });

    expect(config.filesDir).toMatch(/var[\\/]files$/);
  });

  it('refuse une configuration incomplète en listant toutes les erreurs', () => {
    expect(() => loadConfig({ PORT: 'abc', LOG_LEVEL: 'trace' })).toThrowError(
      /PORT doit être un entier[\s\S]*DATABASE_URL est obligatoire[\s\S]*LOG_LEVEL doit valoir/,
    );
  });

  it('refuse une URL de base qui n’est pas PostgreSQL', () => {
    expect(() => loadConfig({ DATABASE_URL: 'mysql://localhost/estin' })).toThrowError(
      /DATABASE_URL doit commencer par postgresql:\/\//,
    );
  });

  it('refuse un port hors bornes', () => {
    expect(() => loadConfig({ DATABASE_URL: VALID_DATABASE_URL, PORT: '70000' })).toThrowError(
      /PORT doit être un entier/,
    );
  });
});
