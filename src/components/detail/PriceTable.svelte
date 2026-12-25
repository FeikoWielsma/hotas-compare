<script lang="ts">
  import { regionalPrices, type PriceLike } from '../../lib/derive';
  import { availabilityLabels, formatDate } from '../../lib/labels';
  /** Worked out again in the browser, so a sale that ended after the last build is not shown as running. */
  let { prices, notes = {} }: { prices: PriceLike[]; notes?: Record<string, string> } = $props();
  const money = (amount: number, currency: string) => new Intl.NumberFormat('en', { style: 'currency', currency }).format(amount);
  const rows = $derived((['EU', 'UK', 'US'] as const).map((region) => ({ region, offers: regionalPrices(prices, region) })));
</script>

<section id="pricing" class="pricing" aria-labelledby="pricing-title">
  <h2 id="pricing-title">Prices by region</h2>
  <div class="regions">
    {#each rows as { region, offers } (region)}
      <article class:empty={!offers.length}>
        <h3>{region}</h3>
        {#each offers as offer (offer.url)}
          <div class="offer">
            <p class="amount">{money(offer.amount, offer.currency)}{#if offer.list_amount}<s>{money(offer.list_amount, offer.currency)}</s>{/if}</p>
            <a href={offer.url} rel={offer.url?.startsWith('#') ? undefined : 'external noopener'}>{offer.store}{offer.url?.startsWith('#') ? '' : ' ↗'}</a>
            <p>{offer.vatEstimated ? `Includes VAT, estimated (store lists ${money(offer.listedAmount, offer.currency)} without)` : offer.incl_vat ? 'Includes VAT' : 'Excludes sales tax'}{offer.kind === 'street' ? ' · shop price, not the maker’s own' : ''}</p>
            <p>{offer.availability && offer.availability !== 'in_stock' ? `${availabilityLabels[offer.availability]} · ` : ''}Checked {formatDate(offer.verified)}{offer.sale_ends ? ` · sale ends ${formatDate(offer.sale_ends)}` : ''}</p>
          </div>
        {:else}<p>No price found.</p>{/each}
        {#if offers.length && notes[region]}<p class="note">{notes[region]}</p>{/if}
      </article>
    {/each}
  </div>
  <p class="foot">Shipping and import charges come on top unless noted.</p>
</section>

<style>
  .pricing { padding-top: 1.5rem; border-top: 1px solid var(--color-rule); scroll-margin-top: 4rem; }
  h2 { margin: .25rem 0 1.25rem; font-size: clamp(1.9rem, 3vw, 2.5rem); text-transform: uppercase; }
  .regions { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1rem; }
  article { display: grid; gap: .25rem; align-content: start; padding: 1.25rem; border: 1px solid var(--color-rule); background: var(--color-surface); min-width: 0; } article.empty { background: transparent; border-style: dashed; }
  h3 { margin: 0; font-size: .875rem; } .offer { display: grid; gap: .25rem; }
  p { margin: 0; color: var(--color-muted); font-size: .8125rem; } s { margin-left: .5rem; color: var(--color-muted); font: 400 1rem var(--font-sans); } .amount { color: var(--color-ink); font: 700 2rem/1.1 var(--font-display); font-variant-numeric: tabular-nums; }
  a { margin-top: .35rem; font-size: .875rem; font-weight: 600; color: var(--color-accent); overflow-wrap: anywhere; }
  .note { margin-top: .75rem; padding-top: .75rem; border-top: 1px solid var(--color-rule); font-size: .8rem; line-height: 1.6; color: var(--color-muted); }
  .foot { margin-top: .85rem; font-size: .8rem; color: var(--color-muted); }
  @media (max-width: 800px) { .regions { grid-template-columns: 1fr; } }
</style>
