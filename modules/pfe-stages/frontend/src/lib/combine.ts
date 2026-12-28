import type { Resource } from './use-api';

type DataOf<R> = { [K in keyof R]: R[K] extends Resource<infer T> ? T : never };

/** Plusieurs lectures dont une page a besoin ensemble, vues comme une seule. */
export function combine<R extends Record<string, Resource<unknown>>>(
  resources: R,
): Resource<DataOf<R>> {
  const entries = Object.entries(resources);
  const complete = entries.every(([, resource]) => resource.data !== undefined);
  return {
    data: complete
      ? (Object.fromEntries(entries.map(([key, resource]) => [key, resource.data])) as DataOf<R>)
      : undefined,
    error: entries.find(([, resource]) => resource.error)?.[1].error,
    loading: entries.some(([, resource]) => resource.loading),
    reload: () => entries.forEach(([, resource]) => resource.reload()),
  };
}
