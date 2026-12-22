import { parse, stringify } from 'yaml';
import { VAT_RATES } from './derive.ts';
import { PriceHistorySchema, type Region } from './schema.ts';

/**
 * Store price feeds: turn a stored price URL into a machine-readable request, and read the
 * current price back out. Pure functions; the network lives in scripts/refresh-prices.ts.
 *
 * Supported: Shopify product JSON (VKB US), WooCommerce Store API (flightsimcontrols EU/UK),
 * the WINCTRL shop API (EU/UK/US) and whole-catalogue Shopify JSON (VIRPIL EU/UK/US).
 */

export type FeedKind = 'shopify' | 'shopify-catalog' | 'woocommerce' | 'winctrl';
/** Price moves bigger than this are reported for review instead of written (likely a wrong link or a deposit). */
export const MAX_AUTO_CHANGE = 0.25;
/**
 * Tighter limit for a price that switches between ex-VAT and incl-VAT. Reading the wrong tax basis shows up
 * as a move of 17% or more, so it is always held for review.
 */
export const MAX_BASIS_CHANGE = 0.12;

export interface FeedRequest { kind: FeedKind; url: string; method: 'GET' | 'POST'; body?: string; headers?: Record<string, string>; /** Product to find in a whole-catalogue response, most likely handle first. */ handles?: string[] }
export type FeedResult =
  | { ok: true; amount: number; currency?: string; inStock?: boolean; /** Set when the store states its tax basis. */ inclVat?: boolean; /** The product's current address, when the stored one is outdated. */ url?: string }
  | { ok: false; reason: string; ambiguous?: boolean };

const shopifyHosts = new Set(['vkbsimcontrollers.com']);
const wooHosts = new Set(['flightsimcontrols.com', 'flightsimcontrols.co.uk']);
// us.winwingsim.com redirects to winctrl.com, which serves the US prices.
const winctrlApiHost: Record<string, string> = { 'eu.winctrl.com': 'eu.winctrl.com', 'uk.winctrl.com': 'uk.winctrl.com', 'winctrl.com': 'winctrl.com', 'us.winwingsim.com': 'winctrl.com' };
/** VIRPIL moved from Magento to one Shopify store per region in late 2026. The old hosts still redirect shoppers. */
const virpilHosts: Record<string, string> = {
  'virpil-controls.eu': 'eu.virpil-controls.com', 'eu.virpil-controls.com': 'eu.virpil-controls.com',
  'virpil-controls.co.uk': 'uk.virpil-controls.com', 'uk.virpil-controls.com': 'uk.virpil-controls.com',
  'virpil-controls.us.com': 'us.virpil-controls.com', 'us.virpil-controls.com': 'us.virpil-controls.com',
};
/** Products VIRPIL renamed in the move; other handles only lost their `vpc-` prefix, if anything. */
const virpilRenames: Record<string, string> = {
  'cdt-aeromax-lz-flightstick-omnithrottle': 'cdt-aeromax-lz-flightstick', 'cdt-aeromax-rz-flightstick-omnithrottle': 'cdt-aeromax-rz-flightstick',
  'vector-emc-panel': 'vector-engine-mcp', 'vector-gmc-panel': 'vector-gear-mcp', 'vector-lmc-panel': 'vector-lighting-mcp',
  'vpc-control-panel-1': 'universal-control-panel-1', 'vpc-control-panel-2': 'universal-control-panel-2',
};

