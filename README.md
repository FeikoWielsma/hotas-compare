# HOTAS Compare

Flight simulation hardware catalog, comparison tool and setup guide at
[hotas.razortek.nl](https://hotas.razortek.nl).

Built with Astro, Svelte, TypeScript, YAML collections, Keystatic and Pagefind.
See [the site status report](docs/site-status.md) for remaining work.

## Development

Use Node >=26.12.0 (`.node-version`) and pnpm 10.33.2.

```sh
pnpm install --frozen-lockfile
pnpm exec astro dev --background
```

The dev server also serves the CMS at `/keystatic`, which edits the YAML files on disk.

Manage the server with `pnpm exec astro dev status`, `pnpm exec astro dev logs`
and `pnpm exec astro dev stop`.

Product YAML is in `src/content/components/` and `src/content/bundles/`.
The validation schema is `src/lib/schema.ts`; the editor schema is
`keystatic.config.ts`. Preserve unknown values and cite exact manufacturer
sources. Research notes live in `docs/research/`.

## Release checks

Run sequentially:

```sh
pnpm check
pnpm test
pnpm build
```

The build writes a fully static site to `dist/client`: the pages, resized product
photos, the Pagefind search index, and these JSON files:

- `/api/search.json`: names, prices and photos, for search and the compare picker
- `/api/items/<id>.json`: one product in full, for the comparison table
- `/api/catalog.json`: the whole catalog, as a public export

Islands receive only the fields listed in `src/lib/client-items.ts`. Add a field
there before reading it in a component; `pnpm check` fails otherwise.

Product photos go in `public/images/` at their original size. Link to them with
`thumbnailSrc()`, which points at a copy resized by `integrations/thumbnails.ts`.

## Deployment

The existing **Cloudflare Pages GitHub integration** builds pushes to `main`
and publishes the public website. Push validated commits, inspect the commit's
**Cloudflare Pages** check on GitHub, and verify the custom domain's catalog
and assets after it succeeds.

```sh
git push origin main
```

`pnpm deploy` uploads the same static files to a Cloudflare **Worker**
(`wrangler.json`). It is an alternative to Pages, not the current release process.

The [original plan](docs/implementation_plan.md) and
[research handover](docs/handover-hillclimb.md) provide background. Their
historical counts and hosting assumptions may differ from the current report.
