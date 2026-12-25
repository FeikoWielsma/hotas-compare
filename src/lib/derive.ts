import type {
  Component,
  ControlItem,
  Price,
  Region,
  UseCase,
} from './schema';

export interface ControlsSummary {
  totalLogicalButtons: number;
  physicalButtons: number;
  triggerStages: number;
  hatCount: number;
  ministickCount: number;
  hasMinistick: boolean;
  hasBrakeAxis: boolean;
  encoderCount: number;
  toggleCount: number;
  sliderCount: number;
  detentCount: number;
  rockerCount: number;
  estimatedAxesCount: number;
}

export function deriveControlsSummary(controls: ControlItem[] = []): ControlsSummary {
  let physicalButtons = 0;
  let triggerStages = 0;
  let hatCount = 0;
  let ministickCount = 0;
  let hasBrakeAxis = false;
  let encoderCount = 0;
  let toggleCount = 0;
  let sliderCount = 0;
  let detentCount = 0;
  let rockerCount = 0;
  let estimatedAxes = 0;
  let totalLogicalButtons = 0;

  for (const ctrl of controls) {
    switch (ctrl.type) {
      case 'trigger': {
        triggerStages += (ctrl.stages ?? 0) * (ctrl.count ?? 1);
        totalLogicalButtons += (ctrl.stages ?? 0) * (ctrl.count ?? 1);
        break;
      }
      case 'hat': {
        const count = ctrl.count || 1;
        hatCount += count;
        // Each hat direction can be a logical button
        totalLogicalButtons += count * (ctrl.ways ?? 0);
        if (ctrl.push) {
          totalLogicalButtons += count;
        }
        break;
      }
      case 'analog_ministick': {
        const count = ctrl.count || 1;
        ministickCount += count;
        estimatedAxes += count * 2; // X and Y
        if (ctrl.push) {
          totalLogicalButtons += count;
        }
        break;
      }
      case 'button': {
        const count = ctrl.count || 1;
        physicalButtons += count;
        totalLogicalButtons += count;
        break;
      }
      case 'lever': {
        const count = ctrl.count || 1;
        if (ctrl.analog) {
          estimatedAxes += count;
          if (ctrl.kind === 'brake') {
            hasBrakeAxis = true;
          }
        } else if (ctrl.analog === false) {
          totalLogicalButtons += count;
        }
        totalLogicalButtons += count * (ctrl.button_contacts ?? (ctrl.push ? 1 : 0));
        break;
      }
      case 'scroll_wheel':
      case 'encoder': {
        const count = ctrl.count || 1;
        if (ctrl.type === 'encoder') encoderCount += count;
        // Encoders typically send 2 logical inputs (CW and CCW) + optional push
        totalLogicalButtons += count * 2;
        if (ctrl.push) {
          totalLogicalButtons += count * (ctrl.push_stages ?? 1);
        }
        break;
      }
      case 'toggle': {
        const count = ctrl.count || 1;
        toggleCount += count;
        totalLogicalButtons += count * (ctrl.ways ?? 0);
        if (ctrl.push) totalLogicalButtons += count;
        break;
      }
      case 'slider': {
        const count = ctrl.count || 1;
        sliderCount += count;
        if (ctrl.analog === false) totalLogicalButtons += count * (ctrl.positions ?? 0);
        else if (ctrl.analog === true) estimatedAxes += count;
        break;
      }
      case 'detent': {
        detentCount += ctrl.count || 1;
        break;
      }
      case 'rocker': {
        const count = ctrl.count || 1;
        rockerCount += count;
        if (ctrl.analog) estimatedAxes += count;
        else if (ctrl.analog === false) totalLogicalButtons += count * 2;
        if (ctrl.push) totalLogicalButtons += count;
        break;
      }
      case 'rotary': {
        const count = ctrl.count || 1;
        if (ctrl.mode === 'selector') totalLogicalButtons += count * (ctrl.positions ?? 0);
        else if (ctrl.mode === 'analog') estimatedAxes += count;
        if (ctrl.push) totalLogicalButtons += count;
        break;
      }
      case 'switch': {
        // A generic switch specification establishes physical count, not its binding behavior.
        break;
      }
      case 'axis': {
        estimatedAxes += ctrl.count;
        if (ctrl.kind === 'toe_brake') hasBrakeAxis = true;
        break;
      }
    }
  }

  return {
    totalLogicalButtons,
    physicalButtons,
    triggerStages,
    hatCount,
    ministickCount,
    hasMinistick: ministickCount > 0,
    hasBrakeAxis,
    encoderCount,
    toggleCount,
    sliderCount,
    detentCount,
    rockerCount,
    estimatedAxesCount: estimatedAxes,
  };
}

export interface DerivedComponentStats {
  controlsSummary: ControlsSummary;
  totalAxes: number;
}

export function deriveComponentStats(component: Component): DerivedComponentStats {
  const summary = deriveControlsSummary(component.controls);
  const hardwareAxesCount = component.hardware?.axes?.length ?? 0;
  // The maker's total counts axes nobody has itemised, but never hides ones that are.
  const totalAxes = Math.max(component.hardware?.axis_count ?? 0, hardwareAxesCount, component.hardware?.axis_count === undefined ? summary.estimatedAxesCount : 0);

  return {
    controlsSummary: summary,
    totalAxes,
  };
}