export function feedRequest(priceUrl: string): FeedRequest | null {
  let url: URL;
  try { url = new URL(priceUrl); } catch { return null; }
  const host = url.hostname.replace(/^www\./, '');
  if (shopifyHosts.has(host)) {
    const handle = url.pathname.match(/^\/products\/([^/]+)\/?$/)?.[1];
    if (!handle) return null;
    const variant = url.searchParams.get('variant');
    return { kind: 'shopify', method: 'GET', url: `https://${host}/products/${handle}.json${variant ? `?variant=${variant}` : ''}` };
  }
  if (wooHosts.has(host)) {
    const slug = url.pathname.match(/^\/product\/([^/]+)\/?$/)?.[1];
    return slug ? { kind: 'woocommerce', method: 'GET', url: `https://${host}/wp-json/wc/store/v1/products?slug=${encodeURIComponent(slug)}` } : null;
  }
  if (host in winctrlApiHost) {
    const id = url.pathname.match(/^\/p\/(\d+)\.html$/)?.[1] ?? url.searchParams.get('id');
    if (!id || !/^\d+$/.test(id)) return null;
    const sku = url.searchParams.get('sku_id');
    return { kind: 'winctrl', method: 'GET', url: `https://${winctrlApiHost[host]}/home/shop/get?id=${id}${sku ? `&sku_id=${sku}` : ''}`, headers: { 'X-Requested-With': 'XMLHttpRequest' } };
  }
  if (host in virpilHosts) {
    const handle = url.pathname.match(/^\/(?:products\/)?([^/]+?)(?:\.html)?\/?$/)?.[1];
    // One request returns the whole store, which its rate limit needs: a lookup per product is refused.
    return handle ? { kind: 'shopify-catalog', method: 'GET', url: `https://${virpilHosts[host]}/products.json?limit=250`, handles: [handle, handle.replace(/^vpc-/, ''), ...(virpilRenames[handle] ? [virpilRenames[handle]] : [])] } : null;
  }
  return null;
}

const round = (n: number) => Math.round(n * 100) / 100;

export function parseFeed(request: FeedRequest, body: unknown): FeedResult {
  try {
    if (request.kind === 'shopify') {
      const variants: { id: number; price: string; available?: boolean }[] = (body as any)?.product?.variants ?? [];
      if (!variants.length) return { ok: false, reason: 'no variants in product JSON' };
      const wanted = new URL(request.url).searchParams.get('variant');
      const pick = wanted ? variants.find((v) => String(v.id) === wanted) : undefined;
      if (wanted && !pick) return { ok: false, reason: `variant ${wanted} not found` };
      const prices = [...new Set(variants.map((v) => Number(v.price)))];
      if (!pick && prices.length > 1) return { ok: false, ambiguous: true, reason: `${variants.length} variants priced ${Math.min(...prices)}-${Math.max(...prices)}; add ?variant= to the URL` };
      const chosen = pick ?? variants[0];
      return { ok: true, amount: round(Number(chosen.price)), ...(chosen.available != null ? { inStock: chosen.available } : {}) };
    }
    if (request.kind === 'woocommerce') {
      const product = Array.isArray(body) ? body[0] : undefined;
      if (!product) return { ok: false, reason: 'product slug not found' };
      const p = product.prices, unit = 10 ** (p?.currency_minor_unit ?? 2);
      const min = Number(p?.price_range?.min_amount ?? p?.price), max = Number(p?.price_range?.max_amount ?? p?.price);
      if (min !== max) return { ok: false, ambiguous: true, reason: `variable product priced ${min / unit}-${max / unit} ${p.currency_code}` };
      return { ok: true, amount: round(Number(p.price) / unit), currency: p.currency_code, inStock: product.is_in_stock };
    }
    if (request.kind === 'winctrl') {
      const data = (body as any)?.data;
      if (!data || data.price == null) return { ok: false, reason: 'no price in shop API response' };
      const wanted = new URL(request.url).searchParams.get('sku_id');
      if (wanted && String(data.now_sku?.id) !== wanted) return { ok: false, reason: `SKU ${wanted} not returned` };
      return { ok: true, amount: round(Number(data.price)), inStock: Number(data.total_stock) > 0 };
    }
    const catalog: { handle: string; variants: { price: string; available?: boolean }[] }[] = (body as any)?.products ?? [];
    if (!catalog.length) return { ok: false, reason: 'store catalogue is empty' };
    const product = request.handles?.map((handle) => catalog.find((entry) => entry.handle === handle)).find(Boolean);
    if (!product) return { ok: false, reason: 'no longer in the store catalogue' };
    const prices = [...new Set(product.variants.map((v) => Number(v.price)))];
    if (prices.length !== 1) return { ok: false, ambiguous: true, reason: `${product.variants.length} variants priced ${Math.min(...prices)}-${Math.max(...prices)}` };
    const store = new URL(request.url);
    return {
      ok: true, amount: round(prices[0]), inStock: product.variants.some((v) => v.available), url: `${store.origin}/products/${product.handle}`,
      // The EU store began quoting VAT in the move. The UK and US stores still list the ex-tax amounts they always did.
      ...(store.hostname.startsWith('eu.') ? { inclVat: true } : {}),
    };
  } catch (error) {
    return { ok: false, reason: `unreadable response: ${(error as Error).message}` };
  }
}

