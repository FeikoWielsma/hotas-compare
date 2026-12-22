import { describe, expect, it } from 'vitest';
import { emptyCatalogState, parseCatalogState, writeCatalogState, type CatalogState } from './catalog-url';

const brands = ['vkb', 'virpil', 'winctrl'];
const roundTrip = (state: CatalogState) => {
  const params = new URLSearchParams();
  writeCatalogState(params, state);
  return parseCatalogState(new URLSearchParams(params.toString()), brands);
};

describe('catalog URL state', () => {
  it('keeps the address clean when nothing is set', () => {
    const params = new URLSearchParams();
    writeCatalogState(params, emptyCatalogState());
    expect(params.toString()).toBe('');
    expect(parseCatalogState(params, brands)).toEqual(emptyCatalogState());
  });
  it('restores every filter, including category names with punctuation', () => {
    const state: CatalogState = {
      search: 'gladiator evo', category: 'Sticks & Combos', brands: ['vkb', 'winctrl'], minimum: 0, maximum: 450.5, ministick: true, brake: true, sensors: true,
      styles: ['modern_jet', 'heli'], sort: 'price-low', handedness: 'left', minimumAxes: 3, minimumInputs: 20, itemType: 'bundle', priceAvailability: 'available',
      platform: 'xbox', gimbalTypes: ['cam_and_spring'], showIndividualParts: true, showDiscontinued: true,
    };
    expect(roundTrip(state)).toEqual(state);
    expect(roundTrip({ ...emptyCatalogState(), sort: 'fit:ww2' }).sort).toBe('fit:ww2');
  });
  it('ignores values the page does not offer', () => {
    const params = new URLSearchParams('category=spaceships&brand=vkb,acme&min=-4&max=cheap&sort=drop-table&platform=amiga&fly=heli,boats&hand=third');
    expect(parseCatalogState(params, brands)).toEqual({ ...emptyCatalogState(), brands: ['vkb'], styles: ['heli'] });
  });
  it('leaves unrelated parameters alone and clears its own', () => {
    const params = new URLSearchParams('items=a,b&brand=vkb');
    writeCatalogState(params, emptyCatalogState());
    expect(params.toString()).toBe('items=a%2Cb');
  });
});
