---
paths:
  - "src/**/*.test.ts"
---

# Testing conventions

- vitest, next to the source as `*.test.ts`; one `src/mixin/<Module>.test.ts` per mixin.
- `cmdXxx()` tests use `BufferMockAdapter`: push hex responses into `adapter.send`, then assert the result and the bytes sent in `adapter.recv`. Copy an existing test.
- Fresh `ChameleonUltra` + `BufferMockAdapter` per test in `beforeEach`; restore global state set in `beforeAll` (e.g. `EmvCaKeys`) in `afterAll`.
- Set `ultra.readDefaultTimeout` low (e.g. 100ms) for timeout/error paths.
- Decoder input-validation tests: use `testDecodersRejectInput` from `src/testHelper.ts`.
