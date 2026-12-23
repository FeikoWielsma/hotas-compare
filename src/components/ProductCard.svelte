<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import BrandMark from './BrandMark.svelte';
  import Explain from './Explain.svelte';
  import GimbalBadge from './GimbalBadge.svelte';
  import type { CardItem } from '../lib/client-items';
  import type { UseCase } from '../lib/schema';
  import { itemCategoryLabel, detailHref, formatAmount, thumbnailSrc, resolveItemRegion } from '../lib/catalog-ui';
  import { bestFits, cardFacts, flyingStyles } from '../lib/catalog-columns';
  import { toFitScore } from '../lib/fit-groups';
  import { availabilityLabels, statusLabels } from '../lib/labels';
  import { vatLabel } from '../lib/derive';
  import { regionStore } from '../lib/stores/region.svelte';
  import { compareStore, MAX_COMPARE_ITEMS } from '../lib/stores/compare.svelte';
  /** `styles` are the visitor's flying styles; without them the card shows the item's two strongest. `picker` renders under the name (family and hand variants). */
  let { item, styles = [], picker }: { item: CardItem; styles?: UseCase[]; picker?: Snippet } = $props();
  const active = $derived(resolveItemRegion(item, regionStore.region));
  const selected = $derived(compareStore.hasItem(item.id));
  const full = $derived(!selected && compareStore.items.length >= MAX_COMPARE_ITEMS);
  const photo = $derived(thumbnailSrc(item.images[0]?.file, 480));
  const facts = $derived(cardFacts(item));
  const shown = $derived(styles.length ? styles : bestFits(item));
  const meters = $derived(shown.map((key) => {
    const style = flyingStyles.find((s) => s.key === key)!;
    const value = toFitScore(item.use_case_fit[key]), ranked = item.fitRanked.includes(key);
    return { key, label: style.short, ranked, value, title: `${style.label} fit: ${value}/5, ${ranked ? 'ranked by hand' : 'estimated from the specs'}` };
  }));
  /** Neutral says nothing yet, so it is not shown. */
  const review = $derived(item.latestReview?.tag && item.latestReview.tag !== 'neutral' ? item.latestReview : null);
  const reviewLabels: Record<string, string> = { recommended: 'recommends', mixed: 'mixed', avoid: 'avoid' };
  /** What has to be bought or arranged before this does anything. */
  const caveats = $derived([
    ...(item.needsHost ? [{ text: item.category === 'yoke' || item.category === 'grip' || item.category === 'throttle' ? 'Needs a base' : 'Needs a host' }] : item.category === 'base' ? [{ text: item.yokePart ? 'Needs a handle' : 'Needs a grip' }] : []),
    ...(item.placement === 'mount_only' && !item.needsHost ? [{ text: 'Mount required', term: 'mount_only' as const }] : []),
    ...(item.needsPedals ? [{ text: 'Add pedals', term: 'pedals' as const }] : []),
  ] as { text: string; term?: 'mount_only' | 'pedals' }[]);
  const price = $derived(active.resolvedPrice.price);
  const stockNote = $derived(price?.availability && price.availability !== 'in_stock' ? availabilityLabels[price.availability] : item.buyAs ? 'Sum of separate parts' : '');
  const money = (amount: number, currency: string) => new Intl.NumberFormat('en', { style: 'currency', currency }).format(amount);
  onMount(() => { regionStore.init(); compareStore.init(); });
</script>

