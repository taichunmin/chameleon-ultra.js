---
paths:
  - "src/plugin/**/*"
---

# Adapters and plugins

Each plugin implements `UltraPlugin` (`src/types.ts`). `*Adapter.ts` are transports; `Debug` and `DfuZip` are helpers; `SlipEncoder.ts` is internal (DFU framing).

- One adapter per `ChameleonUltra`; an adapter that is no longer `ultra.$adapter` turns its hooks into no-ops.
- `use()` stores a plugin on `` `$${plugin.name}` ``, so a plugin name must not clash with a `$xxx` internal.
- A transport-dropped listener (port close, BLE/serial disconnect event) calls `ultra.disconnect(err, { unexpected: true })`; only that emits `'error'`. Before closing the port yourself, remove it or make it return when `ultra.port` is nil.
- `SerialPortNapiAdapter` loads `@koenkk/serialport-napi-rs` by dynamic import only (optional GPL peer, `.claude/adr/0002-*.md`); never import it statically, reference its types in exported ones, or move it to `dependencies`.
- Node serial adapters share device filtering, picking and DFU SLIP framing in `SerialPortHelper.ts` (internal, not a plugin entry).
- A new standalone plugin needs an entry in `plugins` of `tsdown.config.mts`, plus its `entries.json` entry and type fixtures in `.github/workflows/ci.yml`.
