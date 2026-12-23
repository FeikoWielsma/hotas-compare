# HOTAS Compare

Flight simulation hardware catalog, comparison tool and setup guide at
[hotas.razortek.nl](https://hotas.razortek.nl).

Built with Astro, Svelte, TypeScript, YAML collections and Keystatic.
See [the site status report](docs/site-status.md) for remaining work.

## Development

Use the Node version in `.nvmrc` and pnpm 10.33.2.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

The dev server also serves the CMS at `/keystatic`, which edits the YAML files on disk.

Product YAML is in `src/content/components/` and `src/content/bundles/`.
The validation schema is `src/lib/schema.ts`; the editor schema is
`keystatic.config.ts`. Preserve unknown values and cite exact manufacturer
sources. Research notes live in `docs/research/`.

## Release checks

```sh
pnpm check
pnpm test
pnpm build
pnpm test:browser   # needs the build and an installed Chrome
```

The build writes a fully static site to `dist/client`: the pages, resized product
photos, and these JSON files:

- `/api/cards.json`: what the homepage cards show, loaded after the first ones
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

`wrangler.json` describes the same files as a Cloudflare **Worker**. It is an
alternative to Pages, not the current release process.

The [original plan](docs/implementation_plan.md) and
[research handover](docs/handover-hillclimb.md) provide background. Their
historical counts and hosting assumptions may differ from the current report.
