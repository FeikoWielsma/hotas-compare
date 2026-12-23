import type { CatalogItem } from './catalog';
import type { PriceLike, ResolvedPrice } from './derive';
import type { PlatformCompatibility, ProductImage, Region } from './schema';

/**
 * What the browser receives. A full CatalogItem carries evidence, sources and price history that no
 * island reads, and island props are serialized into the HTML, so each page sends a projection.
 * The types are narrower than CatalogItem on purpose: reading a field that is not sent fails `pnpm check`.
 */
const cardKeys = [
  'id', 'name', 'brand', 'brandName', 'category', 'item_type', 'status', 'successor', 'soldStandalone', 'soldMainlyInBundle',
  'totalAxes', 'axisCountKnown', 'totalLogicalButtons', 'hasMinistick', 'hasBrakeAxis',
  'sensor', 'usesPotentiometers', 'gimbal', 'gimbalType', 'use_case_fit', 'fitRanked', 'buyAs', 'needsHost', 'offHand', 'includesThrottle', 'reviewTag', 'latestReview', 'needsPedals',
  'pedalBrakes', 'damper', 'throwDeg', 'placement', 'formerBrandNames', 'handedness', 'leverCount', 'yokePart', 'family',
] as const satisfies readonly (keyof CatalogItem)[];
const wizardKeys = [
  'id', 'name', 'brandName', 'category', 'item_type', 'status', 'successor', 'soldStandalone', 'buyAs',
  'totalAxes', 'totalLogicalButtons', 'hasMinistick', 'use_case_fit', 'budgetGear', 'airlinerFamily', 'reviewsPending',
  'latestReview', 'pedalBrakes', 'placement', 'componentIds', 'handedness', 'mechanics', 'axes', 'mount', 'yokePart', 'offHand', 'includesThrottle', 'needsHost', 'platform_compatibility',
] as const satisfies readonly (keyof CatalogItem)[];

type Photo = { images: Pick<ProductImage, 'file'>[]; prices: PriceLike[] };
export type CardItem = Pick<CatalogItem, typeof cardKeys[number]> & Photo
  & { platform_compatibility?: Pick<PlatformCompatibility, 'pc' | 'xbox' | 'ps5' | 'xbox_requires' | 'ps5_requires'> };
/** A card with its price resolved for the visitor's region, as filters and sorting need it. */
export type PricedCard = CardItem & { region: Region; resolvedPrice: ResolvedPrice };
export type WizardItem = Pick<CatalogItem, typeof wizardKeys[number]> & Photo & Pick<CatalogItem, 'controlSections'>;
export type SearchItem = Pick<CatalogItem, 'id' | 'name' | 'brandName' | 'category' | 'item_type' | 'yokePart' | 'formerBrandNames' | 'handedness'> & Photo;

function pick<K extends keyof CatalogItem>(item: CatalogItem, keys: readonly K[]): Pick<CatalogItem, K> {
  return Object.fromEntries(keys.flatMap((key) => item[key] === undefined ? [] : [[key, item[key]]])) as Pick<CatalogItem, K>;
}
const slimPrices = (prices: PriceLike[]): PriceLike[] => prices.map(({ url, history, ...price }) => price);
const photo = (item: CatalogItem) => ({ prices: slimPrices(item.prices), images: item.images.slice(0, 1).map(({ file }) => ({ file })) });

export function cardItem(item: CatalogItem): CardItem {
  const support = item.platform_compatibility;
  return {
    ...pick(item, cardKeys), ...photo(item),
    ...(support ? { platform_compatibility: { pc: support.pc, xbox: support.xbox, ps5: support.ps5, ...(support.xbox_requires ? { xbox_requires: support.xbox_requires } : {}), ...(support.ps5_requires ? { ps5_requires: support.ps5_requires } : {}) } } : {}),
  };
}

/** The recommendation engine only looks at levers, sliders and axis controls. */
export function wizardItem(item: CatalogItem): WizardItem {
  return {
    ...pick(item, wizardKeys), ...photo(item),
    ...(item.platform_compatibility ? { platform_compatibility: { ...item.platform_compatibility, notes: undefined, sources: [] } } : {}),
    controlSections: item.controlSections?.map(({ name, category, controls }) => ({
      name, category,
      controls: controls.filter(({ type }) => type === 'lever' || type === 'slider' || type === 'axis')
        .map((control) => ({ type: control.type, count: control.count, ...('kind' in control ? { kind: control.kind } : {}), ...('analog' in control ? { analog: control.analog } : {}) }) as typeof control),
    })),
  };
}

export function searchItem(item: CatalogItem): SearchItem {
  return { ...pick(item, ['id', 'name', 'brandName', 'category', 'item_type', 'yokePart', 'formerBrandNames', 'handedness'] as const), ...photo(item) };
}
