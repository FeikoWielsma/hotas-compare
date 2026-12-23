import type { CatalogItem } from './catalog';

/**
 * One matcher for every search box. People type product codes without their punctuation ("t16000", "x-56"),
 * old brand names, the aircraft they fly and the odd typo, so all of those have to find the hardware.
 */
export type Searchable = Pick<CatalogItem, 'name' | 'brandName' | 'category' | 'item_type' | 'formerBrandNames'> & Partial<Pick<CatalogItem, 'yokePart' | 'sensor' | 'handedness'>>;

const categoryWords: Record<CatalogItem['category'], string> = {
  base: 'base stick gimbal', grip: 'grip stick joystick', stick_fixed: 'stick joystick flightstick', throttle: 'throttle', quadrant: 'throttle quadrant',
  yoke: 'yoke', pedals: 'rudder pedals', module: 'module panel', hotas_bundle: 'hotas set stick throttle bundle', hosas_bundle: 'hosas dual stick set bundle',
  stick_combo: 'stick joystick combo bundle', yoke_bundle: 'yoke set bundle', system: 'system set bundle',
};
/** What someone means by a word that is not in the product's name. Each alternative is matched like typed text. */
const synonyms: Record<string, string[]> = {
  f16: ['f-16', 'viper', 'viperace'], f18: ['f-18', 'fa-18', 'hornet', 'navyace'], f15: ['f-15', 'strikeace'], f14: ['f-14', 'tomcat'], a10: ['a-10', 'warthog'],
  cessna: ['yoke', 'cessna'], boeing: ['boeing', 'yoke'], airbus: ['airbus', 'sidestick', 'airline', 'a320'], a320: ['airbus', 'sidestick', 'airline'], '737': ['boeing', 'yoke'],
  helicopter: ['collective', 'cyclic', 'rotor'], heli: ['collective', 'cyclic', 'rotor'], ffb: ['force feedback', 'ffb'], forcefeedback: ['force feedback', 'ffb'],
  hall: ['hall', 'contactless', 'magnetic'], dual: ['dual', 'hosas'], joystick: ['joystick', 'stick'], panel: ['panel', 'module'],
};
/** Words with a meaning of their own are never read as a typo of another: HOSAS is not a misspelt HOTAS. */
const vocabulary = new Set([...Object.values(categoryWords).flatMap((words) => words.split(' ')), ...Object.keys(synonyms)]);
const filler = new Set(['the', 'a', 'for', 'and', 'with', 'hand', 'handed', 'best', 'sim', 'flight']);

const plain = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const squash = (text: string) => plain(text).replace(/[^a-z0-9]+/g, '');
const wordsOf = (text: string) => plain(text).split(/[^a-z0-9]+/).filter(Boolean);

/** One wrong, missing, extra or swapped letter. */
function nearly(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (x: string, from: number) => x.slice(from);
  return rest(a, i + 1) === rest(b, i + 1) || rest(a, i + 1) === rest(b, i) || rest(a, i) === rest(b, i + 1)
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(a, i + 2) === rest(b, i + 2));
}

interface Entry { words: string[]; name: string; all: string }
const entries = new WeakMap<Searchable, Entry>();
function entryOf(item: Searchable): Entry {
  let entry = entries.get(item);
  if (!entry) {
    const parts = [item.brandName, ...item.formerBrandNames, item.name, categoryWords[item.category], item.yokePart ? `yoke ${item.yokePart}` : '', item.sensor ?? '', (item.handedness ?? []).join(' '), item.item_type];
    entry = { words: [...new Set(wordsOf(parts.join(' ')))], name: squash(item.name), all: parts.map(squash).join(' ') };
    entries.set(item, entry);
  }
  return entry;
}

/** 0 = no match. Higher is better: name hits first, then other words, then synonyms, then likely typos. */
function scoreWord(entry: Entry, word: string): number {
  if (entry.words.includes(word)) return entry.name.includes(word) ? 10 : 7;
  // Two letters or fewer inside a longer word are coincidence, not a match.
  if (word.length > 2 && entry.name.includes(word)) return 8;
  if (word.length > 2 && entry.all.includes(word)) return 5;
  if (synonyms[word]?.some((other) => entry.all.includes(squash(other)))) return 4;
  // A typo in the product's own name beats one in the words describing its category.
  const typo = word.length >= 5 && !/\d/.test(word) && !vocabulary.has(word) ? entry.words.filter((candidate) => candidate.length >= 4 && nearly(word, candidate)) : [];
  if (typo.length) return typo.some((candidate) => entry.name.includes(candidate)) ? 3 : 2;
  return 0;
}

/** Codes such as "x 56" or "f-16" are one word to the person typing them. */
function queryWords(query: string): string[] {
  const joined = plain(query).replace(/\b([a-z]{1,2})[\s.\-/]+(\d+[a-z]*)\b/g, '$1$2');
  const words = wordsOf(joined);
  const useful = words.filter((word) => !filler.has(word));
  return useful.length ? useful : words;
}

/** How well an item answers the query; 0 when any word of it finds nothing. An empty query matches everything equally. */
export function searchScore(item: Searchable, query: string): number {
  const words = queryWords(query);
  if (!words.length) return 1;
  const entry = entryOf(item);
  const scores = words.map((word) => scoreWord(entry, word));
  return scores.includes(0) ? 0 : scores.reduce((sum, score) => sum + score, 0) / scores.length;
}

export function searchItems<T extends Searchable>(items: T[], query: string): T[] {
  return items.map((item) => ({ item, score: searchScore(item, query) })).filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.item.name.length - b.item.name.length || a.item.name.localeCompare(b.item.name)).map(({ item }) => item);
}
