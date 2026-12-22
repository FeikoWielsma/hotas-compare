import type { APIRoute, GetStaticPaths } from 'astro';
import { getCatalogItems, type CatalogItem } from '../../../lib/catalog';

/** One file per product, so a comparison downloads the products in it rather than the whole catalog. */
export const prerender = true;
export const getStaticPaths = (async () => (await getCatalogItems()).map((item) => ({ params: { id: item.id }, props: { item } }))) satisfies GetStaticPaths;
export const GET: APIRoute<{ item: CatalogItem }> = ({ props }) => new Response(JSON.stringify(props.item), {
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
});
