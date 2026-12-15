---
title: Adapters
group: Documents
category: Guides
---

# Adapters

A `ChameleonUltra` needs exactly one adapter, registered with `await ultra.use(new XxxAdapter())` before any command. To use several transports, make one `ChameleonUltra` per adapter.

| Adapter | Runs in | Transport | Extra install | Dependency license | Node.js | DFU | User gesture |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `WebserialAdapter` | Browser | USB (Web Serial, or WebUSB polyfill on Android) | — | Apache-2.0 (polyfill) | — | ✓ | Required |
| `WebbleAdapter` | Browser, Node.js | Bluetooth LE | — | MIT ([`webbluetooth`](https://www.npmjs.com/package/webbluetooth) in Node.js) | Any supported | ✓ | Required in browsers |
| `SerialPortAdapter` | Node.js | USB | — | MIT ([`serialport`](https://serialport.io/)) | Any supported | ✓ | — |
| `SerialPortNapiAdapter` | Node.js | USB | `@koenkk/serialport-napi-rs` | **GPL-3.0** | 24 or later | ✓ | — |
| `BufferMockAdapter` | Anywhere | In-memory (tests) | — | — | Any supported | — | — |

## Node.js: which serial adapter?

Both take the same options (`path`, `baudRate`, `devicePicker`) and both have `listDevices()`, so switching is a one-line change.

- **`SerialPortAdapter`** is the default. It ships with this package and supports every platform `serialport` does, including 32-bit ARM.
- **`SerialPortNapiAdapter`** uses [`@koenkk/serialport-napi-rs`](https://github.com/Koenkk/serialport-napi-rs), a Rust binding. Received data is pushed to JavaScript as soon as it arrives, so it needs no polling timer. Its `listDevices()` also returns `product` and `portType`. It needs Node.js 24 or later and has no 32-bit ARM build. The binding is still marked work in progress.

```bash
npm install chameleon-ultra.js @koenkk/serialport-napi-rs
```

```js
import { ChameleonUltra } from 'chameleon-ultra.js'
import SerialPortNapiAdapter from 'chameleon-ultra.js/plugin/SerialPortNapiAdapter'

const ultra = new ChameleonUltra()
await ultra.use(new SerialPortNapiAdapter())
console.log(await ultra.cmdGetAppVersion())
await ultra.disconnect()
```

### License

`@koenkk/serialport-napi-rs` is licensed under GPL-3.0, while chameleon-ultra.js is MIT. To keep this package MIT, the binding is an optional peer dependency: it is never installed for you, and only `SerialPortNapiAdapter` loads it, on demand. If you install it, your project must comply with GPL-3.0. Without it, `SerialPortNapiAdapter.listDevices()` returns an empty list and connecting throws.

## Errors on disconnect

The `'error'` event fires only for an unexpected disconnect: the adapter saw the transport drop on its own (cable pulled, device rebooted, Bluetooth link lost). `ultra.disconnect()` itself emits no error; the reason is in the `'disconnected'` event.

During DFU the device resets itself after `cmdDfuEnter()` and after an image is written, which shows up as one unexpected-disconnect error. It is safe to ignore.
