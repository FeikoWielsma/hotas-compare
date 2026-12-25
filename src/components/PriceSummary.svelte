<script lang="ts">
  import { onMount } from 'svelte';
  import AddCompare from './AddCompare.svelte';
  import { resolvePrice } from '../lib/derive';
  import { regionStore } from '../lib/stores/region.svelte';
  import type { Price } from '../lib/schema';
  /** One-row price and Compare control for narrow screens, where the full panel falls below the specs. */
  let { id, prices, buyAs = false }: { id: string; prices: Price[]; buyAs?: boolean } = $props();
  const money = (amount: number, currency: string) => new Intl.NumberFormat('en', { style: 'currency', currency }).format(amount);
  const price = $derived(resolvePrice(prices, regionStore.region).price);
  onMount(() => regionStore.init());
</script>

<div class="summary">
  {#if price}<p class="amount">{money(price.amount, price.currency)}{#if price.list_amount}<s>{money(price.list_amount, price.currency)}</s>{/if}</p>
    <a class="store" href={price.url} rel={buyAs ? undefined : 'external noopener'}>{buyAs ? 'See the parts' : `View at ${price.store}`}</a>
  {:else}<p class="none">No {regionStore.region} price found</p>{/if}
  <AddCompare {id} />
</div>

<style>
  .summary { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem; }
  p { margin: 0; } .amount { flex-basis: 100%; font: 700 2rem/1 var(--font-display); font-variant-numeric: tabular-nums; } s { margin-left: .5rem; color: var(--color-muted); font: 400 1rem var(--font-sans); } .none { color: var(--color-muted); }
  .store { flex: 1 1 12rem; display: grid; place-items: center; min-height: 48px; padding: .5rem 1rem; border-radius: 2px; background: var(--color-accent); color: var(--color-surface); font-weight: 700; font-size: .9rem; text-align: center; text-decoration: none; overflow-wrap: anywhere; }
  .store:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
</style>
