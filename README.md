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

## Browser & OS compatibility

### Adapters

| Adapter | Runs in | Transport |
| --- | --- | --- |
| `WebserialAdapter` | Browser | USB |
| `WebbleAdapter` | Browser, Node.js | Bluetooth LE |
| `SerialPortAdapter` | Node.js | USB, via [Node SerialPort](https://serialport.io/docs/) |
| `SerialPortNapiAdapter` | Node.js 24+ | USB, via [`@koenkk/serialport-napi-rs`](https://github.com/Koenkk/serialport-napi-rs) (optional, GPL-3.0) |

See [Adapters](https://taichunmin.idv.tw/chameleon-ultra.js/documents/Adapters.html) for the full comparison and the license note.

### Web Bluetooth API

A subset of the Web Bluetooth API is available in ChromeOS, Chrome for Android 6.0, Mac (Chrome 56) and Windows 10 (Chrome 70). See MDN's [Browser compatibility](https://developer.mozilla.org/docs/Web/API/Web_Bluetooth_API#Browser_compatibility) table for more information.

For iPhone and iPad, the Web Bluetooth API is available in [Bluefy – Web BLE Browser](https://apps.apple.com/app/bluefy-web-ble-browser/id1492822055).

For Linux and earlier versions of Windows, enable the `#experimental-web-platform-features` flag in `about://flags`.

### Web Bluetooth (Node.js)

In Node.js, `WebbleAdapter` works via [webbluetooth](https://www.npmjs.com/package/webbluetooth):

```js
import WebbleAdapter from 'chameleon-ultra.js/plugin/WebbleAdapter'

const ultraNodeBle = new ChameleonUltra()
await ultraNodeBle.use(new WebbleAdapter())
```

### Web Serial API

The Web Serial API is available on all desktop platforms (ChromeOS, Linux, macOS, and Windows) in Chrome 89. See MDN's [Browser compatibility](https://developer.mozilla.org/docs/Web/API/Serial#browser_compatibility) table for more information.

### Web Serial API Polyfill

On Android, support for USB-based serial ports is possible using the WebUSB API and the [Serial API polyfill](https://github.com/google/web-serial-polyfill). This polyfill is limited to hardware and platforms where the device is accessible via the WebUSB API because it has not been claimed by a built-in device driver.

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
