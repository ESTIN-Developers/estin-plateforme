import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';

/**
 * Sérialise les mutations qui partagent un invariant global (dernier administrateur actif).
 * Réentrant dans une même chaîne asynchrone. Suffisant pour une instance de l'API ; en cas de
 * plusieurs instances, une coordination partagée serait nécessaire (limite documentée dans
 * A1-roles.md).
 */
@Injectable()
export class AccountMutationLock {
  private readonly tails = new Map<string, Promise<void>>();
  private readonly held = new AsyncLocalStorage<Set<string>>();

  async runExclusive<T>(key: string, task: () => Promise<T>): Promise<T> {
    const alreadyHeld = this.held.getStore();
    if (alreadyHeld?.has(key)) {
      return task();
    }
    const previous = this.tails.get(key) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => current);
    this.tails.set(key, tail);
    await previous;
    const nextHeld = new Set(alreadyHeld ?? []);
    nextHeld.add(key);
    try {
      return await this.held.run(nextHeld, task);
    } finally {
      release();
      if (this.tails.get(key) === tail) {
        this.tails.delete(key);
      }
    }
  }
}
