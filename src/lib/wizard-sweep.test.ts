import { beforeAll, describe, expect, it, vi } from 'vitest';
import { wizardItem, type WizardItem } from './client-items';
import { readContentCollections } from './fixtures/real-catalog';
import { mountFit } from './mounts';
import type { Region, UseCase } from './schema';
import { normalizeWizardAnswers, picksOf, PIECES, recommendLoadout, type WizardAnswers, type WizardPiece } from './wizard';

/**
 * Sweeps the wizard over the live catalog. Nothing here judges taste, so nothing here depends on prices or scores:
 * each check is a promise the setup page makes to a buyer, and one broken combination fails the build.
 */
const collections = vi.hoisted(() => ({ values: {} as Record<string, unknown[]> }));
vi.mock('astro:content', () => ({ getCollection: (name: string) => collections.values[name] }));

const wishes: Record<UseCase, WizardPiece[][]> = {
  modern_jet: [['stick'], ['stick', 'throttle'], ['stick', 'throttle', 'pedals']],
  ww2: [['stick', 'throttle'], ['stick', 'throttle', 'pedals']],
  space_hotas: [['stick', 'throttle'], ['stick', 'throttle', 'pedals']],
  space_hosas: [['stick', 'second_stick'], ['stick', 'second_stick', 'pedals']],
  heli: [['stick'], ['stick', 'collective', 'pedals'], ['stick', 'throttle', 'pedals']],
  ga: [['yoke', 'quadrant'], ['yoke', 'quadrant', 'pedals'], ['stick', 'quadrant', 'pedals']],
  airliner: [['yoke', 'quadrant'], ['yoke', 'quadrant', 'pedals'], ['stick', 'quadrant', 'pedals']],
};
const regions: Region[] = ['EU', 'UK', 'US'];
const catalogs = {} as Record<Region, WizardItem[]>;
beforeAll(async () => {
  collections.values = readContentCollections();
  const { getCatalogItems } = await import('./catalog');
  for (const region of regions) catalogs[region] = (await getCatalogItems(region)).map(wizardItem);
});

function check(answers: WizardAnswers, region: Region): string[] {
  const loadout = recommendLoadout(catalogs[region], answers, region);
  const owned = loadout.items.flatMap((item) => [item.id, ...item.componentIds]);
  const label = `${region} ${answers.platform} ${answers.useCase} ${answers.piecesNeeded.join('+')} ${answers.mountType} ${answers.budgetMax}`;
  const problems: string[] = [];
  const fail = (what: string) => problems.push(`${label}: ${what}`);
  if (!loadout.complete && (answers.platform === 'pc' || ['modern_jet', 'ga', 'airliner'].includes(answers.useCase))) fail('no setup at all');
  if (loadout.totalPrice > answers.budgetMax && loadout.overBudget === undefined) fail(`costs ${loadout.totalPrice} without saying so`);
  const covered = loadout.pieces.flatMap((piece) => piece.roles);
  if (loadout.complete) for (const piece of answers.piecesNeeded) if (!covered.includes(piece) && !loadout.postponed?.includes(piece) && !loadout.unavailable?.includes(piece)) fail(`${piece} silently missing`);
  if (new Set(covered).size !== covered.length) fail('two parts for one job');
  for (const piece of loadout.pieces) for (const item of piece.items) {
    const price = item.prices.find((entry) => entry.region === region);
    if (item.status !== 'current' || !price || price.availability === 'end_of_life') fail(`${item.id} is not for sale`);
    if (item.buyAs) fail(`${item.id} is not sold as a set`);
    if (item.offHand && piece.roles.includes('stick')) fail(`${item.id} is an off-hand stick`);
    if (item.item_type === 'component' && item.category !== 'base' && (item.needsHost || item.mount?.provides) && !piece.items.some((base) => mountFit(base.mount, item.mount, item.id))) fail(`${item.id} has nothing to plug into`);
    if (item.category === 'base' && piece.items.length < 2) fail(`${item.id} is a base without a grip`);
    if (answers.mountType === 'desk' && item.placement === 'mount_only' && !item.needsHost) fail(`${item.id} cannot stand on a desk`);
    if (answers.platform !== 'pc') {
      const support = item.platform_compatibility;
      if (support?.[answers.platform] !== 'supported') fail(`${item.id} is not supported on ${answers.platform}`);
      const needs = support?.[`${answers.platform}_requires`]?.any_of;
      if (needs && !needs.some((id) => owned.includes(id))) fail(`${item.id} needs ${needs.join(' or ')} on ${answers.platform}`);
    }
  }
  return problems;
}

