/**
 * Check stored prices against store feeds (VKB US, flightsimcontrols, WINCTRL, VIRPIL).
 *
 *   pnpm prices:refresh                   report only
 *   pnpm prices:refresh --write           apply changed amounts and retain previous observations (last 10, newest last)
 *   pnpm prices:refresh --write --touch   also bump `verified` on prices that are unchanged
 *   --store=<host>  --brand=<id>  --report=<file.md>
 *   --force         also write big moves (> 25%) and announced products, normally held for review
 *
 * One request at a time per store, with a pause between requests.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import type { Region } from '../src/lib/schema.ts';
import { products } from './content.ts';
import { feedRequest, parseFeed, priceMove, updatePriceText, type FeedRequest, type FeedResult } from '../src/lib/price-feeds.ts';

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const option = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const write = flag('write'), touch = flag('touch'), force = flag('force');
const today = new Date().toISOString().slice(0, 10);
const USER_AGENT = 'hotas-compare price check (+https://hotas.razortek.nl; contact via GitHub FeikoWielsma/hotas-compare)';
const PAUSE_MS = 900, TIMEOUT_MS = 20000, CATALOGUE_PAUSE_MS = 20000, RETRY_MS = [5000, 20000, 60000], MAX_WAIT_MS = 120000;
const BLOCKED = 'blocked by store bot protection';

interface Entry { file: string; id: string; region: Region; currency: string; stored: number; inclVat: boolean; url: string; announced: boolean; request: FeedRequest }
interface Checked extends Entry { result: FeedResult }

const entries: Entry[] = products()
  .filter(({ data }) => !option('brand') || data.brand === option('brand'))
  .flatMap(({ file, id, data }) => data.prices.flatMap((price) => {
    if (!price.url || price.kind === 'street') return [];
    const request = feedRequest(price.url);
    if (!request || (option('store') && new URL(price.url).hostname !== option('store'))) return [];
    return [{ file, id, region: price.region, currency: price.currency, stored: price.amount, inclVat: price.incl_vat, url: price.url, announced: data.status === 'announced', request }];
  }));

const amountOf = (c: { result: FeedResult }) => (c.result as { amount: number }).amount;
const reasonOf = (c: { result: FeedResult }) => (c.result as { reason: string }).reason;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
type StoreResponse = { body: unknown } | { reason: string; retryAfter?: number };
/** Retry temporary server trouble (5xx, 429, timeouts) with back-off, or after the pause the store asks for; anything else is final. */
async function fetchFeed(request: FeedRequest): Promise<StoreResponse> {
  for (const wait of RETRY_MS) {
    const response = await fetchOnce(request);
    if ('body' in response || !/^HTTP (5\d\d|429)$|timed out/.test(response.reason)) return response;
    await sleep(Math.min(Math.max(wait, response.retryAfter ?? 0), MAX_WAIT_MS));
  }
  return fetchOnce(request);
}
async function fetchOnce(request: FeedRequest): Promise<StoreResponse> {
  try {
    const response = await fetch(request.url, {
      method: request.method, body: request.body, signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...request.headers },
    });
    if (response.ok) return { body: await response.json() };
    // Respect bot challenges (e.g. Cloudflare "Just a moment"); never try to get around them.
    if (response.status === 403 && /just a moment|cf-chl|challenge/i.test(await response.text())) return { reason: BLOCKED };
    const seconds = Number(response.headers.get('retry-after'));
    return { reason: `HTTP ${response.status}`, ...(seconds > 0 ? { retryAfter: seconds * 1000 } : {}) };
  } catch (error) {
    return { reason: (error as Error).name === 'TimeoutError' ? 'timed out' : (error as Error).message };
  }
}

// The same address (a listing shared by left and right variants, or a whole store catalogue) is fetched once; each entry reads its own price from it.
const cache = new Map<string, Promise<StoreResponse>>();
// VIRPIL's regional stores share one strict rate limit, so they queue as one store with longer pauses.
const storeOf = (entry: Entry) => new URL(entry.request.url).hostname.replace(/^\w+\.(?=virpil-controls\.com$)/, '');
const checked: Checked[] = (await Promise.all([...Map.groupBy(entries, storeOf)].map(async ([store, group]) => {
  const out: Checked[] = [];
  let hostBlocked = false;
  for (const entry of group) {
    // Once a store challenges us, stop asking it for anything else this run.
    if (hostBlocked) { out.push({ ...entry, result: { ok: false, reason: BLOCKED } }); continue; }
    const key = `${entry.request.method} ${entry.request.url} ${entry.request.body ?? ''}`;
    if (!cache.has(key)) {
      if (store === 'virpil-controls.com' && out.length) await sleep(CATALOGUE_PAUSE_MS);
      cache.set(key, fetchFeed(entry.request));
      await sleep(PAUSE_MS);
    }
    const response = await cache.get(key)!;
    if ('reason' in response && response.reason === BLOCKED) hostBlocked = true;
    const result: FeedResult = 'body' in response ? parseFeed(entry.request, response.body) : { ok: false, reason: response.reason };
    out.push({ ...entry, result: result.ok && result.currency && result.currency !== entry.currency ? { ok: false, reason: `store returned ${result.currency}, entry is ${entry.currency}` } : result });
  }
  return out;
}))).flat();