/** Relative change on a like-for-like tax basis, and whether that is too big to write without a person looking at it. */
export function priceMove(stored: { amount: number; incl_vat: boolean; region: Region }, feed: { amount: number; inclVat?: boolean }) {
  const basisChanged = feed.inclVat !== undefined && feed.inclVat !== stored.incl_vat;
  const vat = basisChanged ? 1 + (VAT_RATES[stored.region] ?? 0) : 1;
  const change = feed.amount / (stored.amount * (feed.inclVat ? vat : 1 / vat)) - 1;
  return { change, basisChanged, suspicious: Math.abs(change) > (basisChanged ? MAX_BASIS_CHANGE : MAX_AUTO_CHANGE) };
}

/**
 * Update one price entry in a YAML file's text without reformatting the rest of the file.
 * Finds the `- region: <region>` list item whose `url:` matches, then rewrites its amount,
 * verified date and source lines, plus the address and tax basis when the store reports new ones.
 * Returns null when no such entry exists.
 */
export function updatePriceText(text: string, region: string, url: string, amount: number, verified: string, found: { url?: string; inclVat?: boolean } = {}): string | null {
  const lines = text.split(/\r?\n/);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  for (let start = 0; start < lines.length; start++) {
    const head = lines[start].match(/^(\s*)- region: (\S+)\s*$/);
    if (!head || head[2] !== region) continue;
    const indent = head[1] + '  ';
    let end = start + 1;
    while (end < lines.length && lines[end].startsWith(indent) && !lines[end].startsWith(`${head[1]}- `)) end++;
    const block = lines.slice(start, end);
    const field = (key: string) => block.findIndex((line, i) => (i === 0 ? line.replace(/^(\s*)- /, '$1  ') : line).startsWith(`${indent}${key}:`));
    const urlAt = field('url');
    if (urlAt < 0 || block[urlAt].split('url:')[1].trim().replace(/^['"]|['"]$/g, '') !== url) continue;
    const removeField = (target: string[], key: string) => {
      const at = target.findIndex((line) => line.startsWith(`${indent}${key}:`));
      if (at < 0) return;
      let after = at + 1;
      while (after < target.length && (target[after].startsWith(`${indent}  `) || target[after].startsWith(`${indent}- `))) after++;
      target.splice(at, after - at);
    };
    const set = (key: string, value: string) => {
      const at = field(key);
      if (at > 0) block[at] = `${indent}${key}: ${value}`;
      else block.push(`${indent}${key}: ${value}`);
    };
    // Parse the matching entry so nested history fields cannot shadow current values.
    const previous = parse(block.join('\n'))[0];
    const basisChanged = found.inclVat !== undefined && found.inclVat !== (previous.incl_vat ?? true);
    // Amounts on another tax basis are not comparable, so history starts again.
    if (basisChanged) removeField(block, 'history');
    else if (previous.amount !== amount) {
      const history = [...PriceHistorySchema.parse(previous.history ?? []), { amount: previous.amount, verified: previous.verified }];
      const unique = history.filter((entry, index) => !history.slice(index + 1).some(
        (later) => later.amount === entry.amount && later.verified === entry.verified,
      ));
      // Dates must be quoted: Astro's YAML parser turns bare ones into Date objects, which the schema rejects.
      const nextHistory = PriceHistorySchema.parse(unique.slice(-10));
      removeField(block, 'history');
      block.push(...stringify({ history: nextHistory }, { defaultStringType: 'QUOTE_SINGLE', defaultKeyType: 'PLAIN' }).trimEnd().split('\n').map((line) => indent + line));
    }
    set('amount', String(amount));
    set('verified', `'${verified}'`);
    set('source', 'feed');
    if (basisChanged) set('incl_vat', String(found.inclVat));
    if (found.url && found.url !== url) { set('url', found.url); set('store', new URL(found.url).hostname.replace(/^www\./, '')); }
    lines.splice(start, end - start, ...block);
    return lines.join(eol);
  }
  return null;
}
