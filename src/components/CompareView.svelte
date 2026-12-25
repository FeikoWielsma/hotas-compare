<script lang="ts">
  import { onMount } from 'svelte';
  import { controlTypes, inventoryCount } from '../lib/control-inventory';
  import type { CatalogItem } from '../lib/catalog';
  import { loadItem } from '../lib/client-data';
  import ProductPicker from './ProductPicker.svelte';
  import { toFitScore } from '../lib/fit-groups';
  import { platforms, platformSupport } from '../lib/platforms';
  import { itemCategoryLabel, detailHref, formatAmount, thumbnailSrc, useCases, resolveItemRegion } from '../lib/catalog-ui';
  import { compareStore, MAX_COMPARE_ITEMS } from '../lib/stores/compare.svelte';
  import { regionStore } from '../lib/stores/region.svelte';
  import { availabilityLabels, formatDate, humanize, placementLabels, statusLabels } from '../lib/labels';
  import { gimbalLabels } from '../lib/glossary';
  /** Loaded products by id; null when the product does not exist or could not be loaded. */
  let loaded = $state.raw<Record<string, CatalogItem | null>>({});
  let showAll = $state(false);
  let message = $state('');
  const selected = $derived(compareStore.items.map((id) => {
    const item = loaded[id];
    return { id, loading: item === undefined, item: item ? resolveItemRegion(item, regionStore.region) : null };
  }));
  const requested = new Set<string>();
  $effect(() => {
    for (const id of compareStore.items) {
      if (requested.has(id)) continue;
      requested.add(id);
      loadItem(id).then((item) => { loaded = { ...loaded, [id]: item }; }, () => { loaded = { ...loaded, [id]: null }; });
    }
  });
  type Row = { label: string; value: (item: CatalogItem) => string | number | null };
  const known = (value: string | null | undefined) => value && !/^unknown( \/ unknown)*$/i.test(value) ? value : null;
  const hosted = (item: CatalogItem) => [
    item.needsHost ? 'A base or host to plug into' : '', item.category === 'base' ? 'A grip' : '',
    item.placement === 'mount_only' && !item.needsHost ? 'A desk clamp or cockpit mount' : '', item.needsPedals ? 'Pedals for rudder' : '',
  ].filter(Boolean).join('\n') || 'Nothing else';
  const platform = (item: CatalogItem, key: 'pc' | 'xbox' | 'ps5') => {
    const support = platformSupport(item.platform_compatibility, key);
    return key !== 'pc' && item.platform_compatibility?.[`${key}_requires`] ? `${support}, with another product` : support;
  };
  /** A row says something about at least one product, or it is not shown: null means "not documented". */
  const groups: { title: string; rows: Row[] }[] = [
    { title: 'Price', rows: [
      { label: 'Normal price', value: (i) => { const p = i.resolvedPrice.price; return p?.list_amount ? new Intl.NumberFormat('en', { style: 'currency', currency: p.currency }).format(p.list_amount) : null; } },
      { label: 'Stock', value: (i) => i.resolvedPrice.price?.availability ? availabilityLabels[i.resolvedPrice.price.availability] : i.status !== 'current' ? statusLabels[i.status] : null },
      { label: 'Tax', value: (i) => i.resolvedPrice.price ? i.resolvedPrice.price.vatEstimated ? 'Includes VAT (estimated)' : i.resolvedPrice.price.incl_vat ? 'Includes VAT' : 'Excludes tax' : null },
      { label: 'Price checked', value: (i) => i.resolvedPrice.price ? `${formatDate(i.resolvedPrice.price.verified)}${i.resolvedPrice.isStale ? ' (old)' : ''}` : null },
      { label: 'You also need', value: hosted },
    ] },
    { title: 'Verdict', rows: [
      { label: 'Latest review', value: (i) => i.latestReview ? `${i.latestReview.reviewerName}: ${i.latestReview.tag}\n${i.latestReview.summary}` : null },
      ...useCases.map(({ key, label }) => ({ label: `${label} fit`, value: (i: CatalogItem) => `${toFitScore(i.use_case_fit[key])} / 5${i.fitRanked.includes(key) ? '' : ' (estimate)'}` })),
    ] },
    { title: 'Works with', rows: platforms.map(({ key, label }) => ({ label, value: (i: CatalogItem) => platform(i, key) })) },
    { title: 'Build and feel', rows: [
      { label: 'Gimbal', value: (i) => i.gimbalType ? gimbalLabels[i.gimbalType] : null },
      { label: 'Sensors', value: (i) => i.sensor?.split(', ').map(humanize).join(', ') ?? null },
      { label: 'Adjustable force', value: (i) => known(i.mechanics.forceAdjustable) },
      { label: 'Swappable cams', value: (i) => known(i.mechanics.cams) },
      { label: 'Damping', value: (i) => known(i.mechanics.damping) },
      { label: 'Hand', value: (i) => i.handedness.map(humanize).join(' / ') || null },
      { label: 'Placement', value: (i) => i.placement ? placementLabels[i.placement] : null },
      { label: 'Weight', value: (i) => i.weightG ? i.weightG >= 1000 ? `${Number((i.weightG / 1000).toFixed(2))} kg` : `${i.weightG} g` : null },
      { label: 'Size', value: (i) => i.dimensionsMm ? `${i.dimensionsMm.join(' × ')} mm` : null },
    ] },
    { title: 'Controls', rows: [
      { label: 'Axes', value: (i) => i.totalAxes === 0 && !i.axisCountKnown ? null : i.totalAxes },
      { label: 'Button inputs (estimate)', value: (i) => i.totalLogicalButtons || null },
      ...controlTypes.filter(({ type }) => type !== 'axis').map(({ type, label }) => ({ label, value: (i: CatalogItem) => { const text = inventoryCount(i.controlSections ?? [], type); return /^not documented$/i.test(text) ? null : text; } })),
    ] },
  ];
  const products = $derived(selected.flatMap(({ item }) => item ? [item] : []));
  const informative = (row: Row) => products.some((item) => { const value = row.value(item); return value !== null && value !== '0'; });
  const differs = (row: Row) => new Set(products.map((item) => row.value(item))).size > 1;
  const filled = $derived(groups.map((group) => ({ ...group, rows: group.rows.filter(informative) })));
  const sameCount = $derived(products.length > 1 ? filled.reduce((sum, group) => sum + group.rows.filter((row) => !differs(row)).length, 0) : 0);
  /** With two or more products the differences come first; identical rows are one click away. */
  const visibleGroups = $derived((products.length > 1 && !showAll ? filled.map((group) => ({ ...group, rows: group.rows.filter(differs) })) : filled).filter((group) => group.rows.length));
  async function copyLink() {
    const url = new URL('/compare', location.origin);
    url.searchParams.set('items', compareStore.items.join(','));
    try { await navigator.clipboard.writeText(url.href); message = 'Share link copied.'; }
    catch { message = `Copy this share link: ${url.href}`; }
  }
  onMount(() => {
    regionStore.init(); compareStore.init();
  });
