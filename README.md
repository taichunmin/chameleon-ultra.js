<div align="center">

<h1>chameleon-ultra.js</h1>

<p>A JavaScript SDK for ChameleonUltra support Web Bluetooth API, Web Serial API and Node.js.</p>

<p>
<a href="https://taichunmin.idv.tw/chameleon-ultra.js/documents/Demos.html"><b>Demo</b></a> •
<a href="https://taichunmin.idv.tw/chameleon-ultra.js/"><b>Documentation</b></a> •
<a href="https://taichunmin.idv.tw/chameleon-ultra.js/classes/index.ChameleonUltra.html"><b>Reference</b></a>
</p>

[![npm version](https://img.shields.io/npm/v/chameleon-ultra.js.svg?logo=npm)](https://www.npmjs.org/package/chameleon-ultra.js)
[![jsdelivr hits](https://img.shields.io/jsdelivr/npm/hm/chameleon-ultra.js?logo=jsdelivr)](https://www.jsdelivr.com/package/npm/chameleon-ultra.js)
[![Build status](https://img.shields.io/github/actions/workflow/status/taichunmin/chameleon-ultra.js/ci.yml?branch=master)](https://github.com/taichunmin/chameleon-ultra.js/actions/workflows/ci.yml)
[![Coverage Status](https://img.shields.io/coverallsCoverage/github/taichunmin/chameleon-ultra.js?branch=master)](https://coveralls.io/github/taichunmin/chameleon-ultra.js?branch=master)
[![install size](https://img.shields.io/badge/dynamic/json?url=https://packagephobia.com/v2/api.json?p=chameleon-ultra.js&query=$.install.pretty&label=install%20size)](https://packagephobia.now.sh/result?p=chameleon-ultra.js)
[![npm bundle size](https://img.shields.io/bundlephobia/minzip/chameleon-ultra.js)](https://bundlephobia.com/package/chameleon-ultra.js@latest)
[![npm downloads](https://img.shields.io/npm/dm/chameleon-ultra.js.svg)](https://npm-stat.com/charts.html?package=chameleon-ultra.js)
[![GitHub contributors](https://img.shields.io/github/contributors/taichunmin/chameleon-ultra.js)](https://github.com/taichunmin/chameleon-ultra.js/graphs/contributors)
[![Known vulnerabilities](https://snyk.io/test/npm/chameleon-ultra.js/badge.svg)](https://snyk.io/test/npm/chameleon-ultra.js)
[![MIT License](https://img.shields.io/github/license/taichunmin/chameleon-ultra.js)](https://github.com/taichunmin/chameleon-ultra.js/blob/master/LICENSE)

</div>

![](https://i.imgur.com/bWJGSGq.png)

## Adapters

See [Adapters](https://taichunmin.idv.tw/chameleon-ultra.js/documents/Adapters.html) for the full comparison and browser support details.

> [!IMPORTANT]
> Every `ChameleonUltra` instance needs **exactly one** adapter, registered explicitly with `await ultra.use(new XxxAdapter())` before any command. An instance never switches adapters; for several transports, create one instance per adapter.

### Browser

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

### Node.js

| | `WebbleAdapter`<br>(Bluetooth LE) | `SerialPortAdapter`<br>(USB) | `SerialPortNapiAdapter`<br>(USB) |
| --- | :---: | :---: | :---: |
| Node.js | Any supported | Any supported | 24+ |
| <img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/windows11/windows11-original.svg" width="16" alt=""> Windows | ✅ | ✅ | ✅¹ |
| <img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/apple/apple-original.svg" width="16" alt=""> macOS | ✅ | ✅ | ✅ |
| <img src="https://cdn.jsdelivr.net/npm/devicon@2/icons/linux/linux-original.svg" width="16" alt=""> Linux | ✅ | ✅ | ✅¹ |

1. 64-bit only: no 32-bit x86 or ARM build.

## Installing

### Package manager

Use npm or yarn to install the package.

```bash
# Use npm
$ npm install chameleon-ultra.js

# Use yarn
$ yarn add chameleon-ultra.js
```

Once the package is installed, you can import the library using `import` or `require`:

```js
// import
import { Buffer, ChameleonUltra } from 'chameleon-ultra.js'
import SerialPortAdapter from 'chameleon-ultra.js/plugin/SerialPortAdapter'
import SerialPortNapiAdapter from 'chameleon-ultra.js/plugin/SerialPortNapiAdapter' // needs @koenkk/serialport-napi-rs
import WebbleAdapter from 'chameleon-ultra.js/plugin/WebbleAdapter'
import WebserialAdapter from 'chameleon-ultra.js/plugin/WebserialAdapter'

// require
const { Buffer, ChameleonUltra } = require('chameleon-ultra.js')
const SerialPortAdapter = require('chameleon-ultra.js/plugin/SerialPortAdapter')
const SerialPortNapiAdapter = require('chameleon-ultra.js/plugin/SerialPortNapiAdapter') // needs @koenkk/serialport-napi-rs
const WebbleAdapter = require('chameleon-ultra.js/plugin/WebbleAdapter')
const WebserialAdapter = require('chameleon-ultra.js/plugin/WebserialAdapter')
```

### CDN

Powered by jsDelivr CDN:

```html
<!-- script -->
<script src="https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/dist/index.global.js"></script>
<script src="https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/dist/Crypto1.global.js"></script>
<script src="https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/dist/plugin/WebbleAdapter.global.js"></script>
<script src="https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/dist/plugin/WebserialAdapter.global.js"></script>
<script>
  const { Buffer, ChameleonUltra, WebbleAdapter, WebserialAdapter } = window.ChameleonUltraJS
</script>

<!-- module -->
<script type="module">
  import { Buffer, ChameleonUltra } from 'https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm'
  import WebbleAdapter from 'https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/plugin/WebbleAdapter/+esm'
  import WebserialAdapter from 'https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/plugin/WebserialAdapter/+esm'
</script>

<!-- module + async import -->
<script type="module">
  const { Buffer, ChameleonUltra } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
  const { default: WebbleAdapter } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/plugin/WebbleAdapter/+esm')
  const { default: WebserialAdapter } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/plugin/WebserialAdapter/+esm')
</script>
```

After importing the SDK, you need to register exactly one adapter to the `ChameleonUltra` instance:

```js
const ultraUsb = new ChameleonUltra()
await ultraUsb.use(new WebserialAdapter())
const ultraBle = new ChameleonUltra()
await ultraBle.use(new WebbleAdapter())
```

## Getting Started

### Slot Enable and Emulate Mifare 1K

```js
async function run (ultra) {
  const { Buffer, DeviceMode, FreqType, Slot, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
  // set slot tag type and reset data
  await ultra.cmdSlotChangeTagType(Slot.SLOT_8, TagType.MIFARE_1024)
  await ultra.cmdSlotResetTagType(Slot.SLOT_8, TagType.MIFARE_1024)
  // enable slot
  await ultra.cmdSlotSetEnable(Slot.SLOT_8, FreqType.HF, true)
  // set active slot
  await ultra.cmdSlotSetActive(Slot.SLOT_8)
  // set anti-collision and write emu block
  await ultra.cmdHf14aSetAntiCollData({
    uid: Buffer.from('11223344', 'hex'), 
    atqa: Buffer.from('0400', 'hex'), 
    sak: Buffer.from('08', 'hex'),
  })
  await ultra.cmdMf1EmuWriteBlock(0, Buffer.from('11223344440804000000000000000000', 'hex'))
  // save slot settings
  await ultra.cmdSlotSaveSettings()
  // set device mode
  await ultra.cmdChangeDeviceMode(DeviceMode.TAG)
}

// you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
await run(vm.ultra)

// or run with new ChaneleonUltra instance
const { ChameleonUltra } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
const { default: WebserialAdapter } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/plugin/WebserialAdapter/+esm')
const ultraUsb = new ChameleonUltra()
await ultraUsb.use(new WebserialAdapter())
await run(ultraUsb)
```

### Set new BLE Pairing Key and Enable BLE Pairing

```js
async function run (ultra) {
  await ultra.cmdBleSetPairingKey('654321')
  await ultra.cmdBleDeleteAllBonds() // need to delete all bonds before change pairing mode
  await ultra.cmdBleSetPairingMode(true)
}

// you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
await run(vm.ultra)

// or run with new ChaneleonUltra instance
const { ChameleonUltra } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
const { default: WebserialAdapter } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/plugin/WebserialAdapter/+esm')
const ultraUsb = new ChameleonUltra()
await ultraUsb.use(new WebserialAdapter())
await run(ultraUsb)
```

## Related links

- [GitHub RfidResearchGroup/ChameleonUltra](https://github.com/RfidResearchGroup/ChameleonUltra)
- [Chameleon Ultra Guide](https://chameleonultra.com/docs)
- [GitHub taichunmin/ChameleonUltra-releases](https://github.com/taichunmin/ChameleonUltra-releases)
- [Chameleon Ultra GUI Documentation](https://docs.chameleonultragui.dev/)

## Star History

<a href="https://www.star-history.com/?type=timeline&legend=bottom-right&repos=taichunmin%2Fchameleon-ultra.js">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=taichunmin/chameleon-ultra.js&type=timeline&theme=dark&legend=bottom-right&sealed_token=cPFHopgrl_oUa1H86rDZDW_eTE0uPfRVP-k9JvdmY1ZosSsXQuwDuhh4_ELDEG-NcN4E75uoSY0pwu7h9cD0yw3Yb-awnkcJYtxnbuuH3Y4k7d02U0h9XzJM3t8latg1o8r5Dtzsc6iRl-QKmTlzvo_UjOcaaOWxO7HpyG-Q5kg7chMgrZEVKn-cOazU" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=taichunmin/chameleon-ultra.js&type=timeline&legend=bottom-right&sealed_token=cPFHopgrl_oUa1H86rDZDW_eTE0uPfRVP-k9JvdmY1ZosSsXQuwDuhh4_ELDEG-NcN4E75uoSY0pwu7h9cD0yw3Yb-awnkcJYtxnbuuH3Y4k7d02U0h9XzJM3t8latg1o8r5Dtzsc6iRl-QKmTlzvo_UjOcaaOWxO7HpyG-Q5kg7chMgrZEVKn-cOazU" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=taichunmin/chameleon-ultra.js&type=timeline&legend=bottom-right&sealed_token=cPFHopgrl_oUa1H86rDZDW_eTE0uPfRVP-k9JvdmY1ZosSsXQuwDuhh4_ELDEG-NcN4E75uoSY0pwu7h9cD0yw3Yb-awnkcJYtxnbuuH3Y4k7d02U0h9XzJM3t8latg1o8r5Dtzsc6iRl-QKmTlzvo_UjOcaaOWxO7HpyG-Q5kg7chMgrZEVKn-cOazU" />
 </picture>
</a>

## Dependents (projects / website using chameleon-ultra.js)

- [nfctool.cn](https://ultra.nfctool.cn/)
- [Sil333033/autopwn](https://github.com/Sil333033/Chameleon-Ultra-javascript-autopwn)
- [chameleon-ultra.cn](https://chameleon-ultra.cn/)
- Sil's Website: `https://drosi.nl/cu` (link is broken!)
- Tech Security Tools's Website: `https://chameleon-ultra.com/` (link is broken!)
