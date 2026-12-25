import type { APIRoute } from 'astro';
import { getCatalogItems } from '../../lib/catalog';
import { searchItem } from '../../lib/client-items';

export const prerender = true;
export const GET: APIRoute = async () => new Response(JSON.stringify((await getCatalogItems()).map(searchItem)), {
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
});
