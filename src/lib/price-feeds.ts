import { parse } from 'yaml';
import { VAT_RATES } from './derive.ts';
import { PriceHistorySchema, type Availability, type Region } from './schema.ts';
import { setYaml } from './yaml-edit.ts';

/**
 * Store price feeds: turn a stored price URL into a machine-readable request, and read the
 * current price back out. Pure functions; the network lives in scripts/refresh-prices.ts.
 *
 * A listing that sells several variants at different prices never yields a price unless the stored
 * URL pins one: a store's default variant changes without notice, and differs per region.
 *   Shopify      ?variant=<id>       whole catalogue in one request (VKB US, Honeycomb, VIRPIL)
 *   WooCommerce  #variant=<id>       flightsimcontrols EU/UK; the store itself ignores the fragment
 *   WINCTRL      &sku_id=<id>        shop API, EU/UK/US
 */
export type FeedKind = 'shopify' | 'woocommerce' | 'winctrl';
/** Price moves bigger than this are reported for review instead of written (likely a wrong link or a deposit). */
export const MAX_AUTO_CHANGE = 0.25;
/**
 * Tighter limit for a price that switches between ex-VAT and incl-VAT. Reading the wrong tax basis shows up
 * as a move of 17% or more, so it is always held for review.
 */
export const MAX_BASIS_CHANGE = 0.12;

export interface FeedRequest { kind: FeedKind; url: string; headers?: Record<string, string>; /** Product to find in a whole-catalogue response, most likely handle first. */ handles?: string[]; variant?: string; /** Page a shopper lands on; the catalogue handle is appended for stores that moved. */ page?: string }
export type FeedResult =
  | ({ ok: true; currency?: string } & PriceObservation)
  | { ok: false; reason: string; ambiguous?: boolean };

/** Stores whose terms of use forbid automated access. Remove a host here once its owner has given permission. */
const pausedStores = [/(^|\.)virpil-controls\.(com|eu|co\.uk|us\.com)$/];
export const isPausedStore = (url: string) => pausedStores.some((host) => host.test(new URL(url).hostname));

/** Regional shops of WINCTRL. winctrl.com is its "Global Shipping" store, which ships from China with tax extra; ea is the US one. */
const winctrlHosts = ['eu.winctrl.com', 'uk.winctrl.com', 'ea.winctrl.com'];
const wooHosts = ['flightsimcontrols.com', 'flightsimcontrols.co.uk'];
/** VIRPIL moved from Magento to one Shopify store per region in late 2026. The old hosts still redirect shoppers. */
const virpilHosts: Record<string, string> = {
  'virpil-controls.eu': 'eu.virpil-controls.com', 'virpil-controls.co.uk': 'uk.virpil-controls.com', 'virpil-controls.us.com': 'us.virpil-controls.com',
};
const shopifyHosts = ['vkbsimcontrollers.com', 'flyhoneycomb.com', 'eu.flyhoneycomb.com', 'eu.virpil-controls.com', 'uk.virpil-controls.com', 'us.virpil-controls.com'];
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
  const store = virpilHosts[host] ?? host;
  if (shopifyHosts.includes(store)) {
    const handle = url.pathname.match(/^\/(?:products\/)?([^/]+?)(?:\.html)?\/?$/)?.[1];
    if (!handle) return null;
    // Honeycomb's EU store prices by the visitor's country, so the stored URL pins one.
    const country = url.searchParams.get('country'), variant = url.searchParams.get('variant');
    return {
      kind: 'shopify', url: `https://${store}/products.json?limit=250${country ? `&country=${country}` : ''}`,
      handles: store.endsWith('virpil-controls.com') ? [handle, handle.replace(/^vpc-/, ''), ...(virpilRenames[handle] ? [virpilRenames[handle]] : [])] : [handle],
      ...(variant ? { variant } : {}), ...(store !== host ? { page: `https://${store}/products/` } : {}),
    };
  }
  if (wooHosts.includes(host)) {
    const variant = url.hash.match(/^#variant=(\d+)$/)?.[1], slug = url.pathname.match(/^\/product\/([^/]+)\/?$/)?.[1];
    const api = `https://${host}/wp-json/wc/store/v1/products`;
    return variant ? { kind: 'woocommerce', url: `${api}/${variant}`, variant } : slug ? { kind: 'woocommerce', url: `${api}?slug=${encodeURIComponent(slug)}` } : null;
  }
  if (winctrlHosts.includes(host)) {
    const id = url.pathname.match(/^\/p\/(\d+)\.html$/)?.[1] ?? url.searchParams.get('id');
    if (!id || !/^\d+$/.test(id)) return null;
    const variant = url.searchParams.get('sku_id') ?? undefined;
    return { kind: 'winctrl', url: `https://${host}/home/shop/get?id=${id}${variant ? `&sku_id=${variant}` : ''}`, headers: { 'X-Requested-With': 'XMLHttpRequest' }, variant };
  }
  return null;
}