/** Standard VAT rates used to estimate a comparable price when a store lists EU/UK prices ex VAT. EU uses the Dutch rate. */
export const VAT_RATES: Partial<Record<Region, number>> = { EU: 0.21, UK: 0.2 };

/** The price fields every calculation needs; pages that never link to a store are not sent its address. */
export type PriceLike = Omit<Price, 'url' | 'history'> & Partial<Pick<Price, 'url' | 'history'>>;

/** A price as shown to visitors: ex-VAT EU/UK listings get VAT added so they compare fairly with incl-VAT listings. */
export interface DisplayPrice extends PriceLike {
  vatEstimated: boolean;
  /** The amount the store actually lists, before any VAT estimate. */
  listedAmount: number;
}

export function displayPrice(price: PriceLike): DisplayPrice {
  const rate = VAT_RATES[price.region];
  if (price.incl_vat || rate == null) return { ...price, vatEstimated: false, listedAmount: price.amount };
  const withVat = (amount: number) => Math.round(amount * (1 + rate) * 100) / 100;
  return { ...price, amount: withVat(price.amount), ...(price.list_amount ? { list_amount: withVat(price.list_amount) } : {}), incl_vat: true, vatEstimated: true, listedAmount: price.amount };
}

/** Once a sale's end date has passed the normal price applies, also when nobody has checked the store since. */
function currentPrice<T extends PriceLike>(price: T, now: Date): T {
  if (!price.sale_ends || !price.list_amount || now.toISOString().slice(0, 10) <= price.sale_ends) return price;
  return { ...price, amount: price.list_amount, list_amount: undefined, sale_ends: undefined };
}

export function regionalPrices(prices: PriceLike[], region: Region, now = new Date()): DisplayPrice[] {
  return prices.filter(price => price.region === region).map((price) => displayPrice(currentPrice(price, now))).sort((a, b) => a.amount - b.amount);
}

/** What a set that no store sells costs when its parts are bought separately; a region is left out when a part has no price there. */
export function sumOfParts(parts: PriceLike[][]): Price[] {
  return (['EU', 'UK', 'US'] as const).flatMap((region) => {
    const offers = parts.map((prices) => regionalPrices(prices, region)[0]);
    if (!offers.length || offers.some((offer) => !offer)) return [];
    const total = (amount: (offer: DisplayPrice) => number) => Math.round(offers.reduce((sum, offer) => sum + amount(offer), 0) * 100) / 100;
    const amount = total((offer) => offer.amount), normal = total((offer) => offer.list_amount ?? offer.amount);
    const worst = availabilityOrder.find((state) => offers.some((offer) => offer.availability === state));
    return [{
      kind: 'official' as const, region, currency: offers[0].currency, amount, incl_vat: offers[0].incl_vat, store: 'parts bought separately', url: '#buy-as',
      verified: offers.map((offer) => offer.verified).sort()[0], source: 'manual' as const,
      ...(normal > amount ? { list_amount: normal, ...((ends) => ends.length ? { sale_ends: ends[0] } : {})(offers.flatMap((offer) => offer.sale_ends ?? []).sort()) } : {}), ...(worst ? { availability: worst } : {}),
    }];
  });
}
const availabilityOrder = ['end_of_life', 'out_of_stock', 'preorder', 'in_stock'] as const;

export function priceOfferLabel(price: PriceLike): string {
  const amount = new Intl.NumberFormat('en', { style: 'currency', currency: price.currency }).format(price.amount);
  return price.kind === 'street' ? `${amount} street · ${price.store}` : `${amount} official · ${price.store}`;
}

/** Short tax label for a displayed price. */
export function vatLabel(price: DisplayPrice): string {
  return price.vatEstimated ? 'incl. VAT, est.' : price.incl_vat ? 'incl. VAT' : 'excl. tax';
}

export interface ResolvedPrice {
  price?: DisplayPrice;
  isStale: boolean;
  daysOld?: number;
  formatted?: string;
}

export function resolvePrice(
  prices: PriceLike[] = [],
  targetRegion: Region = 'EU',
  referenceDate: Date = new Date()
): ResolvedPrice {
  const match = regionalPrices(prices, targetRegion, referenceDate)[0];
  if (!match) {
    return { isStale: false };
  }

  const verifiedDate = new Date(match.verified);
  const diffTime = Math.abs(referenceDate.getTime() - verifiedDate.getTime());
  const daysOld = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  const isStale = daysOld > 90;

  const symbol = match.currency === 'EUR' ? '€' : match.currency === 'GBP' ? '£' : '$';
  const formatted = `${symbol}${match.amount} (${vatLabel(match)})`;

  return {
    price: match,
    isStale,
    daysOld,
    formatted,
  };
}

export interface ScoredRecommendation {
  score: number;
  fitScore: number;
  breakdown: string[];
}

/** Out of 100: each fit point is worth 12, on a floor of 28 that the wizard's bonuses and penalties are tuned against. */
export function scoreItemForUseCase(useCaseFit: Component['use_case_fit'], useCase: UseCase): ScoredRecommendation {
  const fitScore = useCaseFit[useCase] ?? 3;
  return { score: Math.round(28 + fitScore * 12), fitScore, breakdown: [`Use-case fit for ${useCase}: ${fitScore}/5`] };
}
