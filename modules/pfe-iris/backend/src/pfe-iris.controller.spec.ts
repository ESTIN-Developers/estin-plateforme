import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './testing/test-app.js';

describe('PfeIrisController (Phase 1)', () => {
  let test: TestApp;

  beforeAll(async () => {
    test = await createTestApp();
  });

  afterAll(() => test.app.close());

  it('expose la sonde de santé publique', async () => {
    const response = await test.call(undefined, 'get', '/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('refuse une route inconnue sans jeton (401) ou au format commun', async () => {
    const response = await test.call(undefined, 'get', '/inconnue');
    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ code: 'ROUTE_NOT_FOUND' });
  });
});
