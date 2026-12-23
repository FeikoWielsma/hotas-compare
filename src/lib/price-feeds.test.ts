import { parse, stringify } from 'yaml';
import { parseYaml } from '../../scripts/content';
import { PriceSchema } from './schema';
import { describe, expect, it } from 'vitest';
import { feedRequest, isPausedStore, parseFeed, priceMove, updatePriceText } from './price-feeds';

describe('feedRequest', () => {
  it('maps each supported store URL to its machine-readable endpoint', () => {
    expect(feedRequest('https://vkbsimcontrollers.com/products/blackbox-mk3-us?variant=7')).toMatchObject({ kind: 'shopify', url: 'https://vkbsimcontrollers.com/products.json?limit=250', handles: ['blackbox-mk3-us'], variant: '7' });
    // Honeycomb's EU store prices by the visitor's country.
    expect(feedRequest('https://eu.flyhoneycomb.com/products/bravo?country=GB')?.url).toBe('https://eu.flyhoneycomb.com/products.json?limit=250&country=GB');
    expect(feedRequest('https://flightsimcontrols.co.uk/product/base/')).toMatchObject({ kind: 'woocommerce', url: 'https://flightsimcontrols.co.uk/wp-json/wc/store/v1/products?slug=base' });
    expect(feedRequest('https://flightsimcontrols.com/product/box/?attribute_type=Mk.II#variant=132958')?.url).toBe('https://flightsimcontrols.com/wp-json/wc/store/v1/products/132958');
    expect(feedRequest('https://uk.winctrl.com/p/335.html')?.url).toBe('https://uk.winctrl.com/home/shop/get?id=335');
    expect(feedRequest('https://ea.winctrl.com/view/goods-details.html?id=6485&sku_id=4981')?.url).toBe('https://ea.winctrl.com/home/shop/get?id=6485&sku_id=4981');
    expect(feedRequest('https://virpil-controls.eu/vpc-flnkr-grip.html')).toMatchObject({ url: 'https://eu.virpil-controls.com/products.json?limit=250', handles: ['vpc-flnkr-grip', 'flnkr-grip'] });
    expect(feedRequest('https://virpil-controls.us.com/vector-emc-panel.html')?.handles).toContain('vector-engine-mcp');
  });
  it('ignores stores and URL shapes it does not understand, including WINCTRL’s global store', () => {
    for (const url of ['https://tweakers.net/pricewatch/1904256/x.html', 'https://flightsimcontrols.com/shop/', 'not a url', 'https://winctrl.com/view/goods-details.html?id=6485']) expect(feedRequest(url), url).toBeNull();
  });
  it('knows which stores do not allow automated checks', () => {
    expect(isPausedStore('https://eu.virpil-controls.com/products/x')).toBe(true);
    expect(isPausedStore('https://eu.winctrl.com/p/1.html')).toBe(false);
  });
});

