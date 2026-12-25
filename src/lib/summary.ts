import type { CatalogItem } from './catalog';
import { gimbalLabels } from './glossary';
import { platforms } from './platforms';

type Described = Pick<CatalogItem, 'category' | 'item_type' | 'handedness' | 'gimbalType' | 'totalAxes' | 'totalLogicalButtons' | 'platform_compatibility' | 'yokePart' | 'placement' | 'needsPedals' | 'needsHost' | 'offHand' | 'pedalBrakes' | 'damper' | 'includesThrottle'>;
const nouns: Record<CatalogItem['category'], string> = {
  base: 'joystick base', grip: 'joystick grip', stick_fixed: 'flight stick', throttle: 'throttle', quadrant: 'throttle quadrant', yoke: 'flight yoke', pedals: 'rudder pedals',
  module: 'add-on module', hotas_bundle: 'stick and throttle set', hosas_bundle: 'dual-stick set', stick_combo: 'flight stick, base and grip together', yoke_bundle: 'yoke set', system: 'set',
};
const list = (parts: string[]) => parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** One plain sentence saying what the product is. Only documented facts; unknown ones are left out. */
export function describeItem(item: Described, throttlePart = false): string {
  // A set's base is ambidextrous whatever its grip is, so the handed part decides.
  const hands = item.handedness.filter((side) => side !== 'ambi');
  const hand = hands.length === 1 ? `${hands[0] === 'left' ? 'Left' : 'Right'}-handed ` : !hands.length && item.handedness.length ? 'Ambidextrous ' : '';
  const noun = item.includesThrottle ? 'stick and throttle in one set' : item.yokePart ? `yoke ${item.yokePart}` : throttlePart && item.category === 'grip' ? 'throttle or collective grip' : throttlePart && item.category === 'base' ? 'throttle base' : nouns[item.category];
  const start = hand + (item.offHand ? 'off-hand ' : '') + noun;
  const features = [
    item.gimbalType && item.gimbalType !== 'other' ? `a ${gimbalLabels[item.gimbalType].toLowerCase()} gimbal` : '',
    item.category === 'pedals' ? item.pedalBrakes === 'toe_brakes' ? 'toe brakes' : '' : item.totalAxes ? plural(item.totalAxes, 'axis', 'axes') : '',
    item.category === 'pedals' ? item.damper === 'built_in' ? 'a damper' : '' : item.totalLogicalButtons ? plural(item.totalLogicalButtons, 'button input') : '',
  ].filter(Boolean);
  const works = platforms.filter(({ key }) => item.platform_compatibility?.[key] === 'supported').map(({ label }) => label);
  return `${start[0].toUpperCase()}${start.slice(1)}${features.length ? ` with ${list(features)}` : ''}${works.length ? `, for ${list(works)}` : ''}.`;
}