</script>

{#if compareStore.fromLink}<div class="notice" role="status"><p>This comparison came from a link. Your own is still saved.</p><button type="button" onclick={() => compareStore.showOwn()}>Show mine</button><button type="button" onclick={() => compareStore.keepLinked()}>Replace mine with this</button></div>{/if}
<div class="toolbar">
  {#if selected.length < MAX_COMPARE_ITEMS}<div class="add"><ProductPicker exclude={compareStore.items} onpick={(id) => compareStore.addItem(id)} label={selected.length ? `Add a product (${selected.length} of ${MAX_COMPARE_ITEMS})` : 'Add the first product'} /></div>{/if}
  {#if products.length > 1 && sameCount}<button type="button" aria-pressed={showAll} onclick={() => showAll = !showAll}>{showAll ? 'Only show differences' : `Show ${sameCount} identical ${sameCount === 1 ? 'row' : 'rows'}`}</button>{/if}
  {#if selected.length}<button type="button" onclick={copyLink}>Copy link</button>{/if}
</div>
{#if message}<p class="message" role="status">{message}</p>{/if}
{#if !selected.length}<p class="empty">Search for a product above, or pick some in the <a href="/">catalog</a>.</p>{:else}
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="matrix" role="region" aria-label="Hardware comparison" tabindex="0">
  <table style={`--cols: ${selected.length}`}><caption class="sr-only">Hardware comparison with {regionStore.region} prices. A dash means the maker does not document it.</caption>
    <thead><tr><td class="corner"></td>
      {#each selected as { id, item, loading } (id)}<th scope="col"><div class="column-head"><span class="brand">{item?.brandName ?? (loading ? 'Loading…' : 'Unavailable')}</span><button type="button" class="remove" aria-label={`Remove ${item?.name ?? id} from comparison`} onclick={() => compareStore.removeItem(id)}>×</button></div>{#if item}{@const photo = thumbnailSrc(item.images[0]?.file, 160)}<span class="column-photo">{#if photo}<img src={photo} alt="" />{/if}</span><a class="product" href={detailHref(item)}>{item.name}</a><span class="badge">{itemCategoryLabel(item)}</span><strong class="amount">{item.resolvedPrice.price ? formatAmount(item) : `No ${regionStore.region} price`}</strong>{:else if !loading}<p class="unknown">No longer in the catalog: {id}</p>{:else}<span class="column-photo"></span>{/if}</th>{/each}
    </tr></thead>
    {#each visibleGroups as group (group.title)}<tbody><tr class="group"><th colspan={selected.length + 1} scope="colgroup">{group.title}</th></tr>{#each group.rows as row (row.label)}<tr><th scope="row"><span class="row-label">{row.label}</span></th>{#each selected as { id, item } (id)}{@const value = item ? row.value(item) : null}<td class:unknown={value === null}>{value ?? '—'}</td>{/each}</tr>{/each}</tbody>{/each}
  </table>
</div>
<p class="footnote">— means the maker does not document it. Fit runs from 1 (limited) to 5 (excellent).</p>
{/if}

<style>
  .toolbar, .notice { display: flex; flex-wrap: wrap; align-items: end; gap: .75rem; margin-bottom: 1rem; } .add { flex: 0 1 24rem; min-width: 0; }
  .notice { align-items: center; padding: .75rem 1rem; border-left: 3px solid var(--color-accent); background: var(--color-surface); } .notice p { flex: 1 1 16rem; margin: 0; }
  button { min-height: 44px; padding: .5rem 1rem; border: 1px solid var(--color-rule); border-radius: 2px; background: var(--color-surface); color: var(--color-ink); font: .875rem var(--font-sans); cursor: pointer; } button:hover { border-color: var(--color-accent); color: var(--color-accent); }
  .message { overflow-wrap: anywhere; color: var(--color-accent); font-size: .875rem; }
  .matrix { overflow: auto; max-height: calc(100dvh - 1rem); width: fit-content; max-width: 100%; min-height: 24rem; border: 1px solid var(--color-rule); background: var(--color-surface); }
  table { border-collapse: separate; border-spacing: 0; table-layout: fixed; width: calc(190px + var(--cols) * 262px); font-size: .875rem; line-height: 1.55; }
  th, td { padding: .7rem 1rem; text-align: left; vertical-align: top; border-bottom: 1px solid var(--color-rule); border-right: 1px solid var(--color-rule); overflow-wrap: anywhere; white-space: pre-line; } :is(th, td):last-child { border-right: 0; } tbody:last-child tr:last-child > * { border-bottom: 0; }
  td { font-variant-numeric: tabular-nums; } td.unknown { color: var(--color-muted); }
  thead > tr > * { position: sticky; top: 0; z-index: 2; background: var(--color-surface); box-shadow: 0 1px var(--color-rule); } .corner { left: 0; z-index: 3; width: 190px; }
  tbody th { position: sticky; left: 0; z-index: 1; background: var(--color-surface); color: var(--color-muted); font-weight: 500; } .group th { position: static; background: var(--color-paper); color: var(--color-ink); font: 600 1.3rem/1.2 var(--font-display); }
  .column-photo { display: block; height: 72px; margin-bottom: .35rem; background: #fff; } .column-photo img { width: 100%; height: 100%; object-fit: contain; }
  .column-head { display: flex; align-items: center; justify-content: space-between; gap: .5rem; } .brand { color: var(--color-accent); font-weight: 600; } .remove { min-width: 32px; min-height: 32px; padding: 0; border: 0; background: none; color: var(--color-muted); font-size: 1.25rem; }
  .product { display: block; color: var(--color-ink); font-weight: 600; line-height: 1.3; } .badge { color: var(--color-muted); font-weight: 400; font-size: .8125rem; } .amount { display: block; margin-top: .25rem; font-size: 1.1rem; font-variant-numeric: tabular-nums; }
  .empty, .footnote, .unknown { color: var(--color-muted); } .empty { padding: 1.5rem 0; } .empty a { color: var(--color-accent); } .footnote { font-size: .8125rem; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  :is(button, a, .matrix):focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
  /* Phones: the row label sits above its values, so two products fit side by side; three or four scroll. */
  @media (max-width: 640px) {
    .add { flex-basis: 100%; } .toolbar > button { flex: 1; } .matrix { width: 100%; } .column-photo { height: 56px; } .corner { display: none; }
    table, thead, tbody { display: block; } table { width: max-content; min-width: 100%; } thead { position: sticky; top: 0; z-index: 2; } thead > tr > * { position: static; box-shadow: none; }
    tr { display: grid; grid-template-columns: repeat(var(--cols), calc(50vw - 1.1rem)); } th, td { min-width: 0; padding-inline: .75rem; }
    tbody th { grid-column: 1 / -1; position: static; padding: .5rem .75rem 0; border: 0; } .group th { padding-block: .6rem; } .row-label { position: sticky; left: .75rem; } td { padding-block: .1rem .6rem; }
  }
</style>
