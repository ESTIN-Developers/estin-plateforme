import { NextResponse } from 'next/server';

/**
 * Redirection sans cache. Une adresse locale (`/pfe…`, `/connexion…`) reste relative : elle ne
 * dépend pas de l'adresse sous laquelle le serveur se voit (derrière un relais).
 */
export function redirectTo(location: string, status: 302 | 303 = 303): NextResponse {
  return new NextResponse(null, {
    status,
    headers: { Location: location, 'Cache-Control': 'no-store' },
  });
}
