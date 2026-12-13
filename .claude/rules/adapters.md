---
paths:
  - "src/plugin/**/*"
---

# Adapters and plugins

Each plugin implements `UltraPlugin` (`src/types.ts`). `*Adapter.ts` are transports; `Debug` and `DfuZip` are helpers; `SlipEncoder.ts` is internal (DFU framing).

- One adapter per `ChameleonUltra`; an adapter that is no longer `ultra.$adapter` turns its hooks into no-ops.
- `use()` stores a plugin on `` `$${plugin.name}` ``, so a plugin name must not clash with a `$xxx` internal.
- A new standalone plugin needs an entry in `plugins` of `tsdown.config.mts`, plus its `entries.json` entry and type fixtures in `.github/workflows/ci.yml`.
