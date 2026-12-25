/**
 * Drives the built site in a real Chrome: the journeys and states unit tests cannot see.
 *
 *   pnpm build && pnpm test:browser            uses the installed Chrome
 *
 * Every check is something a visitor would notice. Add one when a bug only shows up in a browser.
 */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { chromium, type BrowserContextOptions, type Page } from 'playwright-core';

const root = 'dist/client';
if (!existsSync(join(root, 'index.html'))) throw new Error('Run `pnpm build` first.');
const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const server = createServer((request, response) => {
  let file = join(root, normalize(decodeURIComponent(new URL(request.url!, 'http://x').pathname)));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  const found = existsSync(file);
  response.writeHead(found ? 200 : 404, { 'Content-Type': types[extname(found ? file : '.html')] ?? 'application/octet-stream' });
  createReadStream(found ? file : join(root, '404.html')).pipe(response);
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
const browser = await chromium.launch({ channel: 'chrome' });
const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const problems: string[] = [];
let checks = 0;

const desktop: BrowserContextOptions = { viewport: { width: 1366, height: 900 }, timezoneId: 'Europe/Amsterdam' };
const phone: BrowserContextOptions = { viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Amsterdam', hasTouch: true, isMobile: true };
type Expect = (what: string, ok: boolean, detail?: unknown) => void;
async function journey(name: string, options: BrowserContextOptions, run: (page: Page, expect: Expect) => Promise<void>) {
  const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'], ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const expect: Expect = (what, ok, detail) => { checks++; if (!ok) problems.push(`${name}: ${what}${detail === undefined ? '' : ` (${JSON.stringify(detail)})`}`); };
  page.on('pageerror', (error) => problems.push(`${name}: script error: ${error.message}`));
  try { await run(page, expect); } catch (error) { problems.push(`${name}: ${(error as Error).message.split('\n')[0]}`); }
  await context.close();
}
const settled = (page: Page) => page.waitForLoadState('networkidle');
const cards = (page: Page) => page.locator('.grid article').count();
const A = 'thrustmaster/t16000m-fcs-hotas', B = 'winctrl/ursa-minor-combat-hotas', C = 'vkb/gladiator-nxt-evo-sce-r';

const journeys = [
  () => journey('catalog', desktop, async (page, expect) => {
    await page.goto(base); await settled(page);
    expect('shows cards', await cards(page) >= 20);
    expect('no stray code in the text', !/=>|\{[a-z]+\}|undefined|NaN|\[object/.test(await page.locator('main').innerText()));
    await page.getByRole('link', { name: 'Pedals', exact: true }).click();
    expect('category in address', page.url().includes('category=pedals'), page.url());
    await page.locator('.search input').fill('x-56'); await page.getByRole('link', { name: 'All', exact: true }).click(); await page.waitForTimeout(200);
    expect('finds x-56', /X56/.test(await page.locator('.grid h3').first().innerText()));
    await page.reload(); await settled(page);
    expect('reload keeps the search', await page.locator('.search input').inputValue() === 'x-56');
    await page.locator('.search input').fill('qwertyuiop'); await page.waitForTimeout(200);
    expect('says when nothing matches', await page.locator('.empty').isVisible());
  }),
  () => journey('typing before the page is ready', desktop, async (page, expect) => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/*.js', async (route) => { await gate; await route.continue(); });
    await page.goto(base, { waitUntil: 'commit' });
    await page.locator('.search input').fill('warthog');
    release(); await settled(page); await page.waitForTimeout(300);
    expect('keeps the typed text', await page.locator('.search input').inputValue() === 'warthog');
    expect('and searches for it', /warthog/i.test(await page.locator('.grid h3').first().innerText()));
  }),
  () => journey('phone filters', phone, async (page, expect) => {
    await page.goto(base); await settled(page);
    expect('filters start folded', !await page.locator('#catalog-filters').isVisible());
    await page.getByRole('button', { name: 'Filters' }).tap();
    await page.locator('summary', { hasText: 'Platform' }).tap(); await page.getByLabel('Xbox').tap(); await page.waitForTimeout(200);
    expect('counts the filter', /Filters \(1\)/.test(await page.locator('.filters-button').innerText()));
    expect('filters the list', Number((await page.locator('.counter strong').innerText())) < 60);
  }),
  () => journey('compare link', desktop, async (page, expect) => {
    const saved = () => page.evaluate(() => localStorage.getItem('hotas_compare'));
    await page.goto(`${base}/components/${C.replace('vkb/gladiator-nxt-evo-sce-r', 'vkb/t-rudder-mk5')}/`); await page.locator('.side').getByRole('button', { name: '+ Compare' }).click();
    const own = await saved();
    await page.goto(`${base}/compare/?items=${A},${B}`); await settled(page);
    expect('shows the linked products', await page.locator('thead th').count() === 2);
    expect('leaves the saved comparison alone', await saved() === own, await saved());
    expect('says so', await page.locator('.notice').isVisible());
    await page.getByRole('combobox').fill('gladiator nxt evo space combat right'); await page.getByRole('option').first().click(); await settled(page);
    expect('adds by search', await page.locator('thead th').count() === 3);
    await page.getByRole('button', { name: 'Show mine' }).click(); await settled(page);
    expect('returns to the saved one', await page.locator('thead th').count() === 1);
  }),
  () => journey('setup guide', desktop, async (page, expect) => {
    await page.addInitScript(() => { if (!localStorage.getItem('hotas_region')) localStorage.setItem('hotas_region', 'UK'); });
    await page.goto(`${base}/wizard/?useCase=modern_jet&budgetMax=200&platform=xbox&region=EU`); await settled(page); await page.waitForTimeout(400);
    expect('keeps the platform', await page.getByRole('button', { name: 'Xbox' }).getAttribute('aria-pressed') === 'true');
    expect('has something for Xbox at 200', await page.locator('#panel-match .pick').count() > 0);
    expect('and says it is basic', /Basic, but it works/.test(await page.locator('#panel-match').innerText()));
    expect('does not move the visitor to the sender’s region', await page.evaluate(() => localStorage.getItem('hotas_region')) === 'UK');
    await page.getByRole('button', { name: 'PC', exact: true }).click(); await page.waitForTimeout(500);
    expect('builds a setup on PC', await page.locator('#panel-match .pick').count() > 0);
  }),
  () => journey('tier list', desktop, async (page, expect) => {
    await page.goto(`${base}/tiers/`); await settled(page);
    const ranked = () => page.locator('.count').first().innerText();
    const start = await ranked();
    await page.getByRole('button', { name: 'Start blank' }).click();
    expect('starts blank', /^0 of/.test(await ranked()), await ranked());
    await page.getByRole('button', { name: 'Undo' }).click();
    expect('undo brings it back', await ranked() === start);
    await page.getByRole('button', { name: 'Start blank' }).click(); await page.reload(); await settled(page);
    expect('a blank list survives a reload', /^0 of/.test(await ranked()), await ranked());
    expect('your own list is not called someone else’s', !await page.locator('.banner').isVisible());
  }),
  () => journey('someone else’s tier list', desktop, async (page, expect) => {
    const lists = () => page.evaluate(() => localStorage.getItem('hotas-tier-lists'));
    await page.goto(`${base}/tiers/`); await settled(page);
    await page.getByRole('button', { name: 'Start blank' }).click();
    const own = await lists();
    await page.goto(`${base}/tiers/?uc=airliner&g=sticks&r=${await page.evaluate(() => '')}`); await settled(page);
    if (await page.locator('.banner').isVisible()) {
      await page.getByRole('button', { name: 'Reset to site scores' }).click();
      await page.getByRole('button', { name: 'Undo' }).click();
      expect('undo gives your own list back', await lists() === own, await lists());
      expect('and returns to theirs', await page.locator('.banner').isVisible());
    } else problems.push('someone else’s tier list: link not recognised');
  }),
  () => journey('first comparison from a link', desktop, async (page, expect) => {
    await page.goto(`${base}/compare/?items=${A},${B}`); await settled(page);
    await page.goto(base); await settled(page);
    expect('is kept', /2 of 4/.test(await page.locator('.compare-tray').innerText()));
  }),
  () => journey('catalog data unavailable', desktop, async (page, expect) => {
    await page.route('**/api/cards.json', (route) => route.abort());
    await page.goto(base); await settled(page);
    expect('says so and offers a retry', await page.getByRole('button', { name: 'Try again' }).isVisible());
    await page.unroute('**/api/cards.json'); await page.getByRole('button', { name: 'Try again' }).click(); await settled(page); await page.waitForTimeout(200);
    expect('retry works', !await page.locator('.failed').isVisible());
  }),
  () => journey('header search', desktop, async (page, expect) => {
    await page.goto(`${base}/brands/`); await settled(page); await page.keyboard.press('Control+K');
    for (const [query, wanted] of [['t16000', /T\.?16000M/i], ['cessna yoke', /yoke|alpha/i], ['winwing', /./]] as const) {
      await page.locator('#search-query').fill(query); await page.waitForTimeout(150);
      expect(`finds ${query}`, wanted.test(await page.locator('#search-results strong').first().innerText()));
    }
  }),
  () => journey('visitor in the US', { ...desktop, timezoneId: 'America/New_York' }, async (page, expect) => {
    await page.goto(`${base}/components/vkb/t-rudder-mk5/`); await settled(page);
    expect('sees dollars', (await page.locator('.side .amount').innerText()).startsWith('$'));
    expect('prices are shown', await page.locator('.side .amount').isVisible());
  }),
];

const pages = ['/', '/wizard/', `/compare/?items=${A},${B}`, '/tiers/', '/brands/', '/components/virpil/constellation-alpha-prime-r/', '/bundles/vkb/stecs-standard-gladiator-hotas/', '/bundles/thrustmaster/hotas-warthog-bundle/'];
/** Accessibility rules in both themes, and nothing wider than the screen. */
for (const path of pages) for (const theme of ['light', 'dark'] as const) journeys.push(() => journey(`${path} ${theme}`, { ...(theme === 'dark' ? phone : desktop) }, async (page, expect) => {
  await page.addInitScript((value) => localStorage.setItem('hotas_theme', value), theme);
  await page.goto(base + path); await settled(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect('fits the screen', overflow <= 0, overflow);
  // Cards below the fold are not laid out until scrolled to; axe would measure placeholders.
  await page.addStyleTag({ content: '* { content-visibility: visible !important; }' });
  await page.evaluate(axe);
  const violations = await page.evaluate(async () => (await (window as any).axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations.map((v: any) => `${v.id} ×${v.nodes.length}: ${v.nodes[0].target} ${(v.nodes[0].any[0]?.message ?? '').slice(0, 130)}`));
  expect('meets WCAG AA', violations.length === 0, violations);
}));

await Promise.all([0, 1, 2, 3].map(async () => { for (let next = journeys.shift(); next; next = journeys.shift()) await next(); }));
await browser.close();
server.close();
console.log(problems.length ? `${problems.length} problems in ${checks} checks:\n- ${problems.join('\n- ')}` : `${checks} browser checks passed.`);
process.exitCode = problems.length ? 1 : 0;
