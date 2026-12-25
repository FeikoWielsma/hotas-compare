import { describe, expect, it } from 'vitest';
import { BundleSchema, ComponentSchema, type Component } from './schema';
import { compatibleParts, resolveUpgradePaths } from './upgrades';

const review = (tag: 'recommended' | 'avoid') => [{ reviewer: 'mysh', url: 'https://x.test', summary: 's', tag, date: '2026-10-24' }];
const c = (data: Record<string, unknown>) => ComponentSchema.parse({ brand: 'test', mount: {}, ...data });
const components = new Map<string, Component>([
  ['t/base', c({ name: 'Base', category: 'base', mount: { accepts: ['virpil-grip'], accepts_limited: ['tm-din5'] } })],
  ['t/grip-good', c({ name: 'Zeta Grip', category: 'grip', mount: { provides: 'virpil-grip' }, external_reviews: review('recommended') })],
  ['t/grip-meh', c({ name: 'Alpha Grip', category: 'grip', mount: { provides: 'virpil-grip' } })],
  ['t/grip-bridged', c({ name: 'Bridged Grip', category: 'grip', mount: { provides: 'tm-din5' }, external_reviews: review('avoid') })],
  ['t/grip-other', c({ name: 'Other Grip', category: 'grip', mount: { provides: 'vkb-gnx' } })],
  ['t/grip-old', c({ name: 'Old Grip', category: 'grip', status: 'discontinued', mount: { provides: 'virpil-grip' } })],
]);

describe('compatibleParts', () => {
  it('lists current grips that fit a base, recommended first and limited fits last', () => {
    const result = compatibleParts('t/base', components.get('t/base')!, components);
    expect(result?.kind).toBe('grips');
    expect(result?.items.map((i) => i.id)).toEqual(['t/grip-good', 't/grip-meh', 't/grip-bridged']);
  });
  it('lists a part the maker names for a base, without extending that to its whole connector standard', () => {
    const base = c({ name: 'FFB Base', category: 'base', mount: { accepts: ['moza-flight-qr'], also_accepts: ['t/grip-meh'] } });
    expect(compatibleParts('t/ffb', base, components)?.items.map((i) => i.id)).toEqual(['t/grip-meh']);
  });
  it('keeps joystick grips off throttle bases that share a connector', () => {
    const base = c({ name: 'Collective Base', category: 'base', mount: { accepts: ['virpil-grip'] } });
    expect(compatibleParts('t/rotor', base, components)?.items).toEqual([]);
  });
  it('lists bases for a grip and nothing for items without mount data', () => {
    expect(compatibleParts('t/grip-meh', components.get('t/grip-meh')!, components)?.items.map((i) => i.id)).toEqual(['t/base']);
    expect(compatibleParts('t/pedals', c({ name: 'Pedals', category: 'pedals' }), components)).toBeNull();
  });
});

describe('resolveUpgradePaths', () => {
  it('omits superseded upgrade targets', () => {
    const old = c({ name: 'Old', category: 'grip', status: 'discontinued', successor: 't/grip-good' });
    expect(resolveUpgradePaths('t/x', [{ to: 'old', note: 'Old option' }], new Map([...components, ['old', old]]), new Map())).toEqual([]);
  });
  it('keeps an upgrade when its replacement is hidden, without linking hidden upgrade targets', () => {
    const old = c({ name: 'Old', category: 'grip', status: 'discontinued', successor: 'hidden' });
    const hidden = c({ name: 'Hidden', category: 'module', catalog_kind: 'panel' });
    const targets = new Map([['old', old], ['hidden', hidden]]);
    expect(resolveUpgradePaths('t/x', [{ to: 'old', note: 'Still available' }, { to: 'hidden', note: 'Accessory' }], targets, new Map()))
      .toMatchObject([{ id: 'old', href: '/components/old' }, { id: 'hidden', href: null }]);
  });
  const bundles = new Map([['t/set', BundleSchema.parse({ brand: 'test', name: 'Set', category: 'hotas_bundle', components: ['t/base'] })]]);
  it('links components and bundles and keeps the note', () => {
    const paths = resolveUpgradePaths('t/x', [{ to: 't/grip-good', note: 'Better.' }, { to: 't/set', note: 'Whole set.', source: 'https://v.test' }], components, bundles);
    expect(paths).toEqual([
      { id: 't/grip-good', name: 'Zeta Grip', href: '/components/t/grip-good', reviewTag: 'recommended', note: 'Better.' },
      { id: 't/set', name: 'Set', href: '/bundles/t/set', reviewTag: null, note: 'Whole set.', source: 'https://v.test' },
    ]);
  });
  it('fails clearly on a missing target', () => {
    expect(() => resolveUpgradePaths('t/x', [{ to: 't/nope', note: '' }], components, bundles)).toThrow('missing item "t/nope"');
  });
});