const round = (n: number) => Math.round(n * 100) / 100;
/** The normal price, only when it is really above what is charged today. */
const normalPrice = (normal: unknown, amount: number) => Number(normal) > amount ? { listAmount: round(Number(normal)) } : {};
const stock = (available: boolean | undefined): { availability?: Availability } => available === undefined ? {} : { availability: available ? 'in_stock' : 'out_of_stock' };

export function parseFeed(request: FeedRequest, body: unknown): FeedResult {
  try {
    const result = request.kind === 'shopify' ? parseShopify(request, body) : request.kind === 'woocommerce' ? parseWoo(request, body) : parseWinctrl(request, body);
    return result.ok && !(result.amount > 0) ? { ok: false, reason: 'store returned no usable price' } : result;
  } catch (error) {
    return { ok: false, reason: `unreadable response: ${(error as Error).message}` };
  }
}

function parseShopify(request: FeedRequest, body: unknown): FeedResult {
  const catalog: { handle: string; variants: { id: number; price: string; compare_at_price?: string | null; available?: boolean }[] }[] = (body as any)?.products ?? [];
  if (!catalog.length) return { ok: false, reason: 'store catalogue is empty' };
  const product = request.handles?.map((handle) => catalog.find((entry) => entry.handle === handle)).find(Boolean);
  if (!product) return { ok: false, reason: 'no longer in the store catalogue' };
  const pinned = request.variant && product.variants.find((variant) => String(variant.id) === request.variant);
  if (request.variant && !pinned) return { ok: false, reason: `variant ${request.variant} not found` };
  const amounts = [...new Set(product.variants.map((variant) => Number(variant.price)))];
  if (!pinned && amounts.length > 1) return { ok: false, ambiguous: true, reason: `${product.variants.length} variants priced ${Math.min(...amounts)}-${Math.max(...amounts)}; add ?variant= to the URL` };
  const chosen = pinned || product.variants[0], amount = round(Number(chosen.price));
  return {
    ok: true, amount, ...normalPrice(chosen.compare_at_price, amount),
    ...stock(pinned ? pinned.available : product.variants.some((variant) => variant.available)),
    ...(request.page ? { url: request.page + product.handle } : {}),
    // VIRPIL's EU store began quoting VAT in the move. Its UK and US stores still list the ex-tax amounts they always did.
    ...(new URL(request.url).hostname === 'eu.virpil-controls.com' ? { inclVat: true } : {}),
  };
}

function parseWoo(request: FeedRequest, body: unknown): FeedResult {
  const product = Array.isArray(body) ? body[0] : request.variant ? body as any : undefined;
  if (!product?.prices) return { ok: false, reason: 'product not found' };
  const p = product.prices, unit = 10 ** (p.currency_minor_unit ?? 2);
  const min = Number(p.price_range?.min_amount ?? p.price), max = Number(p.price_range?.max_amount ?? p.price);
  if (min !== max) return { ok: false, ambiguous: true, reason: `variants priced ${min / unit}-${max / unit} ${p.currency_code}; add #variant= to the URL` };
  const amount = round(Number(p.price) / unit);
  return { ok: true, amount, currency: p.currency_code, ...normalPrice(Number(p.regular_price) / unit, amount), ...stock(product.is_in_stock) };
}