const moveOf = (c: Checked) => priceMove({ amount: c.stored, incl_vat: c.inclVat, region: c.region }, c.result as { amount: number; inclVat?: boolean });
const moved = checked.filter((c) => c.result.ok && (c.result.amount !== c.stored || moveOf(c).basisChanged));
// Large moves usually mean a wrong product link or a pre-order deposit, not a price change.
const review = force ? [] : moved.filter((c) => c.announced || moveOf(c).suspicious);
const changed = moved.filter((c) => !review.includes(c));
const same = checked.filter((c) => c.result.ok && !moved.includes(c));
const ambiguous = checked.filter((c) => !c.result.ok && c.result.ambiguous);
const blocked = checked.filter((c) => !c.result.ok && c.result.reason === BLOCKED);
const failed = checked.filter((c) => !c.result.ok && !c.result.ambiguous && c.result.reason !== BLOCKED);

if (write) {
  const updates = Map.groupBy([...changed, ...(touch ? same : [])], (c) => c.file);
  for (const [file, list] of updates) {
    let text = readFileSync(file, 'utf8');
    for (const c of list) {
      const next = updatePriceText(text, c.region, c.url, amountOf(c), today, c.result as { url?: string; inclVat?: boolean });
      if (next == null) console.warn(`! could not locate ${c.region} price for ${c.url} in ${file}`);
      else text = next;
    }
    writeFileSync(file, text);
  }
}

/** Compared on the same tax basis, so a store that starts quoting VAT does not read as a price rise. */
const pct = (c: Checked) => { const { change, basisChanged } = moveOf(c); return `${change > 0 ? '+' : ''}${(change * 100).toFixed(1)}%${basisChanged ? ' (now incl. VAT)' : ''}`; };
const lines = [
  `# Price refresh ${today}`,
  '',
  `Checked ${checked.length} prices (${cache.size} store requests): ${changed.length} changed, ${review.length} held for review, ${same.length} unchanged, ${ambiguous.length} ambiguous, ${failed.length} failed, ${blocked.length} blocked.${write ? ' Changes written.' : ''}`,
  '',
  ...(changed.length ? ['## Changed', '', '| Item | Region | Was | Now | Δ |', '|---|---|---:|---:|---:|',
    ...changed.sort((a, b) => Math.abs(moveOf(b).change) - Math.abs(moveOf(a).change))
      .map((c) => `| [${c.id}](${c.url}) | ${c.region} | ${c.stored} | ${amountOf(c)} | ${pct(c)} |`), ''] : []),
  ...(review.length ? ['## Held for review (not written)', '', 'Moves over 25% (12% when the tax basis changed) or announced products: check the link, or rerun with `--force`.', '', '| Item | Region | Was | Store | Δ |', '|---|---|---:|---:|---:|',
    ...review.map((c) => `| [${c.id}](${c.url}) | ${c.region} | ${c.stored} | ${amountOf(c)} | ${pct(c)}${c.announced ? ' (announced)' : ''} |`), ''] : []),
  ...(ambiguous.length ? ['## Ambiguous (not written)', '', ...ambiguous.map((c) => `- ${c.id} ${c.region}: ${reasonOf(c)} — ${c.url}`), ''] : []),
  ...(blocked.length ? ['## Blocked by store bot protection (not checked)', '', ...Object.entries(Object.groupBy(blocked, (c) => new URL(c.url).hostname)).map(([host, list]) => `- ${host}: ${list!.length} prices`), ''] : []),
  ...(failed.length ? ['## Failed', '', ...failed.map((c) => `- ${c.id} ${c.region}: ${reasonOf(c)} — ${c.url}`), ''] : []),
];
const report = lines.join('\n');
if (option('report')) writeFileSync(option('report')!, report);
console.log(report);
