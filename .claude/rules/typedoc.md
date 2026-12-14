---
paths:
  - "src/**/*.ts"
  - "documents/**/*.md"
---

# TSDoc / typedoc conventions

TSDoc tags drive the docs site and `llms.txt`; don't strip them. Config: `typedoc.json`; our plugin: `build-utils/typedoc-plugin.mjs`.

- `@group` — the protocol of the mixin the member lives in; a new group must be added to `groupOrder`.
- `@hidden` on every mixin class and `$xxx` internal; `@internal` on public helpers meant only for plugins (`use()`, `addHook()`).
- `@inline @expand` (always paired) on shared types in `src/types.ts` that should show inline.
- Every public `cmdXxx()` documents `@param`/`@returns`; copy a neighbour for `@example`/`@see` style.
- `documents/*.md` need frontmatter `title`, `group`, `category`.
- Renaming or removing a public API: update its examples in `README.md`, `documents/` and `llms-template.md` (keep its `{{...}}` placeholders).
- TSDoc lint is warn-only; still fix it, it renders wrong otherwise.
