---
applyTo: "src/**/*.ts"
excludeAgent: "cloud-agent"
---

# SDK and tests

## Firmware is the source of truth

The protocol comes from the firmware repo RfidResearchGroup/ChameleonUltra:

- `firmware/application/src/data_cmd.h`: command IDs, 1:1 with the `Cmd` enum (`DATA_CMD_` prefix stripped).
- `firmware/application/src/app_cmd.c`: payload handling per command.
- `firmware/application/src/app_status.h`: status codes behind `UltraResCode`.

Flag a new or changed `Cmd` value, payload layout or status code that disagrees with these, or a `cmdXxx()` for a command the firmware only reserves.

## Structure

- `ChameleonUltra` merges one `XxxMixin` per protocol from `src/mixin/`. A new `cmdXxx()` belongs in its protocol's mixin with first param `this: ChameleonUltra`; flag it elsewhere.
- Commands go through `$sendCmd` / `$createReadRespFn`. Flag direct use of `port`.
- Avoid `#private` (cannot cross mixin files). Prefer `$xxx` marked `@hidden`, not named like a plugin (`$adapter`, `$debug`).
- A new mixin must be in both the `interface` and the `applyMixins` lists of `ChameleonUltra`; a new mixin static needs `static x = XxxMixin.x` there.
- An adapter listener for a transport dropping on its own must call `ultra.disconnect(err, { unexpected: true })`; flag one without it, one that still fires after the adapter closes the port itself (not removed, no `ultra.port` nil guard), or a plain `disconnect()` that emits `'error'`.
- `@koenkk/serialport-napi-rs` is an optional GPL-3.0 peer dependency: flag a static import of it, a type from it in an exported type, or moving it to `dependencies`.
- Emulator-side members carry the `Emu` infix (`cmdMfuGetEmuMagicMode`); physical-tag members omit it. Flag a new emulator member without it. MIFARE Classic is not converted yet, so don't copy its names.
- Renaming a public member: flag it unless the old name stays as a `@deprecated` alias pointing to the new one.
- A new standalone plugin in `src/plugin/` needs an entry in `tsdown.config.mts` `plugins`, plus its `entries.json` entry and type fixtures in `.github/workflows/ci.yml`.

## Types

- New exported params and return types: avoid `any`, prefer `unknown` or a specific type. Existing `any` and internal code are out of scope.

```ts
// Avoid
export function parseResp (data: any): any
// Prefer
export function parseResp (data: Buffer): RespShape
```

## TSDoc

- Public `cmdXxx()` needs `@group` (its protocol), `@param`, `@returns`; a new group must be added to `groupOrder`. Mixin classes and `$xxx` internals need `@hidden`. Don't strip existing tags: they drive the docs site.

## Tests (`*.test.ts`)

- `cmdXxx()` tests use `BufferMockAdapter`: push the response into `adapter.send` and assert both the result and the bytes in `adapter.recv`. Flag a test that checks only the result.
- Timeout/error-path tests set a low `ultra.readDefaultTimeout` (e.g. 100ms).
- Decoder input validation uses `testDecodersRejectInput` from `src/testHelper.ts`.
- Create a fresh `ChameleonUltra` and `BufferMockAdapter` per test in `beforeEach`; global state set in `beforeAll` (e.g. `EmvCaKeys`) must be restored in `afterAll`. Flag tests that depend on run order.
