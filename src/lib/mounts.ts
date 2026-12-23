import type { Component } from './schema';
import { groupOf } from './fit-groups';

type Mount = Component['mount'];
export type MountPart = Pick<Component, 'category' | 'name' | 'mount'>;

/**
 * Whether the maker of either part says they connect: `full`, or `limited` when it warns that functions are missing.
 * There is deliberately no rule that one connector equals another: that a plug fits says nothing about the wiring.
 */
export function mountFit(base: Mount, part: Mount, partId: string): 'full' | 'limited' | null {
  if (base?.also_accepts?.includes(partId)) return 'full';
  if (!part?.provides) return null;
  if (base?.accepts?.includes(part.provides)) return 'full';
  return base?.accepts_limited?.includes(part.provides) ? 'limited' : null;
}

/** Grips, throttle heads and yoke handles that do nothing until they are on a base. */
export const mountsOnBase = (part: Pick<Component, 'mount' | 'category'>) => part.category !== 'base' && !!part.mount?.provides;

/** Throttle and collective parts share connectors with joystick parts, but a joystick grip there gives no pitch or roll. */
export const sameJob = (a: MountPart, b: MountPart) => (groupOf(a.category, a.name) === 'throttles') === (groupOf(b.category, b.name) === 'throttles');
