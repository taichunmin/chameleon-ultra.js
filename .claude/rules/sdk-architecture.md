---
paths:
  - "src/**/*"
---

# Core SDK architecture

`ChameleonUltra` (`src/ChameleonUltra.ts`) extends `Core` (`src/mixin/Core.ts`) and merges in one `XxxMixin` per protocol from `src/mixin/` (interface merging + `applyMixins`; rationale in `.claude/adr/0001-*.md`). Response decoder classes live in their protocol's mixin file.

- **New method**: put it in its protocol's mixin, first param `this: ChameleonUltra`, `@group` of that protocol. Send with `$sendCmd`/`$createReadRespFn`; never touch `port` directly.
- **New mixin**: mark the class `@hidden` and add it to both the `interface` and `applyMixins` lists.
- **New static**: define it in the mixin and add `static x = XxxMixin.x` to `ChameleonUltra`.
- **No `#private`**: it can't cross files; use `$xxx` + `@hidden`. Avoid names `use()` gives plugins (`$adapter`, `$debug`).
- No transport inside: adapters provide `ultra.port` and hook `connect`/`disconnect` via `addHook`.
- Two framings: `UltraFrame` normally, Nordic DFU `DfuFrame` when `isDfu()`.
- New exported params/return types: no `any`; use `unknown` or a specific type.
- **`Emu` infix** marks emulator-side members; physical-tag members omit it (`.claude/adr/0004-*.md`). MIFARE Classic isn't converted yet: follow this rule, not neighbours.
- **Renaming a public member**: keep the old name as a `@deprecated` alias pointing to the new one; remove it no earlier than the next major.
- **Domain terms**: use `.claude/CONTEXT.md`'s canonical terms in names and TSDoc; add missing ones there.
