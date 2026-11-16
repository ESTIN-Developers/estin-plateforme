import { createPublicKey, type JsonWebKey, type KeyObject } from 'node:crypto';

/** Fournit la clé publique de signature correspondant au `kid` d'un jeton. */
export interface KeyResolver {
  /** `undefined` si la clé est inconnue. Lève `KeyResolutionError` si la source ne répond pas. */
  getKey(kid: string): Promise<KeyObject | undefined>;
}

export interface JsonWebKeySet {
  keys: (JsonWebKey & { kid?: string; use?: string })[];
}

/** Les clés publiques ne peuvent pas être obtenues (Keycloak arrêté, réseau…). */
export class KeyResolutionError extends Error {
  override name = 'KeyResolutionError';
}

/** Ne garde que les clés RSA de signature identifiées par un `kid`. */
export function toKeyMap(jwks: JsonWebKeySet): Map<string, KeyObject> {
  const keys = new Map<string, KeyObject>();
  for (const jwk of Array.isArray(jwks?.keys) ? jwks.keys : []) {
    if (jwk.kty !== 'RSA' || typeof jwk.kid !== 'string' || (jwk.use && jwk.use !== 'sig')) {
      continue;
    }
    keys.set(jwk.kid, createPublicKey({ key: jwk, format: 'jwk' }));
  }
  return keys;
}

/** Jeu de clés fixe (tests). */
export class StaticJwks implements KeyResolver {
  private readonly keys: Map<string, KeyObject>;

  constructor(jwks: JsonWebKeySet) {
    this.keys = toKeyMap(jwks);
  }

  async getKey(kid: string): Promise<KeyObject | undefined> {
    return this.keys.get(kid);
  }
}

export interface RemoteJwksOptions {
  /** Délai minimal entre deux rechargements déclenchés par un `kid` inconnu. */
  minRefreshIntervalMs?: number;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

/**
 * Clés publiques de Keycloak, mises en cache. Rechargées quand un jeton présente un `kid`
 * inconnu (rotation des clés), au plus une fois par `minRefreshIntervalMs`.
 */
export class RemoteJwks implements KeyResolver {
  private keys = new Map<string, KeyObject>();
  private lastLoadedAt = Number.NEGATIVE_INFINITY;
  private loading: Promise<void> | undefined;
  private readonly minRefreshIntervalMs: number;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  constructor(
    private readonly url: string,
    options: RemoteJwksOptions = {},
  ) {
    this.minRefreshIntervalMs = options.minRefreshIntervalMs ?? 30_000;
    this.timeoutMs = options.timeoutMs ?? 5_000;
    this.fetchFn = options.fetch ?? fetch;
  }

  async getKey(kid: string): Promise<KeyObject | undefined> {
    const known = this.keys.get(kid);
    if (known) {
      return known;
    }
    if (Date.now() - this.lastLoadedAt >= this.minRefreshIntervalMs) {
      await this.reload();
    }
    return this.keys.get(kid);
  }

  private reload(): Promise<void> {
    this.loading ??= this.load().finally(() => {
      this.loading = undefined;
    });
    return this.loading;
  }

  private async load(): Promise<void> {
    let body: JsonWebKeySet;
    try {
      const response = await this.fetchFn(this.url, {
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      body = (await response.json()) as JsonWebKeySet;
    } catch (error) {
      throw new KeyResolutionError(
        `Clés publiques indisponibles (${this.url}) : ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    this.keys = toKeyMap(body);
    this.lastLoadedAt = Date.now();
  }
}
