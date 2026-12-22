import type { CatalogItem } from './catalog';
import type { SearchItem } from './client-items';

async function json<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.json();
}

/** Fetch once per page and share the result; a failed request may be retried by the next caller. */
function once<T>(cache: Map<string, Promise<T>>, url: string): Promise<T> {
  let request = cache.get(url);
  if (!request) {
    request = json<T>(url);
    request.catch(() => cache.delete(url));
    cache.set(url, request);
  }
  return request;
}

const index = new Map<string, Promise<SearchItem[]>>();
const items = new Map<string, Promise<CatalogItem>>();
/** Names, prices and photos of every product, for search, the compare tray and the compare picker. */
export const loadSearchIndex = () => once(index, '/api/search.json');
/** Everything the comparison table shows about one product. */
export const loadItem = (id: string) => once(items, `/api/items/${id}.json`);
