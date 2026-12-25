import { catalogCategories, useCases } from './catalog-ui';
import { gimbalOrder } from './glossary';
import { platforms, type Platform } from './platforms';
import type { UseCase } from './schema';

/** Everything the visitor can set on the catalog page. It lives in the query string, so a filtered list can be shared, bookmarked and returned to. */
export interface CatalogState {
  search: string;
  category: string;
  brands: string[];
  minimum?: number;
  maximum?: number;
  ministick: boolean;
  brake: boolean;
  sensors: boolean;
  styles: UseCase[];
  sort: string;
  handedness: string;
  minimumAxes?: number;
  minimumInputs?: number;
  itemType: string;
  priceAvailability: string;
  platform: Platform | '';
  gimbalTypes: string[];
  showIndividualParts: boolean;
  showDiscontinued: boolean;
}

export const emptyCatalogState = (): CatalogState => ({
  search: '', category: 'All', brands: [], ministick: false, brake: false, sensors: false, styles: [], sort: 'featured',
  handedness: '', itemType: '', priceAvailability: '', platform: '', gimbalTypes: [], showIndividualParts: false, showDiscontinued: false,
});

const slug = (label: string) => label.toLowerCase().replace(/[^a-z]+/g, '-');
const styleKeys = useCases.map(({ key }) => key);
const sorts = ['featured', 'price-low', 'price-high', 'name', 'buttons', 'axes', ...styleKeys.map((key) => `fit:${key}`)];
const flags = ['ministick', 'brake', 'sensors', 'showIndividualParts', 'showDiscontinued'] as const;
const numbers = { minimum: 'min', maximum: 'max', minimumAxes: 'axes', minimumInputs: 'inputs' } as const;
const lists = { brands: 'brand', styles: 'fly', gimbalTypes: 'gimbal' } as const;
const words = { search: 'q', handedness: 'hand', itemType: 'type', priceAvailability: 'priced', platform: 'platform' } as const;

/** Read the query string, ignoring anything the page does not offer. */
export function parseCatalogState(params: URLSearchParams, brandIds: string[]): CatalogState {
  const state = emptyCatalogState();
  const one = <T extends string>(key: string, allowed: readonly T[]): T | '' => allowed.find((value) => value === params.get(key)) ?? '';
  const many = <T extends string>(key: string, allowed: readonly T[]): T[] => {
    const wanted = (params.get(key) ?? '').split(',');
    return allowed.filter((value) => wanted.includes(value));
  };
  state.search = (params.get(words.search) ?? '').slice(0, 100);
  state.category = Object.keys(catalogCategories).find((name) => slug(name) === params.get('category')) ?? 'All';
  state.sort = one('sort', sorts) || 'featured';
  state.brands = many(lists.brands, brandIds);
  state.styles = many(lists.styles, styleKeys);
  state.gimbalTypes = many(lists.gimbalTypes, gimbalOrder);
  state.handedness = one(words.handedness, ['left', 'right', 'ambi']);
  state.itemType = one(words.itemType, ['component', 'bundle']);
  state.priceAvailability = one(words.priceAvailability, ['available', 'unavailable']);
  state.platform = one(words.platform, platforms.map(({ key }) => key));
  for (const flag of flags) state[flag] = params.get(flag) === '1';
  for (const [field, key] of Object.entries(numbers) as [keyof typeof numbers, string][]) {
    const value = params.get(key);
    if (value && Number.isFinite(Number(value)) && Number(value) >= 0) state[field] = Number(value);
  }
  return state;
}

/** Write the state onto existing params; defaults are left out and unrelated params are kept. */
export function writeCatalogState(params: URLSearchParams, state: CatalogState): void {
  const set = (key: string, value: string) => value ? params.set(key, value) : params.delete(key);
  for (const [field, key] of Object.entries(words) as [keyof typeof words, string][]) set(key, state[field].trim());
  for (const [field, key] of Object.entries(lists) as [keyof typeof lists, string][]) set(key, state[field].join(','));
  for (const [field, key] of Object.entries(numbers) as [keyof typeof numbers, string][]) set(key, state[field] == null ? '' : String(state[field]));
  for (const flag of flags) set(flag, state[flag] ? '1' : '');
  set('category', state.category === 'All' ? '' : slug(state.category));
  set('sort', state.sort === 'featured' ? '' : state.sort);
}
