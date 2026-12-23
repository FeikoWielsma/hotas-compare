import { isListed } from './visibility';
import { mountFit, mountsOnBase, sameJob } from './mounts';
import { isSuperseded, resolveSuccessor } from './successors';
import { isYokeHandle } from './yoke-parts';
import type { Bundle, Component, ReviewTag, UpgradePath } from './schema';

export interface LinkedItem { id: string; name: string; href: string; reviewTag: ReviewTag | null; /** Fits, but its maker warns that some functions do not work. */ limited?: true }
export interface ResolvedUpgrade extends Omit<LinkedItem, 'href' | 'limited'> { href: string | null; note: string; source?: string }

const latestTag = (data: Component | Bundle): ReviewTag | null =>
  [...data.external_reviews].sort((a, b) => b.date.localeCompare(a.date))[0]?.tag ?? null;

/** Resolve curated upgrade targets; a missing target is a content error, like a missing bundle member. */
export function resolveUpgradePaths(
  owner: string, paths: UpgradePath[], components: Map<string, Component>, bundles: Map<string, Bundle>,
): ResolvedUpgrade[] {
  return paths.filter((path) => {
    const target = components.get(path.to) ?? bundles.get(path.to);
    return !target || !isSuperseded(target) || !resolveSuccessor(path.to, target, components, bundles);
  }).map((path) => {
    const component = components.get(path.to), bundle = bundles.get(path.to);
    const data = component ?? bundle;
    if (!data) throw new Error(`"${owner}" has an upgrade path to missing item "${path.to}"`);
    return { id: path.to, name: data.name, href: isListed(data) ? `/${component ? 'components' : 'bundles'}/${path.to}` : null, reviewTag: latestTag(data), note: path.note, ...(path.source ? { source: path.source } : {}) };
  });
}

const tagOrder: Record<string, number> = { recommended: 0, mixed: 2, neutral: 2, avoid: 3 };

/** Grips that fit a base, or bases that fit a grip, according to their makers. Recommended first. */
export function compatibleParts(
  ownId: string, item: Component, components: Map<string, Component>,
): { kind: 'grips' | 'handles' | 'bases' | 'yoke_bases'; items: LinkedItem[] } | null {
  const isBase = (item.mount?.accepts?.length ?? 0) > 0;
  const isGrip = mountsOnBase(item);
  if (!isBase && !isGrip) return null;
  const items = [...components].filter(([otherId, other]) => isListed(other) && other.status !== 'discontinued' && sameJob(item, other) && (isBase
    ? mountsOnBase(other) && mountFit(item.mount, other.mount, otherId)
    : (other.mount?.accepts?.length ?? 0) > 0 && mountFit(other.mount, item.mount, ownId)))
    .map(([id, data]) => ({ id, name: data.name, href: `/components/${id}`, reviewTag: latestTag(data), ...((isBase ? mountFit(item.mount, data.mount, id) : mountFit(data.mount, item.mount, ownId)) === 'limited' ? { limited: true as const } : {}) }))
    .sort((a, b) => Number(!!a.limited) - Number(!!b.limited) || (tagOrder[a.reviewTag ?? ''] ?? 1) - (tagOrder[b.reviewTag ?? ''] ?? 1) || a.name.localeCompare(b.name));
  return { kind: isBase ? (items.every(({ id }) => components.get(id)?.category === 'yoke') && items.length ? 'handles' : 'grips') : isYokeHandle(item) ? 'yoke_bases' : 'bases', items };
}
