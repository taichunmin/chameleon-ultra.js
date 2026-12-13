---
paths:
  - "public/**/*"
---

# Static assets

`public/` is copied verbatim into `dist/` (tsdown `copy`) and ships to npm and the docs site, so never put CLAUDE.md or other internal docs here. `js/bootstrap5-utils.mjs` is runtime code for the demo pages (see `demo-pages.md`), edited directly with no build step.
