<script lang="ts">
  import { onMount } from 'svelte';
  import AddCompare from './AddCompare.svelte';
  import { resolvePrice } from '../lib/derive';
  import { availabilityLabels, formatDate } from '../lib/labels';
  import type { CatalogItem } from '../lib/catalog';
  import { regionStore } from '../lib/stores/region.svelte';
  import type { Price, Region } from '../lib/schema';
  let { id, prices, notes = {}, buyAs }: { id: string; prices: Price[]; notes?: Record<string, string>; buyAs?: CatalogItem['buyAs'] } = $props();
  const regions: Region[] = ['EU', 'UK', 'US'];
  const money = (amount: number, currency: string) => new Intl.NumberFormat('en', { style: 'currency', currency }).format(amount);
  const active = $derived(resolvePrice(prices, regionStore.region));
  const others = $derived(regions.filter((r) => r !== regionStore.region).map((region) => ({ region, price: resolvePrice(prices, region).price })));
  onMount(() => regionStore.init());
</script>

<aside class="buy" aria-label="Price and store">
  <p class="label">{buyAs ? 'Parts together' : 'Price'} in {regionStore.region}</p>
  {#if active.price}
    <p class="amount">{money(active.price.amount, active.price.currency)}{#if active.price.list_amount}<s>{money(active.price.list_amount, active.price.currency)}</s>{/if}</p>
    {#if active.price.sale_ends}<p class="meta sale">On sale until {formatDate(active.price.sale_ends)}</p>{/if}
    {#if active.price.availability}<p class={`meta stock ${active.price.availability}`}>{availabilityLabels[active.price.availability]}</p>{/if}
    <a class="store" href={active.price.url} rel={buyAs ? undefined : 'external noopener'}>{buyAs ? 'See the parts' : `View at ${active.price.store}`}</a>
    <p class="meta">{active.price.vatEstimated ? `VAT added by us; the store lists ${money(active.price.listedAmount, active.price.currency)}` : active.price.incl_vat ? 'Includes VAT' : 'Excludes sales tax'}. Checked {formatDate(active.price.verified)}{#if active.isStale}<span class="stale">, over 90 days ago</span>{/if}.</p>
  {:else}
    <p class="amount none">No {regionStore.region} price found</p>
    <p class="meta">{others.some(({ price }) => price) ? 'It is sold in another region, see below.' : 'We could not find it in the maker’s store.'}</p>
  {/if}
  <div class="compare"><AddCompare {id} /></div>
  {#if others.some(({ price }) => price)}<dl class="others">{#each others as { region, price }}{#if price}<div><dt>{region}</dt><dd><a href={price.url}>{money(price.amount, price.currency)}</a></dd></div>{/if}{/each}</dl>{/if}
  {#if active.price && notes[regionStore.region]}<p class="note">{notes[regionStore.region]}</p>{/if}
</aside>

<style>
  .buy { display: grid; gap: .35rem; padding: 1.25rem; border: 1px solid var(--color-rule); border-top: 3px solid var(--color-accent); background: var(--color-surface); color: var(--color-ink); font-family: var(--font-sans); }
  p { margin: 0; }
  .label { font-size: .75rem; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--color-muted); }
  .amount { font: 700 2.4rem/1.05 var(--font-display); font-variant-numeric: tabular-nums; } .amount.none { font-size: 1.5rem; color: var(--color-muted); }
  .meta { font-size: .8125rem; color: var(--color-muted); } .stale { color: var(--color-danger); }
  .store { display: grid; place-items: center; min-height: 48px; margin-block: .6rem .25rem; padding: .5rem 1rem; border-radius: 2px; background: var(--color-accent); color: var(--color-surface); font-weight: 700; font-size: .95rem; text-align: center; text-decoration: none; overflow-wrap: anywhere; } .store:hover { filter: brightness(.95); }
  s { margin-left: .5rem; color: var(--color-muted); font: 400 1.05rem var(--font-sans); } .sale, .in_stock { color: var(--color-success); } .preorder, .out_of_stock, .end_of_life { color: var(--color-warn); }
  .compare { margin-top: .75rem; } .compare :global(button) { width: 100%; }
  .others { display: grid; grid-template-columns: 1fr 1fr; gap: .5rem; margin: .75rem 0 0; padding-top: .75rem; border-top: 1px solid var(--color-rule); }
  .others div { display: flex; justify-content: space-between; gap: .5rem; font-size: .8125rem; } .others dt { color: var(--color-muted); } .others dd { margin: 0; font-variant-numeric: tabular-nums; } .others a { color: inherit; }
  .note { margin-top: .5rem; font-size: .75rem; line-height: 1.6; color: var(--color-muted); }
</style>
