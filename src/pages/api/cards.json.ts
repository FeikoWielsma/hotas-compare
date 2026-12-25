import type { APIRoute } from 'astro';
import { getCatalogItems } from '../../lib/catalog';
import { cardItem } from '../../lib/client-items';

export const prerender = true;
/** Every card's data, fetched by the homepage after its first cards are on screen. */
export const GET: APIRoute = async () => new Response(JSON.stringify((await getCatalogItems()).map(cardItem)), {
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
});
