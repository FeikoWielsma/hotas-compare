import { parse, stringify } from 'yaml';
import { parseYaml } from '../../scripts/content';
import { PriceSchema } from './schema';
import { describe, expect, it } from 'vitest';
import { feedRequest, parseFeed, priceMove, updatePriceText } from './price-feeds';

describe('feedRequest', () => {
  it('maps each supported store URL to its machine-readable endpoint', () => {
    expect(feedRequest('https://vkbsimcontrollers.com/products/blackbox-mk3-us')).toMatchObject({ kind: 'shopify', url: 'https://vkbsimcontrollers.com/products/blackbox-mk3-us.json' });
    expect(feedRequest('https://flightsimcontrols.co.uk/product/gladiator-nxt-evo-base-only/')).toMatchObject({ kind: 'woocommerce', url: 'https://flightsimcontrols.co.uk/wp-json/wc/store/v1/products?slug=gladiator-nxt-evo-base-only' });
    expect(feedRequest('https://uk.winctrl.com/p/335.html')?.url).toBe('https://uk.winctrl.com/home/shop/get?id=335');
    expect(feedRequest('https://us.winwingsim.com/view/goods-details.html?id=1585')?.url).toBe('https://winctrl.com/home/shop/get?id=1585');
    expect(feedRequest('https://winctrl.com/view/goods-details.html?id=6485&sku_id=4981')?.url).toBe('https://winctrl.com/home/shop/get?id=6485&sku_id=4981');
    // VIRPIL answers one request for the whole store, from old and new addresses alike.
    expect(feedRequest('https://virpil-controls.eu/vpc-flnkr-grip.html')).toMatchObject({ kind: 'shopify-catalog', url: 'https://eu.virpil-controls.com/products.json?limit=250', handles: ['vpc-flnkr-grip', 'flnkr-grip'] });
    expect(feedRequest('https://virpil-controls.us.com/vector-emc-panel.html')?.handles).toContain('vector-engine-mcp');
    expect(feedRequest('https://uk.virpil-controls.com/products/flnkr-grip')).toMatchObject({ url: 'https://uk.virpil-controls.com/products.json?limit=250', handles: ['flnkr-grip', 'flnkr-grip'] });
  });
  it('ignores stores and URL shapes it does not understand', () => {
    expect(feedRequest('https://tweakers.net/pricewatch/1904256/x.html')).toBeNull();
    expect(feedRequest('https://flightsimcontrols.com/shop/')).toBeNull();
    expect(feedRequest('not a url')).toBeNull();
  });
});

