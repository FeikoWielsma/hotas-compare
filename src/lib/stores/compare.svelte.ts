import { MAX_COMPARE_ITEMS } from '../compare-constants';
export { MAX_COMPARE_ITEMS } from '../compare-constants';
const STORAGE_KEY = 'hotas_compare';
function normalize(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is string => typeof id === 'string' && id.trim().length > 0).map((id) => id.trim()))].slice(0, MAX_COMPARE_ITEMS);
}

const onComparePage = () => /^\/compare\/?$/.test(location.pathname);
const same = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));

function createCompareStore() {
  /** The visitor's own comparison, kept between visits. */
  let own = $state<string[]>([]);
  /** A comparison opened from a link. It is only looked at: `own` stays as it was until the visitor takes it over. */
  let linked = $state<string[] | null>(null);
  let initialized = false;
  function readLink(): string[] | null {
    const params = new URL(location.href).searchParams;
    if (!onComparePage() || !params.has('items')) return null;
    const ids = normalize((params.get('items') ?? '').split(','));
    return same(ids, own) ? null : ids;
  }
  /** Show the comparison in the address. With nothing saved there is nothing to protect, so it simply becomes the visitor's. */
  function open() {
    const link = readLink();
    if (link && !own.length) { own = link; linked = null; persist(); } else linked = link;
  }
  function readSaved(value: string | null) {
    try { return normalize(JSON.parse(value ?? '[]')); } catch { return []; }
  }
  function persist() {
    if (!linked) try { localStorage.setItem(STORAGE_KEY, JSON.stringify(own)); } catch { /* In-memory selection still works. */ }
    if (!onComparePage()) return;
    const url = new URL(location.href), items = linked ?? own;
    if (items.length) url.searchParams.set('items', items.join(','));
    else url.searchParams.delete('items');
    history.replaceState(history.state, '', url);
  }
  function set(items: string[]) {
    if (linked) linked = items; else own = items;
    persist();
  }
  return {
    get items(): readonly string[] { return [...(linked ?? own)]; },
    /** True while showing a comparison from a link that differs from a saved one worth keeping. */
    get fromLink() { return linked !== null; },
    get href() { return `/compare?${new URLSearchParams({ items: (linked ?? own).join(',') })}`; },
    init() {
      if (initialized || typeof window === 'undefined') return;
      initialized = true;
      try { own = readSaved(localStorage.getItem(STORAGE_KEY)); } catch { /* Storage can be disabled. */ }
      open();
      persist();
      window.addEventListener('popstate', () => { open(); });
      window.addEventListener('storage', (event) => {
        if (event.key !== STORAGE_KEY) return;
        own = readSaved(event.newValue);
        if (!linked) persist();
      });
    },
    /** Replace the saved comparison with the linked one. */
    keepLinked() {
      if (!linked) return;
      own = linked; linked = null; persist();
    },
    /** Leave the link and go back to the saved comparison. */
    showOwn() { linked = null; persist(); },
    addItem(id: string): boolean {
      if (typeof window === 'undefined') return false;
      this.init();
      const items = linked ?? own;
      if (!id.trim() || items.length >= MAX_COMPARE_ITEMS || items.includes(id.trim())) return false;
      set([...items, id.trim()]); return true;
    },
    removeItem(id: string) {
      if (typeof window === 'undefined') return;
      this.init(); set((linked ?? own).filter((item) => item !== id));
    },
    hasItem(id: string) { return (linked ?? own).includes(id); },
    clear() {
      if (typeof window === 'undefined') return;
      this.init(); set([]);
    },
  };
}
export const compareStore = createCompareStore();
