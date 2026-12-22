# Site status — 2026-12-22

The public catalog, product and brand pages, comparison, regional pricing,
search, setup guide and tier lists are live. The site is static and hosted on
Cloudflare Pages. Current YAML overrides any count in this file.

## Editorial model

The site publishes no verdicts of its own. The maintainer does not own enough
of the hardware for them to be credible, so all 66 verdicts were removed from
the content, schema and UI on 2026-10-31. Git history has the text.

- Fit scores come from shared tier lists. They rank the catalog and drive the
  wizard.
- External reviews from trusted reviewers such as Mysh appear on cards and
  product pages, and the wizard names them as a reason for a pick. A review tag
  breaks ties in the catalog rank; it does not change wizard scores.

## Scope

Complete products and bundles people actually buy come first. Modules, panels
and passive accessories (extensions, mounts, cams) wait until that is done.

## Next priorities

1. **Sign off specifications.** 310 products are still draft, and 18 verified.
2. **Finish the remaining complete-product inventories.** The T.Flight HOTAS 4
   and One family, MOZA MTP and MTQ, and Honeycomb Echo stay partial because
   exact sources do not settle them. Keep those facts unknown until they do.
3. **Decide on production editing.** The CMS runs on the dev server only.
   Editing on the live site needs a server (Cloudflare Workers), a GitHub app
   and its secrets, all outside the repository.
4. **Fill fit gaps.** The 46 modules have no fit scores, which is acceptable
   until panels are in scope.
5. **Review the 8 products with no price** (6 are still sold). Do not fill
   prices with currency conversions or related-product prices.

## Automation

- `.github/workflows/ci.yml` runs `pnpm check`, `pnpm test` and `pnpm build` on
  pushes to `main` and on pull requests. Pages deploys independently of it, so
  a failed run warns but does not block a release.
- `.github/workflows/price-refresh.yml` checks store prices weekly and opens a
  pull request. It delivered nothing before 2026-12-22: the repository setting
  that lets Actions open pull requests was off, and tests tied to live prices
  failed whenever a store changed one. Wizard tests now use the price snapshot
  in `src/lib/fixtures/wizard-prices.json`; do not refresh it with new prices
  unless the expected picks are re-checked too.
- Thrustmaster, Logitech, Honeycomb, MOZA, Turtle Beach, MFG and Slaw have no
  price feed. Their prices must be checked by hand and are marked old after 90
  days.
- `src/lib/content-checks.test.ts` rejects unsourced superlatives in catalog
  text.