<article class:selected>
  <a class="photo" href={detailHref(item)} aria-hidden="true" tabindex="-1">{#if photo}<img src={photo} alt="" loading="lazy" />{:else}<span class="nophoto">No photo</span>{/if}</a>
  <div class="body">
    <p class="brand"><BrandMark brand={item.brand} name={item.brandName} size={18} /><span>{item.brandName}</span><span class="category">{itemCategoryLabel(item)}</span></p>
    <h3><a href={detailHref(item)}>{item.name}</a></h3>
    {@render picker?.()}
    {#if facts}<p class="facts">{facts}</p>{/if}
    {#if review || item.gimbalType || caveats.length || item.status !== 'current'}<div class="chips">
      {#if item.status !== 'current'}<span class="chip">{statusLabels[item.status]}</span>{/if}
      {#if review}<a class={`chip ${review.tag}`} href={review.url} rel="external noopener" title={review.summary}>{review.reviewerName} {reviewLabels[review.tag]}</a>{/if}
      {#if item.gimbalType}<GimbalBadge type={item.gimbalType} />{/if}
      {#each caveats as { text, term } (text)}<span class="chip mixed">{text}{#if term}<Explain {term} />{/if}</span>{/each}
    </div>{/if}
    <div class="fits">
      {#each meters as meter (meter.key)}<div class="meter" class:estimate={!meter.ranked} title={meter.title}><span>{meter.label}</span><span class="segments" aria-hidden="true">{#each [1, 2, 3, 4, 5] as step}<i class:on={step <= meter.value} class:strong={meter.value >= 4}></i>{/each}</span><b>{meter.value}/5</b></div>{/each}
    </div>
    <div class="purchase">
      <p class="price" title={price ? vatLabel(price) : undefined}>
        {#if price}<strong>{formatAmount(active)}</strong>{#if price.list_amount}<s>{money(price.list_amount, price.currency)}</s>{/if}{:else}<span class="none">No {regionStore.region} price</span>{/if}
        {#if stockNote}<small>{stockNote}</small>{:else if active.resolvedPrice.isStale}<small title={`Last checked ${price?.verified}`}>Old price</small>{/if}
      </p>
      <button type="button" class="compare" aria-label={`${selected ? 'Remove' : 'Add'} ${item.name} ${selected ? 'from' : 'to'} comparison`} aria-pressed={selected} disabled={full} title={full ? 'Comparison is full. Remove an item to add another (maximum 4).' : undefined} onclick={() => selected ? compareStore.removeItem(item.id) : compareStore.addItem(item.id)}><span class="box" aria-hidden="true">{selected ? '✓' : ''}</span>Compare</button>
    </div>
  </div>
</article>

<style>
  article { content-visibility: auto; contain-intrinsic-size: auto 440px; display: flex; flex-direction: column; min-width: 0; color: var(--color-ink); font-family: var(--font-sans); background: var(--color-surface); border: 1px solid var(--color-rule); border-radius: 2px; transition: border-color .2s, box-shadow .2s; }
  article:hover { border-color: color-mix(in srgb, var(--color-accent) 50%, var(--color-rule)); box-shadow: 0 6px 18px #172e4212; }
  article.selected { border-color: var(--color-accent); box-shadow: inset 0 3px var(--color-accent); }
  .photo { display: grid; place-items: center; aspect-ratio: 4 / 3; background: #fff; border-bottom: 1px solid var(--color-rule); overflow: hidden; text-decoration: none; }
  .photo img { width: 100%; height: 100%; object-fit: contain; padding: .65rem; }
  .nophoto { color: #586875; font-size: .8125rem; }
  .body { display: flex; flex-direction: column; gap: .4rem; flex: 1; padding: .7rem .8rem .8rem; }
  .brand { display: flex; flex-wrap: wrap; align-items: center; gap: .1rem .4rem; margin: 0; color: var(--color-accent); font-size: .75rem; font-weight: 600; min-width: 0; }
  .category { margin-left: auto; color: var(--color-muted); font-weight: 500; }
  h3 { font: 600 .95rem/1.3 var(--font-sans); margin: 0; overflow-wrap: anywhere; } h3 a { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; color: inherit; text-decoration: none; } h3 a:hover { color: var(--color-accent); }
  .facts { margin: 0; color: var(--color-muted); font-size: .75rem; line-height: 1.45; }
  .chips { display: flex; flex-wrap: wrap; align-items: center; gap: .3rem; }
  .chip { display: inline-flex; align-items: center; min-height: 24px; padding: 0 .4rem; border: 1px solid var(--color-rule); border-radius: 2px; color: var(--color-muted); font: 600 .7rem/1.2 var(--font-sans); text-decoration: none; } a.chip:hover { text-decoration: underline; }
  .chip.recommended { color: var(--color-success); } .chip.mixed { color: var(--color-warn); } .chip.avoid { color: var(--color-danger); }
  .fits { display: flex; flex-direction: column; gap: .25rem; margin-top: .1rem; }
  .meter { display: grid; grid-template-columns: 4.2rem minmax(0, 1fr) 2.2rem; align-items: center; gap: .5rem; font-size: .7rem; color: var(--color-muted); }
  .meter b { color: var(--color-ink); text-align: right; font-variant-numeric: tabular-nums; }
  .segments { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 2px; } .segments i { height: 6px; background: var(--color-photo); } .segments i.on { background: #7d8a93; } .segments i.on.strong { background: var(--color-accent); }
  .estimate .segments i.on { background: transparent; box-shadow: inset 0 0 0 1px #7d8a93; } .estimate .segments i.on.strong { box-shadow: inset 0 0 0 1px var(--color-accent); }
  .purchase { margin-top: auto; padding-top: .5rem; display: flex; align-items: end; justify-content: space-between; gap: .4rem; flex-wrap: wrap; }
  .price { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 .4rem; margin: 0; min-width: 0; font-variant-numeric: tabular-nums; } .price strong { font-size: 1.1rem; } .price s, .price small, .none { color: var(--color-muted); font-size: .75rem; } .price small { flex-basis: 100%; color: var(--color-warn); }
  .compare { display: inline-flex; align-items: center; gap: .35rem; min-height: 32px; padding: 0 .5rem; border: 1px solid var(--color-rule); border-radius: 2px; background: transparent; color: var(--color-ink); font: 600 .75rem/1 var(--font-sans); cursor: pointer; } .compare:hover { border-color: var(--color-accent); } .compare:disabled { opacity: .55; cursor: not-allowed; }
  .box { display: inline-grid; place-items: center; width: .95rem; height: .95rem; border: 1.5px solid var(--color-muted); border-radius: 2px; font-size: .65rem; color: var(--color-surface); } .selected .box { background: var(--color-accent); border-color: var(--color-accent); }
  :is(a, button):focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { article { transition: none; } }
</style>