describe('parseFeed', () => {
  const req = (url: string) => feedRequest(url)!;
  it('reads Shopify prices, sales and stock, and refuses to guess between differently priced variants', () => {
    const body = { products: [{ handle: 'x', variants: [{ id: 1, price: '119.00', compare_at_price: '139.00', available: true }] }, { handle: 'y', variants: [{ id: 1, price: '119.00' }, { id: 2, price: '139.00', compare_at_price: '139.00', available: false }] }] };
    const store = 'https://vkbsimcontrollers.com/products/';
    expect(parseFeed(req(store + 'x'), body)).toEqual({ ok: true, amount: 119, listAmount: 139, availability: 'in_stock' });
    expect(parseFeed(req(store + 'y'), body)).toMatchObject({ ok: false, ambiguous: true });
    expect(parseFeed(req(store + 'y?variant=2'), body)).toEqual({ ok: true, amount: 139, availability: 'out_of_stock' });
    expect(parseFeed(req(store + 'y?variant=3'), body)).toMatchObject({ ok: false });
    expect(parseFeed(req(store + 'gone'), body)).toMatchObject({ ok: false, reason: 'no longer in the store catalogue' });
  });
  it('reads WooCommerce minor units and flags price ranges', () => {
    const r = req('https://flightsimcontrols.com/product/x/'), prices = { price: '20900', regular_price: '20900', currency_code: 'EUR', currency_minor_unit: 2 };
    expect(parseFeed(r, [{ is_in_stock: true, prices }])).toEqual({ ok: true, amount: 209, currency: 'EUR', availability: 'in_stock' });
    expect(parseFeed(r, [{ prices: { ...prices, price_range: { min_amount: '16100', max_amount: '20100' } } }])).toMatchObject({ ok: false, ambiguous: true });
    expect(parseFeed(r, [])).toMatchObject({ ok: false });
    expect(parseFeed(req('https://flightsimcontrols.com/product/x/#variant=5'), { is_in_stock: false, prices })).toMatchObject({ ok: true, amount: 209, availability: 'out_of_stock' });
  });
  it('reads the WINCTRL shop API: sale, stock state and the exact configuration', () => {
    const page = 'https://eu.winctrl.com/view/goods-details.html?id=340';
    const data = { price: '414.37', f_price: '517.96', discount_end_time: 1798732799000, total_stock: 4, preOrder: 0, suspend_sales: 0 };
    expect(parseFeed(req(page), { data })).toEqual({ ok: true, amount: 414.37, listAmount: 517.96, saleEnds: '2026-12-31', availability: 'in_stock' });
    expect(parseFeed(req(page), { data: { ...data, f_price: '414.37', preOrder: 1 } })).toEqual({ ok: true, amount: 414.37, availability: 'preorder' });
    expect(parseFeed(req(page), { data: { ...data, suspend_sales: 1 } })).toMatchObject({ availability: 'end_of_life' });
    // Regression: each regional store preselects its own configuration, so an unpinned set stored the wrong price.
    expect(parseFeed(req(page), { data: { ...data, now_sku: { id: 4421 } } })).toMatchObject({ ok: false, ambiguous: true });
    expect(parseFeed(req(`${page}&sku_id=4441`), { data: { ...data, now_sku: { id: 4421 } } })).toMatchObject({ ok: false });
    expect(parseFeed(req(page), { data: { price: '999,999.00' } })).toMatchObject({ ok: false });
    expect(parseFeed(req(page), { data: { ...data, price: '1,299.00', f_price: '1,299.00' } })).toMatchObject({ amount: 1299 });
  });
  it('finds a VIRPIL product under its new address and tax basis', () => {
    const body = { products: [{ handle: 'flnkr-grip', variants: [{ id: 1, price: '399.95', available: true }] }] };
    expect(parseFeed(req('https://virpil-controls.eu/vpc-flnkr-grip.html'), body)).toEqual({ ok: true, amount: 399.95, availability: 'in_stock', url: 'https://eu.virpil-controls.com/products/flnkr-grip', inclVat: true });
    expect(parseFeed(req('https://virpil-controls.us.com/flnkr-grip.html'), body)).not.toHaveProperty('inclVat');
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
  it('recognises a sale by its normal price, and still holds a price that matches neither', () => {
    expect(priceMove(stored, { amount: 60, listAmount: 100 }).suspicious).toBe(false);
    expect(priceMove({ ...stored, amount: 60, list_amount: 100 }, { amount: 100 }).suspicious).toBe(false);
    expect(priceMove(stored, { amount: 60, listAmount: 200 }).suspicious).toBe(true);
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
    const out = updatePriceText(yaml, 'UK', 'https://uk.winctrl.com/p/1.html', { amount: 246 }, '2026-10-24');
    expect(out.split('\n').slice(0, 10)).toEqual(yaml.split('\n').slice(0, 10));
    expect(out).toContain("  amount: 246\n  url: https://uk.winctrl.com/p/1.html\n  verified: '2026-10-24'");
  });
  it('handles indented lists and refuses to lose a price it cannot place', () => {
    const indented = yaml.replaceAll(/^(- |  )/gm, '  $1');
    expect(updatePriceText(indented, 'EU', 'https://eu.winctrl.com/p/1.html', { amount: 229.28 }, '2026-10-24')).toContain('    amount: 229.28');
    expect(() => updatePriceText(yaml, 'US', 'https://eu.winctrl.com/p/1.html', { amount: 1 }, '2026-10-24')).toThrow('no US price');
    // The CMS writes `kind` first; the old line matcher then skipped the entry without a word.
    expect(updatePriceText(yaml.replaceAll('- region:', '- kind: official\n  region:'), 'EU', 'https://eu.winctrl.com/p/1.html', { amount: 5 }, '2026-10-24')).toContain('amount: 5');
  });
  it('stores the normal price and stock, and clears them when a sale ends', () => {
    const url = 'https://eu.winctrl.com/p/1.html';
    const sale = updatePriceText(yaml, 'EU', url, { amount: 200, listAmount: 278.67, saleEnds: '2026-12-31', availability: 'in_stock' }, '2026-12-23');
    expect(parse(sale).prices[0]).toMatchObject({ amount: 200, list_amount: 278.67, sale_ends: '2026-12-31', availability: 'in_stock' });
    const after = parse(updatePriceText(sale, 'EU', url, { amount: 278.67, availability: 'in_stock' }, '2027-01-04')).prices[0];
    expect(after).not.toHaveProperty('list_amount');
    expect(after).not.toHaveProperty('sale_ends');
  });
});

describe('updatePriceText with a moved store', () => {
  it('writes the new address, store and tax basis, and restarts history when amounts are no longer comparable', () => {
    const before = stringify({ name: 'Grip', prices: [{ region: 'EU', currency: 'EUR', amount: 100, incl_vat: false, store: 'virpil-controls.eu', url: 'https://virpil-controls.eu/a.html', verified: '2026-10-01', history: [{ amount: 90, verified: '2026-09-01' }] }], verification: 'draft' });
    const after = parse(updatePriceText(before, 'EU', 'https://virpil-controls.eu/a.html', { amount: 121, url: 'https://eu.virpil-controls.com/products/a', inclVat: true }, '2026-12-22'));
    expect(after).toEqual({ name: 'Grip', prices: [{ region: 'EU', currency: 'EUR', amount: 121, incl_vat: true, store: 'eu.virpil-controls.com', url: 'https://eu.virpil-controls.com/products/a', verified: '2026-12-22', source: 'feed' }], verification: 'draft' });
  });
});

it('writes price entries that Astro can read back', () => {
  const before = stringify({ prices: [{ region: 'EU', currency: 'EUR', amount: 100, store: 'x', url: 'https://eu.winctrl.com/p/1.html', verified: '2026-10-01' }] });
  const [price] = parseYaml(updatePriceText(before, 'EU', 'https://eu.winctrl.com/p/1.html', { amount: 110 }, '2026-12-22')).prices;
  expect(PriceSchema.parse(price).history).toEqual([{ amount: 100, verified: '2026-10-01' }]);
});

describe('price history', () => {
  const price = { region: 'EU', currency: 'EUR', amount: 100, store: 'test', url: 'https://eu.winctrl.com/p/1.html', verified: '2026-10-01' };
  const apply = (entry: object, amount = 110) => parse(updatePriceText(stringify({ prices: [entry] }), 'EU', price.url, { amount }, '2026-10-25')).prices[0];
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
