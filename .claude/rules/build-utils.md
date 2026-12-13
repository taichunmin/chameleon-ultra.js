---
paths:
  - "build-utils/**/*"
---

# build-utils/ — Build & docs-site scripts

Build tooling, not library runtime code. Paths resolve relative to each file, not `process.cwd()`. See `package.json` scripts for how each is run.

- `sitemap.ts` — writes `dist/sitemap*.xml` from every `dist/**/*.html`.
- `https.ts` — local HTTPS dev server with livereload; needs `yarn mkcert` first.
- `typedoc-plugin.mjs` — our typedoc plugin; read the code for what it does. It only touches typedoc output, so changes meant for the demo pages too also go in `pug/include/bootstrap5.pug`. It can't import `pug/dotenv.ts`, so keep its default `BASEURL` in sync.
- `dev:sitemap` watches `dist/**/*.html` only: the plugin rewrites `llms.txt` on every docs build, and `build:sitemap` must never write a watched file, or it loops.
- `typedoc-custom.css` — extra docs stylesheet.

No tests; verify with the matching `yarn build:*` and check `dist/`.
