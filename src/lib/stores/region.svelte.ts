import type { Currency, Region } from '../schema';

export const REGION_CURRENCIES: Record<Region, Currency> = { EU: 'EUR', UK: 'GBP', US: 'USD' };
export function isRegion(value: unknown): value is Region {
  return value === 'EU' || value === 'UK' || value === 'US';
}
export function regionFromCountry(country?: string | null): Region | undefined {
  if (!country) return undefined;
  if (country.toUpperCase() === 'GB') return 'UK';
  if (country.toUpperCase() === 'US') return 'US';
  if ('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO CH'.split(' ').includes(country.toUpperCase())) return 'EU';
  return undefined;
}
/** The device's time zone says where someone lives; the browser language often does not (en-US is common across Europe). */
export function regionFromTimeZone(timeZone?: string | null): Region | undefined {
  if (!timeZone) return undefined;
  if (['Europe/London', 'Europe/Belfast', 'Europe/Jersey', 'Europe/Guernsey', 'Europe/Isle_of_Man'].includes(timeZone)) return 'UK';
  if (/^(Europe|Atlantic\/(Reykjavik|Canary|Madeira|Azores|Faroe)$|Asia\/Nicosia$)/.test(timeZone)) return 'EU';
  if (/^(America|US)\/|^Pacific\/Honolulu$/.test(timeZone)) return 'US';
  return undefined;
}

function createRegionStore() {
  let active = $state<Region>('EU');
  let initialized = false;
  function persist() {
    try { localStorage.setItem('hotas_region', active); } catch { /* Storage can be disabled. */ }
  }
  return {
    get region() { return active; },
    get currency() { return REGION_CURRENCIES[active]; },
    /** `remember: false` is for links: someone else's setup shows their prices without changing where you live. */
    setRegion(region: Region, { remember = true } = {}) {
      if (!isRegion(region) || typeof window === 'undefined') return;
      active = region;
      if (remember) persist();
    },
    /** Call from onMount. Never mutate the module singleton during SSR. */
    init() {
      if (initialized || typeof window === 'undefined') return;
      initialized = true;
      let saved: string | null = null;
      try { saved = localStorage.getItem('hotas_region'); } catch { /* Fall back to the device's location hints. */ }
      const localeCountry = navigator.language.match(/[-_]([a-z]{2})$/i)?.[1];
      active = isRegion(saved) ? saved : regionFromTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone) ?? regionFromCountry(localeCountry) ?? 'EU';
      persist();
      // The page was built with EU prices; the head script hides them until this visitor's own are in.
      requestAnimationFrame(() => document.documentElement.removeAttribute('data-region-pending'));
      window.addEventListener('storage', (event) => {
        if (event.key === 'hotas_region' && isRegion(event.newValue)) {
          active = event.newValue;
          persist();
        }
      });
    },
  };
}
export const regionStore = createRegionStore();
