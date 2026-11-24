import { Request } from 'express';

/**
 * Détermine si la requête attend une réponse JSON plutôt qu'une vue HTML ou une redirection.
 */
export function wantsJson(req: Request): boolean {
  const accept = req.headers.accept || '';
  return req.xhr || accept.includes('application/json') || req.is('application/json') === 'application/json';
}

/**
 * Échappe les caractères spéciaux HTML pour éviter les injections XSS dans le fallback HTML.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
