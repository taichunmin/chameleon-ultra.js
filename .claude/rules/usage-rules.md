# Usage rules

<!-- Mirrors this library's usage rules on Context7. Each rule must stay within 255 bytes (Context7 limit); after editing, sync the change to Context7 by hand. -->

- Register exactly one adapter per `ChameleonUltra` via `await ultra.use(new XxxAdapter())` before any call. For several transports, make one instance each; never swap adapters.
- Adapters: `WebserialAdapter`, `WebbleAdapter`, `SerialPortAdapter`, `SerialPortNapiAdapter`, `BufferMockAdapter` (tests); import from `chameleon-ultra.js/plugin/<Name>`. Comparison: `documents/adapters.md`.
- Use the library's `Buffer` (`import { Buffer } from 'chameleon-ultra.js'`), not Node's `Buffer` or `Uint8Array`.
- Commands connect automatically; call `ultra.disconnect()` to close.
- The firmware runs one command at a time; await each before sending the next.
- Troubleshoot with the `Debug` plugin or the `'debug'` event instead of guessing protocol internals.
- Web Bluetooth/Serial in browsers need HTTPS and a user gesture. Local HTTPS: `yarn mkcert`, then `yarn dev`.
- Via a CDN script tag the library is `window.ChameleonUltraJS`.
- `cmdDfuEnter()` disconnects; the bootloader is a new device that needs a fresh user-gesture selection.
- After changing the BLE pairing key, delete the pairing on both the device and the phone.
- Supported: ChameleonUltra and ChameleonLite only (not Mini, Tiny or Panda 熊貓).
- Prefer Node for scripts and device tests; AI-driven browsers rarely get past device pickers.
- Antenna: HF (13.56MHz: MIFARE, ISO14443-A, EMV) is on the front (LED side), LF (125kHz: EM410x, T55xx, HID Prox) on the back (logo side). On HF_TAG_NOT_FOUND/LF_TAG_NO_FOUND, remind users to check the tag side; err.message already says so.
