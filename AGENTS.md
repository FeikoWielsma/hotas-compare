## Working agreement

For implementation, fixes, verification, or PR work, read [the delivery workflow](docs/agents/delivery.md) before changing files. It defines task boundaries, proportionate checks, browser evidence, and the solo-maintainer PR workflow.

For catalog additions, specification research, price refreshes, or audit work, also read [the catalog research workflow](docs/agents/catalog-research.md).

When a user correction reveals a recurring failure, prefer a schema constraint, regression test, or focused workflow update that prevents the next occurrence. Keep this entry point short; put task-specific procedures in the linked documents.

## Development

Run the dev server with `pnpm dev` in the foreground, using your own tool's background mode. Avoid `astro dev --background`: it gives up after a fixed 30 seconds, which a busy machine or a cold start exceeds.

Change YAML from scripts with `setYaml` (`src/lib/yaml-edit.ts`), never with regular expressions or by re-serialising a file.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)

## Agent skills

### Issue tracker

GitHub Issues on `FeikoWielsma/hotas-compare`, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
