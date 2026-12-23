import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { products, readContent } from '../../scripts/content';
import { deriveControlsSummary } from './derive';
import { mountFit, mountsOnBase, sameJob } from './mounts';
import { BundleSchema, MountIdEnum, SetupSchema, type Bundle, type Component } from './schema';

/**
 * Facts that must agree with each other. Every rule here was broken by real records before it existed;
 * each one says something false to a buyer when it breaks, so fix the record rather than the rule.
 */
const catalog = products();
const components = new Map(catalog.filter((p) => p.collection === 'components').map((p) => [p.id, p.data as Component]));
const bundles = new Map(catalog.filter((p) => p.collection === 'bundles').map((p) => [p.id, p.data as Bundle]));
const exists = (id: string) => components.has(id) || bundles.has(id);

describe('catalog rules', () => {
  it('has a description for every mount standard and no unknown ones', () => {
    const files = readdirSync('src/content/mount-standards').map((file) => file.replace(/\.yaml$/, ''));
    expect(files.toSorted()).toEqual(MountIdEnum.options.toSorted());
  });

  it('says what every part without its own USB plugs into', () => {
    /** Parts whose maker names a host product but no connector standard we can describe. */
    const undocumented = new Set([
      'thrustmaster/airbus-add-on-grip', // connector not stated on its product page
      'vkb/stecs-modern-throttle-grip-premium-combo', 'vkb/stecs-modern-throttle-grip-standard-combo', 'vkb/stecs-stg-grip-l', 'vkb/stecs-stg-grip-r', // STECS throttles only
      'vkb/wwii-gnx-thq-add-on-grip', 'vkb/gnx-thq', 'vkb/gnx-thq-v', // GNX modules, chained to a GNX controller
      'logitech/x52-pro-flight-stick', 'logitech/x52-space-flight-stick', // cabled to their own throttle, sold as a set
    ]);
    const missing = [...components].filter(([id, part]) => part.connectivity.standalone_usb === false && part.category !== 'module' && !part.mount?.provides && !undocumented.has(id)).map(([id]) => id);
    expect(missing).toEqual([]);
  });

  it('does not call a part that mounts on a base standalone', () => {
    expect([...components].filter(([, part]) => mountsOnBase(part) && part.connectivity.standalone_usb === true).map(([id]) => id)).toEqual([]);
  });

  it('sells no set whose grip does not fit a base in the same box', () => {
    const errors = [...bundles].flatMap(([id, bundle]) => {
      const parts = bundle.components.map((ref) => [ref, components.get(ref)!] as const);
      return parts.filter(([ref, part]) => mountsOnBase(part) && !parts.some(([, base]) => sameJob(base, part) && mountFit(base.mount, part.mount, ref))).map(([ref]) => `${id}: ${ref}`);
    });
    expect(errors).toEqual([]);
  });

  it('never states fewer axes than the controls it lists', () => {
    const errors = [...components].filter(([, part]) => part.hardware?.axis_count != null
      && part.hardware.axis_count < deriveControlsSummary(part.controls).estimatedAxesCount).map(([id, part]) => `${id}: ${part.hardware!.axis_count} < ${deriveControlsSummary(part.controls).estimatedAxesCount}`);
    expect(errors).toEqual([]);
  });

  it('only calls a price official when it comes from a store that is not a marketplace', () => {
    const errors = catalog.flatMap(({ id, data }) => data.prices.filter((price) => price.kind === 'official' && /amazon|ebay|aliexpress/i.test(`${price.store} ${price.url}`)).map((price) => `${id} ${price.region}`));
    expect(errors).toEqual([]);
  });

  it('puts no price on parts that are not sold on their own', () => {
    expect([...components].filter(([, part]) => part.sold_standalone === false && part.prices.length).map(([id]) => id)).toEqual([]);
    expect([...bundles].filter(([, bundle]) => bundle.buy_as?.length && bundle.prices.length).map(([id]) => id)).toEqual([]);
  });

  it('points every cross-reference at a product that exists', () => {
    const errors = catalog.flatMap(({ id, data }) => {
      const support = data.platform_compatibility;
      const refs = [...(support?.xbox_requires?.any_of ?? []), ...(support?.ps5_requires?.any_of ?? []),
        ...('mount' in data ? data.mount?.also_accepts ?? [] : []), ...('buy_as' in data ? data.buy_as ?? [] : [])];
      return refs.filter((ref) => !exists(ref) || ref === id).map((ref) => `${id}: ${ref}`);
    });
    expect(errors).toEqual([]);
  });

  it('only attaches a console condition to a console that is supported', () => {
    const errors = catalog.filter(({ data: { platform_compatibility: p } }) => (p?.xbox_requires && p.xbox !== 'supported') || (p?.ps5_requires && p.ps5 !== 'supported')).map(({ id }) => id);
    expect(errors).toEqual([]);
  });

  it('recommends only setups that can still be bought and assembled', () => {
    const errors = readdirSync('src/content/setups').flatMap((file) => {
      const setup = SetupSchema.parse(readContent(`src/content/setups/${file}`));
      const items = setup.items.map(({ id }) => ({ id, data: components.get(id) ?? bundles.get(id) }));
      const parts = items.flatMap(({ id, data }) => !data ? [] : 'components' in data ? data.components.map((ref) => ({ ref, part: components.get(ref)! })) : [{ ref: id, part: data }]);
      return [
        ...items.filter(({ data }) => data?.status !== 'current' || !(data.prices.length || ('buy_as' in data && data.buy_as?.length))).map(({ id }) => `${file}: ${id} is not sold`),
        ...parts.filter(({ ref, part }) => mountsOnBase(part) && !parts.some(({ part: base }) => mountFit(base.mount, part.mount, ref))).map(({ ref }) => `${file}: nothing for ${ref} to mount on`),
      ];
    });
    expect(errors).toEqual([]);
  });
});

it('reads an untouched CMS field as not set', () => {
  const bundle = BundleSchema.parse({ brand: 'x', name: 'x', category: 'system', components: ['a'], platform_compatibility: { xbox_requires: {}, ps5_requires: { any_of: [] } } });
  expect(bundle.platform_compatibility).toMatchObject({ xbox_requires: undefined, ps5_requires: undefined });
});
