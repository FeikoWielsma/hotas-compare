<script lang="ts">
  import { onMount } from 'svelte';
  import { itemCategoryLabel, thumbnailSrc } from '../lib/catalog-ui';
  import { loadSearchIndex } from '../lib/client-data';
  import type { SearchItem } from '../lib/client-items';
  import { searchItems } from '../lib/search';
  /** Type-to-find product box; `onpick` receives the chosen product id. */
  let { exclude = [], onpick, label = 'Add a product' }: { exclude?: readonly string[]; onpick: (id: string) => void; label?: string } = $props();
  const id = $props.id();
  let index = $state.raw<SearchItem[]>();
  let failed = $state(false);
  let query = $state('');
  let active = $state(0);
  let focused = $state(false);
  const matches = $derived(query.trim() ? searchItems((index ?? []).filter((item) => !exclude.includes(item.id)), query).slice(0, 8) : []);
  const open = $derived(focused && query.trim().length > 0);
  function choose(item: SearchItem | undefined) {
    if (!item) return;
    onpick(item.id); query = ''; active = 0;
  }
  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); active = matches.length ? (active + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length : 0; }
    else if (event.key === 'Enter') { event.preventDefault(); choose(matches[active]); }
    else if (event.key === 'Escape') query = '';
  }
  onMount(() => { loadSearchIndex().then((items) => { index = items; }, () => { failed = true; }); });
</script>

<div class="picker" onfocusin={() => focused = true} onfocusout={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) focused = false; }}>
  <label for={id}>{label}</label>
  <input {id} type="search" role="combobox" autocomplete="off" placeholder="Search by name or brand" aria-expanded={open} aria-controls={`${id}-list`} aria-activedescendant={open && matches[active] ? `${id}-${active}` : undefined} bind:value={query} oninput={() => active = 0} {onkeydown} />
  {#if open}
    <ul id={`${id}-list`} role="listbox" aria-label="Matching products">
      {#each matches as item, i (item.id)}
        {@const photo = thumbnailSrc(item.images[0]?.file, 160)}
        <li id={`${id}-${i}`} role="option" aria-selected={i === active}><button type="button" tabindex="-1" class:active={i === active} onclick={() => choose(item)}>{#if photo}<img src={photo} alt="" />{/if}<span>{item.name}<small>{item.brandName} · {itemCategoryLabel(item)}</small></span></button></li>
      {:else}<li class="none">{failed ? 'The product list could not be loaded.' : index ? 'No match. Try a brand or product name.' : 'Loading…'}</li>{/each}
    </ul>
  {/if}
</div>

<style>
  .picker { position: relative; display: grid; gap: .35rem; font: 500 .875rem var(--font-sans); }
  input { width: 100%; min-height: 44px; padding: .5rem .75rem; border: 1px solid var(--color-rule); border-radius: 2px; background: var(--color-surface); color: var(--color-ink); font: .9rem var(--font-sans); }
  ul { position: absolute; z-index: 30; top: calc(100% + .25rem); left: 0; width: max(100%, 18rem); max-width: calc(100vw - 2.5rem); max-height: 22rem; overflow: auto; margin: 0; padding: .25rem; list-style: none; border: 1px solid var(--color-rule); background: var(--color-surface); box-shadow: 0 10px 30px #172e4230; }
  button { display: flex; align-items: center; gap: .6rem; width: 100%; padding: .4rem; border: 0; background: none; color: var(--color-ink); font: 600 .875rem/1.3 var(--font-sans); text-align: left; cursor: pointer; } button:hover, button.active { background: var(--color-accent-soft); }
  img { width: 40px; height: 40px; flex: none; object-fit: contain; background: #fff; } small { display: block; color: var(--color-muted); font-weight: 400; } .none { padding: .6rem; color: var(--color-muted); font-weight: 400; }
  input:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
</style>
