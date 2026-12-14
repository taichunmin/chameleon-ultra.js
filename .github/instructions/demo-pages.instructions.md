---
applyTo: "pug/**,public/js/**"
excludeAgent: "cloud-agent"
---

# Browser demo pages

Each `pug/src/*.pug` is a Vue 3 + Bootstrap 5 page over native ESM (no bundler) that extends `/include/bootstrap5`.

- Flag `data-bs-toggle` added to a page in `pug/src/`: use the `bootstrap` package's `Modal` class driven from Vue state. The shared navbar include keeps its `data-bs-toggle`.
- The layout imports `bootstrap` once as an ES module; flag a page that also loads `bootstrap.bundle` (two copies double-fire data-api handlers).
- Asset URLs must be prefixed with `baseurl`; flag hardcoded `/`-rooted paths (the site lives under a subpath).
- The template only sees what `setup()` returns: flag template references to module-level values not returned, and any use of `_` (lodash) in a template (Vue reserves it).
- Keep `ChameleonUltra` and adapter instances out of `reactive()`/`ref()` (Vue would wrap them in a Proxy). Prefer a module-level `const`, or `markRaw()`.
- Pug templates (not their scripts) are not checked by ESLint: flag `v-for` without `:key`, and `v-if` on the same element as `v-for`.
- Device pages include `/include/bootstrap5-adapter-content` and return `ls` and `btnAdapterTips` from `setup()`.
- Set `title`, `description`, `og*`, `ogUrl` in the `beforehtml` block.
- Bootstrap 5 classes only. Flag Bootstrap 4 leftovers: `.btn-block`, `.input-group-prepend`, `.custom-*`, `.text-left`, `.pl-*`.
- A new page must be listed in `documents/demos.md`.
- Duplicated logic across pages is by design; don't suggest extracting it.
