import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { CatalogItem } from './catalog';
import { readContentCollections } from './fixtures/real-catalog';
import { searchItems, searchScore } from './search';

const collections = vi.hoisted(() => ({ values: {} as Record<string, unknown[]> }));
vi.mock('astro:content', () => ({ getCollection: (name: string) => collections.values[name] }));
let items: CatalogItem[];
beforeAll(async () => { collections.values = readContentCollections(); items = await (await import('./catalog')).getCatalogItems(); });

describe('search', () => {
  // What people type, and what the first results have to contain.
  it.each<[string, RegExp]>([
    ['t16000', /T\.?16000M/i], ['t.16000m', /T\.?16000M/i], ['T16000M FCS', /T\.?16000M/i], ['x56', /X56/], ['x-56', /X56/], ['x 56', /X56/], ['x52 pro', /X52 Pro/],
    ['f-16 stick', /viper|F-16/i], ['f16', /viper|F-16/i], ['f18', /hornet|navyace|F\/?A?-?18/i], ['cessna yoke', /yoke|yoke|alpha|cessna/i],
    ['vkb gladiator left', /Gladiator.*Left/i], ['gladiator nxt', /Gladiator NXT/i], ['warthog', /Warthog/], ['rudder', /rudder|pedal/i], ['pedals', /pedal|rudder/i],
    ['honeycomb bravo', /Bravo/], ['velocity one', /VelocityOne/], ['velocityone', /VelocityOne/], ['throtle', /throttle|TQS/i], ['gladiatr', /Gladiator/i], ['stecs', /STECS/], ['alpha prime', /Alpha Prime/i],
  ])('%s finds the obvious product first', (query, expected) => {
    const names = searchItems(items, query).slice(0, 3).map((item) => item.name);
    expect(names.length, query).toBeGreaterThan(0);
    for (const name of names) expect(name).toMatch(expected);
  });
  it('knows WINCTRL by its old name and HOSAS by its meaning', () => {
    expect(new Set(searchItems(items, 'winwing').slice(0, 10).map((item) => item.brand))).toEqual(new Set(['winctrl']));
    expect(searchItems(items, 'hosas').slice(0, 5).every((item) => item.category === 'hosas_bundle' || /hosas/i.test(item.name))).toBe(true);
  });
  it('does not read one known word as a typo of another', () => {
    expect(searchItems(items, 'hosas').every((item) => item.category === 'hosas_bundle' || /hosas/i.test(item.name))).toBe(true);
  });
  it('requires every word and ignores nonsense', () => {
    expect(searchItems(items, 'vkb yoke')).toEqual([]);
    expect(searchItems(items, 'qwertyuiop')).toEqual([]);
    expect(searchScore(items[0], '  ')).toBeGreaterThan(0);
  });
});