describe('every setup the wizard suggests', () => {
  for (const platform of ['pc', 'xbox', 'ps5'] as const) {
    it(`can be bought, assembled and used on ${platform}`, () => {
      const problems = regions.flatMap((region) => (platform === 'pc' ? ['desk', 'clamp'] as const : ['desk'] as const).flatMap((mountType) => (Object.keys(wishes) as UseCase[]).flatMap((useCase) => wishes[useCase].flatMap((piecesNeeded) =>
        [75, 200, 500, 1000, 2500].flatMap((budgetMax) => check(normalizeWizardAnswers({ useCase, piecesNeeded, budgetMax, mountType, platform }), region))))));
      expect(problems).toEqual([]);
    }, 60_000);
  }

  it('keeps its promises when a pick is pinned', () => {
    const problems = regions.flatMap((region) => (['pc', 'xbox'] as const).flatMap((platform) => (['modern_jet', 'ga', 'space_hosas'] as const).flatMap((useCase) => [100, 250, 750].flatMap((budgetMax) => {
      const answers = normalizeWizardAnswers({ useCase, budgetMax, platform });
      const before = recommendLoadout(catalogs[region], answers, region);
      return picksOf(before).flatMap((pin) => {
        const after = recommendLoadout(catalogs[region], answers, region, { pinned: [pin] });
        const label = `${region} ${platform} ${useCase} ${budgetMax} ${pin}`;
        const kept = picksOf(after).some((ids) => ids.join() === pin.join());
        return [
          ...(kept || after.dropped.length ? [] : [`${label}: pin silently lost`]),
          // Pinning what is already suggested asks for nothing new. A tenth is allowed: pinned parts are not swapped for a cheaper set.
          ...(kept && after.totalPrice > before.totalPrice * 1.1 && after.totalPrice > budgetMax ? [`${label}: ${before.totalPrice} became ${after.totalPrice}`] : []),
        ];
      });
    }))));
    expect(problems).toEqual([]);
  }, 60_000);

  it('can include every set that is for sale', () => {
    const styles = Object.keys(wishes) as UseCase[];
    const hidden = catalogs.EU.filter((item) => item.item_type === 'bundle' && item.status === 'current' && !item.buyAs && !item.budgetGear
      && item.prices.some((price) => price.region === 'EU' && price.availability !== 'end_of_life'))
      .filter((item) => !styles.some((useCase) => {
        const roles = PIECES.filter((piece) => piece !== 'pedals');
        return [roles, [...PIECES], ['stick', 'throttle'], ['stick'], ['second_stick'], ['quadrant'], ['throttle'], ['yoke', 'quadrant', 'pedals'], ['stick', 'second_stick'], ['collective']].some((piecesNeeded) =>
          !recommendLoadout([item, ...catalogs.EU.filter((other) => item.componentIds.includes(other.id))], normalizeWizardAnswers({ useCase, piecesNeeded: piecesNeeded as WizardPiece[], budgetMax: 90000, mountType: 'clamp', hasExistingPedals: !piecesNeeded.includes('pedals') }), 'EU', { pinned: [[item.id]] }).dropped.length);
      })).map((item) => item.id);
    expect(hidden).toEqual([]);
  }, 60_000);
});
