# Code review instructions

## Purpose

`chameleon-ultra.js` is a TypeScript SDK for the ChameleonUltra RFID/NFC device (firmware: RfidResearchGroup/ChameleonUltra on GitHub). It speaks the device's binary command protocol over Web Bluetooth, Web Serial or Node.js SerialPort, and ships browser demo pages built from `pug/`.

These rules apply to every file; path-specific rules are in `.github/instructions/`. Write review comments in English. Report the same issue in several places once, listing the locations.

## Report only

- Bugs: wrong logic, off-by-one, unhandled or silently swallowed errors (empty `catch`, errors turned into `undefined`, unhandled promise rejections), missing `await`, race conditions (overlapping commands, connect/disconnect while a command is pending), wrong byte order or length when packing/unpacking payloads.
- Security problems (see below).
- Mismatches with the device protocol (command IDs, payload layout, status codes).
- Breaking changes to the public API (removed or renamed exports; changed `cmdXxx()` signatures, return types, defaults or thrown errors) when `package.json` `version` is not bumped to a new minor (the project is 0.x).

## Security

- Hardcoded secrets: tokens or credentials in code, workflows or `.env*` files. Well-known default card keys (e.g. `FFFFFFFFFFFF`) in tests and dictionaries are fine.
- Device responses and user input are untrusted: decoders must check length before reading bytes.
- Demo pages: flag `v-html` or `innerHTML` with data from the device, URL or user input.

## Do not comment on

- Formatting, import order or type style: ESLint (`neostandard`), vitest and the build (with `.d.ts` generation) already run in CI.
- Optional refactors or "could be simpler" suggestions with no bug behind them, including function length.
- `yarn.lock`.

## Repository rules

- Use the library's `Buffer` (`import { Buffer } from 'chameleon-ultra.js'` or the relative path), not Node's `Buffer` or a raw `Uint8Array`.
- `public/` ships to npm and the docs site as-is: no internal docs (`CLAUDE.md`, plans, notes) there.
- Comments and docs describe the code, not the change: flag text like "added as requested", "now handles X", "updated to include", or references to a prompt or issue discussion.
- Examples use placeholder data (`example.com`, `Jane Doe`), not real names, emails or device identifiers.
- One adapter per `ChameleonUltra` instance; never swap adapters on an existing instance.
- The firmware runs one command at a time: each command must be awaited before the next is sent.