/** WINCTRL's placeholder for a product a region does not sell. */
const WINCTRL_NOT_SOLD = 999999;
function parseWinctrl(request: FeedRequest, body: unknown): FeedResult {
  const data = (body as any)?.data;
  if (!data || data.price == null) return { ok: false, reason: 'not in this regional store' };
  // Sets come in several configurations and each regional store preselects its own.
  if (request.variant && String(data.now_sku?.id) !== request.variant) return { ok: false, reason: `SKU ${request.variant} not returned` };
  if (!request.variant && data.now_sku?.id) return { ok: false, ambiguous: true, reason: `sold in several configurations; add &sku_id= to the URL (default here is ${data.now_sku.id}: ${data.goods_no})` };
  const number = (value: unknown) => Number(String(value).replaceAll(',', ''));
  const amount = round(number(data.price));
  if (amount >= WINCTRL_NOT_SOLD) return { ok: false, reason: 'not in this regional store' };
  const onSale = number(data.f_price) > amount;
  const availability: Availability = Number(data.suspend_sales) === 1 ? 'end_of_life' : Number(data.preOrder) === 1 ? 'preorder' : Number(data.total_stock) > 0 ? 'in_stock' : 'out_of_stock';
  return {
    ok: true, amount, availability, ...normalPrice(number(data.f_price), amount),
    ...(onSale && data.discount_end_time ? { saleEnds: new Date(Number(data.discount_end_time)).toISOString().slice(0, 10) } : {}),
  };
}

/**
 * Relative change on a like-for-like tax basis, and whether that is too big to write without a person looking at it.
 * Normal prices are compared when the store gives one, so a sale is not mistaken for a wrong link.
 */
export function priceMove(stored: { amount: number; incl_vat: boolean; region: Region; list_amount?: number }, feed: { amount: number; inclVat?: boolean; listAmount?: number }) {
  const basisChanged = feed.inclVat !== undefined && feed.inclVat !== stored.incl_vat;
  const vat = basisChanged ? 1 + (VAT_RATES[stored.region] ?? 0) : 1;
  const factor = feed.inclVat ? vat : 1 / vat;
  const change = feed.amount / (stored.amount * factor) - 1;
  // The stored amount may itself be a sale price that has ended, or a normal price now on sale.
  const moves = [feed.amount, feed.listAmount].flatMap((now) => [stored.amount, stored.list_amount].flatMap((then) => now && then ? [Math.abs(now / (then * factor) - 1)] : []));
  return { change, basisChanged, suspicious: Math.min(...moves) > (basisChanged ? MAX_BASIS_CHANGE : MAX_AUTO_CHANGE) };
}

/** What a store reports about one listing. */
export interface PriceObservation {
  amount: number;
  /** Set when the store states its tax basis. */
  inclVat?: boolean;
  /** The product's current address, when the stored one is outdated. */
  url?: string;
  availability?: Availability;
  /** Normal price during a sale. */
  listAmount?: number;
  saleEnds?: string;
}

/**
 * Write a store's answer to the price entry with this region and address, leaving the rest of the file alone.
 * The previous amount moves to `history` when it changed. Throws when the entry does not exist, so a price
 * that was checked but not saved can never pass for saved.
 */
export function updatePriceText(text: string, region: string, url: string, seen: PriceObservation, verified: string): string {
  const prices: Record<string, any>[] = parse(text).prices ?? [];
  const at = prices.findIndex((price) => price.region === region && price.url === url);
  if (at < 0) throw new Error(`no ${region} price for ${url}`);
  const previous = prices[at];
  const set = (key: string, value: unknown) => { if (JSON.stringify(previous[key]) !== JSON.stringify(value)) text = setYaml(text, ['prices', at, key], value); };
  const basisChanged = seen.inclVat !== undefined && seen.inclVat !== (previous.incl_vat ?? true);
  // Amounts on another tax basis are not comparable, so history starts again.
  if (basisChanged) set('history', undefined);
  else if (previous.amount !== seen.amount) {
    const history = [...PriceHistorySchema.parse(previous.history ?? []), { amount: previous.amount, verified: previous.verified }];
    set('history', PriceHistorySchema.parse(history.filter((entry, index) => !history.slice(index + 1).some(
      (later) => later.amount === entry.amount && later.verified === entry.verified,
    )).slice(-10)));
  }
  set('amount', seen.amount);
  set('verified', verified);
  set('source', 'feed');
  set('availability', seen.availability);
  set('list_amount', seen.listAmount);
  set('sale_ends', seen.saleEnds);
  if (basisChanged) set('incl_vat', seen.inclVat);
  if (seen.url && seen.url !== url) { set('url', seen.url); set('store', new URL(seen.url).hostname.replace(/^www\./, '')); }
  return text;
}
