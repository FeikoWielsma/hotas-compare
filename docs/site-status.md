# Site status — 2026-12-23

The public catalog, product and brand pages, comparison, regional pricing,
search, setup guide and tier lists are live. The site is static and hosted on
Cloudflare Pages. Current YAML overrides any count in this file.

## Editorial model

The site publishes no verdicts of its own. The maintainer does not own enough
of the hardware for them to be credible, so all 66 verdicts were removed from
the content, schema and UI on 2026-10-31. Git history has the text.

- Fit scores come from the maintainer's tier lists where there is one
  (`use_case_fit_ranked`); the rest are calculated from the specs and labelled
  as estimates. Nobody else has submitted a list yet, so the site does not call
  them community scores. They rank the catalog and drive the wizard.
- External reviews from trusted reviewers such as Mysh appear on cards and
  product pages, and the wizard names them as a reason for a pick. A review tag
  breaks ties in the catalog rank; it does not change wizard scores.

## Scope

Complete products and bundles people actually buy come first. Modules, panels
and passive accessories (extensions, mounts, cams) wait until that is done.

## How far to trust the data

Checked against makers' pages and manuals on 2026-12-23, on samples that favour
popular products: about 6 to 10% of the checkable fields were wrong. The
confirmed ones are fixed, apart from the photos below. Records outside the
sample will have similar errors.

- Connections between parts, box contents, axis counts, price links and console
  conditions are now held together by `src/lib/catalog-rules.test.ts`.
- `verification: draft/verified` did not separate good records from bad ones
  (4 of 9 verified records checked had errors), so the site no longer shows it.
  Product pages show when the controls were checked, and against what.
- Thrustmaster's shop refuses automated visits, so its prices and product
  status are unconfirmed.
- `vkbcontrollers.com` answers any address with the same page. The 23 records
  that cite it need another source.

## Next priorities

1. **Replace the `vkbcontrollers.com` sources** and check what they claimed.
2. **Rank WWII and Space HOTAS.** No tier list covers them; every score there is
   an estimate. Helicopter has 17 of 204.
3. **Photos.** Wrong or missing: Crosswind Cessna footrests, Slaw damper, TCA
   Captain Pack, original Warthog set, F-18 grip, F-16EX grip, AB6 base, and the
   six X52/X56 halves.
4. **Missing products.** Honeycomb Echo XPC and Xbox Hub, the PC-only Turtle
   Beach editions, MOZA MA3F, VIRPIL P-JET and CDT-HOTAS, CarrierAce Throttle
   Grip 2.0, VKB Gunfighter Mk.III base (seven of our grips need it).
5. **Decide on production editing.** The CMS runs on the dev server only.

## Automation

- `.github/workflows/ci.yml` runs the type check, tests, build and browser checks
  on pushes to `main` and on pull requests. Pages deploys independently of it, so
  a failed run warns but does not block a release.
- `.github/workflows/price-refresh.yml` checks store prices weekly and opens a
  pull request. It delivered nothing before 2026-12-22: the repository setting
  that lets Actions open pull requests was off, and tests tied to live prices
  failed whenever a store changed one. Wizard tests now use the price snapshot
  in `src/lib/fixtures/wizard-prices.json`; do not refresh it with new prices
  unless the expected picks are re-checked too.
- VIRPIL's terms forbid automated access, so its feed is paused
  (`pausedStores` in `src/lib/price-feeds.ts`). MOZA and Logitech have readable
  stores with the same clause; ask each for permission before adding them.
- Thrustmaster, Logitech, MOZA, VIRPIL, Turtle Beach, MFG and Slaw are checked by
  hand and marked old after 90 days.
- `src/lib/wizard-sweep.test.ts` runs about 2,000 wizard answers and fails when a
  suggested setup cannot be bought, assembled or used on the chosen platform.
- `src/lib/content-checks.test.ts` rejects unsourced superlatives in catalog
  text.
