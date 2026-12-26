import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CoreDataDepartmentAuthority, DepartmentUnavailableError } from './department-authority.js';

let server: Server;
let baseUrl: string;
let unavailable = false;
let lastAuthorization: string | undefined;

beforeAll(async () => {
  server = createServer((req, res) => {
    lastAuthorization = req.headers.authorization;
    const send = (status: number, body?: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(body === undefined ? '' : JSON.stringify(body));
    };
    if (unavailable) return send(503, { code: 'SERVICE_UNAVAILABLE' });
    const path = req.url ?? '';
    if (path === '/api/v1/core-data/students/etu-0083') {
      return send(200, { id: 'etu-0083', departmentId: 'dep-0002' });
    }
    if (path === '/api/v1/core-data/teachers/ens-0009') {
      return send(200, { id: 'ens-0009', departmentId: 'dep-0002' });
    }
    if (path === '/api/v1/core-data/teachers/ens-0010') {
      return send(200, { id: 'ens-0010', departmentId: 'dep-0002' });
    }
    if (path === '/api/v1/core-data/departments/dep-0002') {
      return send(200, { id: 'dep-0002', headTeacherId: 'ens-0009' });
    }
    return send(404, { code: 'RESOURCE_NOT_FOUND' });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

beforeEach(() => {
  unavailable = false;
  lastAuthorization = undefined;
});

describe('CoreDataDepartmentAuthority', () => {
  it('lit le département d’un étudiant et vérifie le chef désigné par P2', async () => {
    const authority = new CoreDataDepartmentAuthority({ baseUrl });
    await expect(authority.lookup('etu-0083', 'jeton-admin')).resolves.toEqual({
      departmentId: 'dep-0002',
      isDepartmentHead: false,
    });
    expect(lastAuthorization).toBe('Bearer jeton-admin');
    await expect(authority.lookup('ens-0009')).resolves.toEqual({
      departmentId: 'dep-0002',
      isDepartmentHead: true,
    });
    await expect(authority.lookup('ens-0010')).resolves.toEqual({
      departmentId: 'dep-0002',
      isDepartmentHead: false,
    });
  });

  it('renvoie aucun département pour une personne absente ou un compte administratif', async () => {
    const authority = new CoreDataDepartmentAuthority({ baseUrl });
    await expect(authority.lookup('etu-9999')).resolves.toEqual({
      departmentId: null,
      isDepartmentHead: false,
    });
    await expect(authority.lookup('adm-0001')).resolves.toEqual({
      departmentId: null,
      isDepartmentHead: false,
    });
    await expect(authority.lookup('tst-0001')).resolves.toEqual({
      departmentId: null,
      isDepartmentHead: false,
    });
  });

  it('échoue explicitement si P2 est indisponible', async () => {
    unavailable = true;
    const authority = new CoreDataDepartmentAuthority({ baseUrl });
    await expect(authority.lookup('ens-0009')).rejects.toBeInstanceOf(DepartmentUnavailableError);
    const offline = new CoreDataDepartmentAuthority({
      baseUrl: 'http://127.0.0.1:1/api/v1',
      timeoutMs: 500,
    });
    await expect(offline.lookup('ens-0009')).rejects.toBeInstanceOf(DepartmentUnavailableError);
  });
});
