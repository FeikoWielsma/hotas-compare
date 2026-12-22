import type { CatalogItem } from './catalog';
import type { ResolvedPrice } from './derive';
import type { PlatformCompatibility, Price, ProductImage, Region } from './schema';

/**
 * What the browser receives. A full CatalogItem carries evidence, sources and price history that no
 * island reads, and island props are serialized into the HTML, so each page sends a projection.
 * The types are narrower than CatalogItem on purpose: reading a field that is not sent fails `pnpm check`.
 */
const cardKeys = [
  'id', 'name', 'brand', 'brandName', 'category', 'item_type', 'status', 'successor', 'soldStandalone', 'soldMainlyInBundle',
  'verification', 'prices', 'totalAxes', 'axisCountKnown', 'totalLogicalButtons', 'hasMinistick', 'hasBrakeAxis',
  'sensor', 'usesPotentiometers', 'gimbal', 'gimbalType', 'use_case_fit', 'reviewTag', 'latestReview', 'needsPedals',
  'pedalBrakes', 'damper', 'throwDeg', 'placement', 'formerBrandNames', 'handedness', 'leverCount', 'yokePart', 'family',
] as const satisfies readonly (keyof CatalogItem)[];
const wizardKeys = [
  'id', 'name', 'brandName', 'category', 'item_type', 'status', 'successor', 'soldStandalone', 'verification', 'prices',
  'totalAxes', 'totalLogicalButtons', 'hasMinistick', 'use_case_fit', 'budgetGear', 'airlinerFamily', 'reviewsPending',
  'latestReview', 'pedalBrakes', 'placement', 'componentIds', 'handedness', 'mechanics', 'axes', 'mount', 'yokePart',
] as const satisfies readonly (keyof CatalogItem)[];

type Photo = { images: Pick<ProductImage, 'file'>[] };
export type CardItem = Pick<CatalogItem, typeof cardKeys[number]> & Photo
  & { platform_compatibility?: Pick<PlatformCompatibility, 'pc' | 'xbox' | 'ps5'> };
/** A card with its price resolved for the visitor's region, as filters and sorting need it. */
export type PricedCard = CardItem & { region: Region; resolvedPrice: ResolvedPrice };
export type WizardItem = Pick<CatalogItem, typeof wizardKeys[number]> & Photo & Pick<CatalogItem, 'controlSections'>;
export type SearchItem = Pick<CatalogItem, 'id' | 'name' | 'brandName' | 'category' | 'item_type' | 'yokePart' | 'prices' | 'formerBrandNames'> & Photo;

function pick<K extends keyof CatalogItem>(item: CatalogItem, keys: readonly K[]): Pick<CatalogItem, K> {
  return Object.fromEntries(keys.flatMap((key) => item[key] === undefined ? [] : [[key, item[key]]])) as Pick<CatalogItem, K>;
}
const slimPrices = (prices: Price[]): Price[] => prices.map(({ url, history, ...price }) => price);
const photo = (item: CatalogItem) => ({ images: item.images.slice(0, 1).map(({ file }) => ({ file })) });

export function cardItem(item: CatalogItem): CardItem {
  const support = item.platform_compatibility;
  return {
    ...pick(item, cardKeys), prices: slimPrices(item.prices), ...photo(item),
    ...(support ? { platform_compatibility: { pc: support.pc, xbox: support.xbox, ps5: support.ps5 } } : {}),
  };
}

/** The recommendation engine only looks at levers, sliders and axis controls. */
export function wizardItem(item: CatalogItem): WizardItem {
  return {
    ...pick(item, wizardKeys), prices: slimPrices(item.prices), ...photo(item),
    controlSections: item.controlSections?.map(({ name, category, controls }) => ({
      name, category,
      controls: controls.filter(({ type }) => type === 'lever' || type === 'slider' || type === 'axis')
        .map((control) => ({ type: control.type, count: control.count, ...('kind' in control ? { kind: control.kind } : {}), ...('analog' in control ? { analog: control.analog } : {}) }) as typeof control),
    })),
  };
}

export function searchItem(item: CatalogItem): SearchItem {
  return { ...pick(item, ['id', 'name', 'brandName', 'category', 'item_type', 'yokePart', 'formerBrandNames'] as const), prices: slimPrices(item.prices), ...photo(item) };
}