describe('parseFeed', () => {
  const req = (url: string) => feedRequest(url)!;
  it('reads Shopify prices and refuses to guess between differently priced variants', () => {
    const r = req('https://vkbsimcontrollers.com/products/x');
    expect(parseFeed(r, { product: { variants: [{ id: 1, price: '119.00', available: true }] } })).toEqual({ ok: true, amount: 119, inStock: true });
    expect(parseFeed(r, { product: { variants: [{ id: 1, price: '119.00' }, { id: 2, price: '139.00' }] } })).toMatchObject({ ok: false, ambiguous: true });
    expect(parseFeed(req('https://vkbsimcontrollers.com/products/x?variant=2'), { product: { variants: [{ id: 1, price: '119.00' }, { id: 2, price: '139.00' }] } })).toMatchObject({ ok: true, amount: 139 });
  });
  it('reads WooCommerce minor units and flags price ranges', () => {
    const r = req('https://flightsimcontrols.com/product/x/');
    expect(parseFeed(r, [{ is_in_stock: true, prices: { price: '20900', currency_code: 'EUR', currency_minor_unit: 2 } }])).toEqual({ ok: true, amount: 209, currency: 'EUR', inStock: true });
    expect(parseFeed(r, [{ prices: { price: '16100', currency_code: 'EUR', currency_minor_unit: 2, price_range: { min_amount: '16100', max_amount: '20100' } } }])).toMatchObject({ ok: false, ambiguous: true });
    expect(parseFeed(r, [])).toMatchObject({ ok: false, reason: 'product slug not found' });
  });
  it('reads the WINCTRL shop API and checks the requested SKU came back', () => {
    expect(parseFeed(req('https://eu.winctrl.com/view/goods-details.html?id=6485'), { data: { price: '229.28', total_stock: 4, now_sku: { id: 4961 } } })).toEqual({ ok: true, amount: 229.28, inStock: true });
    expect(parseFeed(req('https://eu.winctrl.com/view/goods-details.html?id=6485&sku_id=4981'), { data: { price: '229.28', now_sku: { id: 4961 } } })).toMatchObject({ ok: false });
  });
  it('finds a VIRPIL product in the store catalogue, with its new address and tax basis', () => {
    const body = { products: [{ handle: 'other', variants: [{ price: '1.00' }] }, { handle: 'flnkr-grip', variants: [{ price: '399.95', available: true }] }, { handle: 'mixed', variants: [{ price: '1.00' }, { price: '2.00' }] }] };
    expect(parseFeed(req('https://virpil-controls.eu/vpc-flnkr-grip.html'), body)).toEqual({ ok: true, amount: 399.95, inStock: true, url: 'https://eu.virpil-controls.com/products/flnkr-grip', inclVat: true });
    expect(parseFeed(req('https://virpil-controls.us.com/flnkr-grip.html'), body)).not.toHaveProperty('inclVat');
    expect(parseFeed(req('https://virpil-controls.co.uk/flnkr-grip.html'), body)).not.toHaveProperty('inclVat');
    expect(parseFeed(req('https://virpil-controls.eu/mixed.html'), body)).toMatchObject({ ok: false, ambiguous: true });
    expect(parseFeed(req('https://virpil-controls.eu/gone.html'), body)).toMatchObject({ ok: false, reason: 'no longer in the store catalogue' });
  });
});

describe('priceMove', () => {
  const stored = { amount: 100, incl_vat: false, region: 'EU' as const };
  it('compares on the same tax basis', () => {
    expect(priceMove(stored, { amount: 121, inclVat: true })).toMatchObject({ basisChanged: true, suspicious: false });
    expect(priceMove(stored, { amount: 121, inclVat: true }).change).toBeCloseTo(0);
    expect(priceMove({ ...stored, amount: 121, incl_vat: true }, { amount: 100, inclVat: false }).change).toBeCloseTo(0);
    expect(priceMove(stored, { amount: 120 })).toMatchObject({ basisChanged: false, suspicious: false });
    expect(priceMove(stored, { amount: 130 }).suspicious).toBe(true);
  });
  it('holds a price back when the store turns out not to include VAT after all', () => {
    for (const region of ['EU', 'UK'] as const) expect(priceMove({ ...stored, region }, { amount: 100, inclVat: true }).suspicious).toBe(true);
  });
});

describe('updatePriceText', () => {
  const yaml = [
    'name: Test',
    'prices:',
    '- region: EU',
    '  currency: EUR',
    '  amount: 278.67',
    '  incl_vat: true',
    '  store: eu.winctrl.com',
    '  url: https://eu.winctrl.com/p/1.html',
    "  verified: '2026-10-21'",
    '  source: manual',
    '- region: UK',
    '  currency: GBP',
    '  amount: 298.98',
    '  url: https://uk.winctrl.com/p/1.html',
    "  verified: '2026-10-21'",
    'verification: draft',
  ].join('\n');
  it('rewrites only the matching entry and keeps everything else byte-for-byte', () => {
    const out = updatePriceText(yaml, 'UK', 'https://uk.winctrl.com/p/1.html', 246, '2026-10-24')!;
    expect(out.split('\n').slice(0, 10)).toEqual(yaml.split('\n').slice(0, 10));
    expect(out).toContain("  amount: 246\n  url: https://uk.winctrl.com/p/1.html\n  verified: '2026-10-24'");
  });
  it('handles indented lists and returns null when the entry is missing', () => {
    const indented = yaml.replaceAll(/^(- |  )/gm, '  $1');
    expect(updatePriceText(indented, 'EU', 'https://eu.winctrl.com/p/1.html', 229.28, '2026-10-24')).toContain('    amount: 229.28');
    expect(updatePriceText(yaml, 'US', 'https://eu.winctrl.com/p/1.html', 1, '2026-10-24')).toBeNull();
  });
});

