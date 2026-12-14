---
paths:
  - "pug/**/*"
---

# Browser demo pages

Each `pug/src/*.pug` builds (`yarn build:pug`) to one `dist/*.html`: Vue 3 + Bootstrap 5 over native ESM, no bundler. Every page `extends /include/bootstrap5`; see that layout for the blocks, import map and utility classes, and `public/js/bootstrap5-utils.mjs` for shared helpers.

- After editing, run `yarn build:pug` then `yarn lint:ci` (it lints inline scripts and catches real bugs), and check the rendered `dist/*.html`: lint can't see broken Vue expressions.
- Prefix asset URLs with `baseurl`; never hardcode `/`-rooted paths (the site lives under a subpath).
- Set `title`/`description`/`og*`/`ogUrl` in `beforehtml`; the layout renders the meta tags.
- Device pages include `/include/bootstrap5-adapter-content` and return `ls` and `btnAdapterTips` from `setup()`.
- The template only sees what `setup()` returns: re-expose module-level tables, and never use `_` (lodash) in templates (Vue reserves it).
- Use the `bootstrap` package's `Modal` class from Vue, not `data-bs-toggle` (the shared navbar include is the exception). The layout imports `bootstrap` once as an ES module; never also load `bootstrap.bundle`.
- Keep `ChameleonUltra`/adapter instances out of `reactive()`/`ref()` (module-level `const` or `markRaw()`).
- Pug templates (not scripts) aren't linted: give every `v-for` a `:key`, and never put `v-if` on the same element.
- Icons: `span.svgmask` with an Iconify `mdi` URL in the `/<set>/<name>.svg` form. Reuse the icon other pages use for the same action.
- Bootstrap 5 classes only (no `.btn-block`, `.input-group-prepend`, `.custom-*`, `.text-left`, `.pl-*`).
- Page logic is duplicated per page by design; start a new page from a similar one (`test.pug` is minimal) and add it to `documents/demos.md`.
