---
title: Adapters
group: Documents
category: Guides
---

# Adapters

A `ChameleonUltra` needs exactly one adapter, registered with `await ultra.use(new XxxAdapter())` before any command. To use several transports, make one `ChameleonUltra` per adapter.

## Browser support

| Browser | OS | `WebserialAdapter`<br>(USB) | `WebbleAdapter`<br>(Bluetooth LE) |
| --- | --- | :---: | :---: |
| <img src="https://cdn.jsdelivr.net/npm/@browser-logos/chrome@latest/chrome_32x32.png" width="20" alt=""> Chrome | <img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/windows11/windows11-original.svg" width="16" alt=""> Windows<br><img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/apple/apple-original.svg" width="16" alt=""> macOS<br><img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/chrome/chrome-original.svg" width="16" alt=""> ChromeOS | ✅ | ✅ |
| <img src="https://cdn.jsdelivr.net/npm/@browser-logos/chrome@latest/chrome_32x32.png" width="20" alt=""> Chrome | <img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/linux/linux-original.svg" width="16" alt=""> Linux | ✅ | ⚠️² |
| <img src="https://cdn.jsdelivr.net/npm/@browser-logos/chrome@latest/chrome_32x32.png" width="20" alt=""> Chrome | <img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/android/android-original.svg" width="16" alt=""> Android | ✅¹ | ✅ |
| <img src="https://cdn.jsdelivr.net/npm/@browser-logos/edge@latest/edge_32x32.png" width="20" alt=""> Edge | <img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/windows11/windows11-original.svg" width="16" alt=""> Windows<br><img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/apple/apple-original.svg" width="16" alt=""> macOS | ✅ | ✅ |
| <img src="https://cdn.jsdelivr.net/npm/@browser-logos/edge@latest/edge_32x32.png" width="20" alt=""> Edge | <img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/linux/linux-original.svg" width="16" alt=""> Linux | ✅ | ⚠️² |
| <img src="https://cdn.jsdelivr.net/npm/@browser-logos/opera@latest/opera_32x32.png" width="20" alt=""> Opera | <img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/windows11/windows11-original.svg" width="16" alt=""> Windows<br><img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/apple/apple-original.svg" width="16" alt=""> macOS | ✅ | ✅ |
| <img src="https://cdn.jsdelivr.net/npm/@browser-logos/opera@latest/opera_32x32.png" width="20" alt=""> Opera | <img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/linux/linux-original.svg" width="16" alt=""> Linux | ✅ | ⚠️² |
| <img src="https://cdn.jsdelivr.net/npm/@browser-logos/samsung-internet@latest/samsung-internet_32x32.png" width="20" alt=""> Samsung Internet | <img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/android/android-original.svg" width="16" alt=""> Android | ✅¹ | ✅ |
| <img src="https://cdn.jsdelivr.net/npm/@browser-logos/firefox@latest/firefox_32x32.png" width="20" alt=""> Firefox | <img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/windows11/windows11-original.svg" width="16" alt=""> Windows<br><img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/apple/apple-original.svg" width="16" alt=""> macOS<br><img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/linux/linux-original.svg" width="16" alt=""> Linux | ✅³ | ❌ |
| <img src="https://cdn.jsdelivr.net/npm/@browser-logos/safari-ios@latest/safari-ios_32x32.png" width="20" alt=""> Safari + [beacio](https://apps.apple.com/app/beacio/id6761301368) | <img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/apple/apple-original.svg" width="16" alt=""> iOS / iPadOS | ❌ | ✅⁴ |
| <img src="https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/b7/e0/f6/b7e0f6ba-ff48-1dd5-8f2d-fd1c4096df3c/AppIcon-0-0-1x_U007emarketing-0-11-0-0-sRGB-85-220-0.png/60x60bb.jpg" width="20" alt=""> [Bluefy](https://apps.apple.com/app/bluefy-web-ble-browser/id1492822055) | <img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/apple/apple-original.svg" width="16" alt=""> iOS / iPadOS | ❌ | ✅ |

1. Natively from Chrome 148 and Samsung Internet 31. Older versions fall back to WebUSB and the [Serial API polyfill](https://github.com/google/web-serial-polyfill), which only works when no built-in driver has claimed the device.
2. Enable the `#experimental-web-platform-features` flag in `about://flags`.
3. Firefox 151 or later.
4. Needs iOS / iPadOS 18 or later and the beacio Safari extension [enabled for the site](https://beacio.com/setup).

Data from MDN: [Web Serial API](https://developer.mozilla.org/docs/Web/API/Serial#browser_compatibility), [Web Bluetooth API](https://developer.mozilla.org/docs/Web/API/Web_Bluetooth_API#browser_compatibility).

## Node.js support

| | `WebbleAdapter`<br>(Bluetooth LE) | `SerialPortAdapter`<br>(USB) | `SerialPortNapiAdapter`<br>(USB) |
| --- | :---: | :---: | :---: |
| Node.js | Any supported | Any supported | 24+ |
| <img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/windows11/windows11-original.svg" width="16" alt=""> Windows | ✅ | ✅ | ✅¹ |
| <img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/apple/apple-original.svg" width="16" alt=""> macOS | ✅ | ✅ | ✅ |
| <img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/linux/linux-original.svg" width="16" alt=""> Linux | ✅ | ✅ | ✅¹ |

1. 64-bit only: no 32-bit x86 or ARM build.

## Features

| Adapter | Runs in | Transport | Extra install | Dependency license | Node.js | User gesture |
| --- | --- | --- | --- | --- | --- | --- |
| `WebserialAdapter` | Browser | USB (Web Serial, or WebUSB polyfill on older Android) | — | Apache-2.0 (polyfill) | — | Required |
| `WebbleAdapter` | Browser, Node.js | Bluetooth LE | — | MIT ([`webbluetooth`](https://www.npmjs.com/package/webbluetooth) in Node.js) | Any supported | Required in browsers |
| `SerialPortAdapter` | Node.js | USB | — | MIT ([`serialport`](https://serialport.io/)) | Any supported | — |
| `SerialPortNapiAdapter` | Node.js | USB | `@koenkk/serialport-napi-rs` | **GPL-3.0** | 24 or later | — |

## Usage

### WebserialAdapter

Browser only. `use()` can run anytime, but the first command opens the port picker, so send it from a user gesture such as a click.

```js
import { ChameleonUltra } from 'chameleon-ultra.js'
import WebserialAdapter from 'chameleon-ultra.js/plugin/WebserialAdapter'

const ultra = new ChameleonUltra()
await ultra.use(new WebserialAdapter())

document.querySelector('#connect').addEventListener('click', async () => {
  console.log(await ultra.cmdGetAppVersion())
})
```

### WebbleAdapter

In a browser, the first command opens the Bluetooth device picker, so send it from a user gesture as above. In Node.js it uses [`webbluetooth`](https://www.npmjs.com/package/webbluetooth) and needs no gesture.

```js
import { ChameleonUltra } from 'chameleon-ultra.js'
import WebbleAdapter from 'chameleon-ultra.js/plugin/WebbleAdapter'

const ultra = new ChameleonUltra()
await ultra.use(new WebbleAdapter())
console.log(await ultra.cmdGetAppVersion())
await ultra.disconnect()
```

### SerialPortAdapter

Node.js only. Picks the first ChameleonUltra it finds; pass `path` to choose a port.

```js
import { ChameleonUltra } from 'chameleon-ultra.js'
import SerialPortAdapter from 'chameleon-ultra.js/plugin/SerialPortAdapter'

console.log(await SerialPortAdapter.listDevices())

const ultra = new ChameleonUltra()
await ultra.use(new SerialPortAdapter()) // or: ultra.use(new SerialPortAdapter(), { path: '/dev/ttyACM0' })
console.log(await ultra.cmdGetAppVersion())
await ultra.disconnect()
```

### SerialPortNapiAdapter

Node.js 24 or later. Install the optional binding first:

```bash
# Use npm
npm install chameleon-ultra.js @koenkk/serialport-napi-rs

# Use yarn
yarn add chameleon-ultra.js @koenkk/serialport-napi-rs
```

```js
import { ChameleonUltra } from 'chameleon-ultra.js'
import SerialPortNapiAdapter from 'chameleon-ultra.js/plugin/SerialPortNapiAdapter'

const ultra = new ChameleonUltra()
await ultra.use(new SerialPortNapiAdapter())
console.log(await ultra.cmdGetAppVersion())
await ultra.disconnect()
```

## Node.js: which serial adapter?

Both take the same options (`path`, `baudRate`, `devicePicker`) and both have `listDevices()`, so switching is a one-line change.

- **`SerialPortAdapter`** is the default. It ships with this package and supports every platform `serialport` does, including 32-bit ARM.
- **`SerialPortNapiAdapter`** uses [`@koenkk/serialport-napi-rs`](https://github.com/Koenkk/serialport-napi-rs), a Rust binding, and is faster than `SerialPortAdapter`. It needs Node.js 24 or later and has no 32-bit build.

## Testing

`BufferMockAdapter` replaces the device with in-memory buffers, so unit tests run without hardware. Push the device's response frames into `adapter.send`; every frame the SDK writes is collected in `adapter.recv`.

```js
import { Buffer, ChameleonUltra, DeviceMode } from 'chameleon-ultra.js'
import BufferMockAdapter from 'chameleon-ultra.js/plugin/BufferMockAdapter'

const ultra = new ChameleonUltra()
const adapter = new BufferMockAdapter()
await ultra.use(adapter)

adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex'))
await ultra.cmdChangeDeviceMode(DeviceMode.READER)
console.log(adapter.recv) // [Buffer 11ef03e9000000011301ff]
```

## Errors on disconnect

The `'error'` event fires only for an unexpected disconnect: the adapter saw the transport drop on its own (cable pulled, device rebooted, Bluetooth link lost). `ultra.disconnect()` itself emits no error; the reason is in the `'disconnected'` event.

During DFU the device resets itself after `cmdDfuEnter()` and after an image is written, which shows up as one unexpected-disconnect error. It is safe to ignore.