describe('updatePriceText with a moved store', () => {
  it('writes the new address, store and tax basis, and restarts history when amounts are no longer comparable', () => {
    const before = stringify({ name: 'Grip', prices: [{ region: 'EU', currency: 'EUR', amount: 100, incl_vat: false, store: 'virpil-controls.eu', url: 'https://virpil-controls.eu/a.html', verified: '2026-10-01', history: [{ amount: 90, verified: '2026-09-01' }] }], verification: 'draft' });
    const after = parse(updatePriceText(before, 'EU', 'https://virpil-controls.eu/a.html', 121, '2026-12-22', { url: 'https://eu.virpil-controls.com/products/a', inclVat: true })!);
    expect(after).toEqual({ name: 'Grip', prices: [{ region: 'EU', currency: 'EUR', amount: 121, incl_vat: true, store: 'eu.virpil-controls.com', url: 'https://eu.virpil-controls.com/products/a', verified: '2026-12-22', source: 'feed' }], verification: 'draft' });
  });
});

it('writes price entries that Astro can read back', () => {
  const before = stringify({ prices: [{ region: 'EU', currency: 'EUR', amount: 100, store: 'x', url: 'https://eu.winctrl.com/p/1.html', verified: '2026-10-01' }] });
  const [price] = parseYaml(updatePriceText(before, 'EU', 'https://eu.winctrl.com/p/1.html', 110, '2026-12-22')!).prices;
  expect(PriceSchema.parse(price).history).toEqual([{ amount: 100, verified: '2026-10-01' }]);
});

describe('price history', () => {
  const price = { region: 'EU', currency: 'EUR', amount: 100, store: 'test', url: 'https://eu.winctrl.com/p/1.html', verified: '2026-10-01' };
  const apply = (entry: object, amount = 110) => parse(updatePriceText(stringify({ prices: [entry] }), 'EU', price.url, amount, '2026-10-25')!).prices[0];
  it('keeps existing entries optional and validates history values, cap and uniqueness', () => {
    expect(PriceSchema.parse(price).history).toBeUndefined();
    for (const history of [[{ amount: -1, verified: '2026-10-01' }], [{ amount: 1, verified: 'yesterday' }], Array(11).fill({ amount: 1, verified: '2026-10-01' }), Array(2).fill({ amount: 1, verified: '2026-10-01' })]) {
      expect(PriceSchema.safeParse({ ...price, history }).success).toBe(false);
    }
    expect(PriceSchema.parse(apply(price)).history).toEqual([{ amount: 100, verified: '2026-10-01' }]);
  });
  it('retains the last 10 observations oldest first and does not duplicate pairs', () => {
    const history = Array.from({ length: 10 }, (_, i) => ({ amount: i, verified: '2026-09-01' }));
    expect(apply({ ...price, history }).history).toEqual([...history.slice(1), { amount: 100, verified: price.verified }]);
    expect(apply({ ...price, history: [{ amount: 100, verified: price.verified }] }).history).toEqual([{ amount: 100, verified: price.verified }]);
    expect(apply({ ...price, history: [{ amount: 100, verified: '2026-09-01' }] }).history).toHaveLength(2);
  });
  it('does not record unchanged amounts, including repeated runs and touches', () => {
    expect(apply(price, 100).history).toBeUndefined();
    const changed = apply(price);
    expect(apply(changed).history).toEqual(changed.history);
  });
});
