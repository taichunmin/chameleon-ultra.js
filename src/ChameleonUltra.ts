import { applyMixins } from './helper'
import { Core, VERSION_SUPPORTED } from './mixin/Core'
import { DeviceMixin } from './mixin/Device'
import { SlotMixin } from './mixin/Slot'
import { Hf14aMixin } from './mixin/Hf14a'
import { EmvMixin } from './mixin/Emv'
import { Mf1Mixin } from './mixin/Mf1'
import { MfuMixin } from './mixin/Mfu'
import { LfMixin } from './mixin/Lf'
import { LfEm410xMixin } from './mixin/LfEm410x'
import { LfHidProxMixin } from './mixin/LfHidProx'
import { LfVikingMixin } from './mixin/LfViking'
import { LfIoProxMixin } from './mixin/LfIoProx'
import { LfPacMixin } from './mixin/LfPac'
import { LfIdteckMixin } from './mixin/LfIdteck'
import { LfJablotronMixin } from './mixin/LfJablotron'
import { LfPyramidMixin } from './mixin/LfPyramid'
import { LfEm4x05Mixin } from './mixin/LfEm4x05'
import { DfuMixin } from './mixin/Dfu'

export { calcUltraMaxItemSize, DfuFrame } from './mixin/Core'

/**
 * The core library of `chameleon-ultra.js`. You need to register exactly one adapter to the `ChameleonUltra` instance.
 *
 * @see You can learn how to use `@taichunmin/buffer` from [here](https://taichunmin.idv.tw/js-buffer/).
 * @example
 * <details>
 * <summary>Click here see how to use the SDK.</summary>
 *
 * Example of import the library using `import` or `require`:
 *
 * ```js
 * // import
 * import { Buffer, ChameleonUltra } from 'chameleon-ultra.js'
 * import SerialPortAdapter from 'chameleon-ultra.js/plugin/SerialPortAdapter'
 * import WebbleAdapter from 'chameleon-ultra.js/plugin/WebbleAdapter'
 * import WebserialAdapter from 'chameleon-ultra.js/plugin/WebserialAdapter'
 *
 * // require
 * const { Buffer, ChameleonUltra } = require('chameleon-ultra.js')
 * const SerialPortAdapter = require('chameleon-ultra.js/plugin/SerialPortAdapter')
 * const WebbleAdapter = require('chameleon-ultra.js/plugin/WebbleAdapter')
 * const WebserialAdapter = require('chameleon-ultra.js/plugin/WebserialAdapter')
 * ```
 *
 * Example of import the library in Browser (place at the end of body):
 *
 * ```html
 * <!-- script -->
 * <script src="https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/dist/index.global.js"></script>
 * <script src="https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/dist/Crypto1.global.js"></script>
 * <script src="https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/dist/plugin/WebbleAdapter.global.js"></script>
 * <script src="https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/dist/plugin/WebserialAdapter.global.js"></script>
 * <script>
 *   const { Buffer, ChameleonUltra, WebbleAdapter, WebserialAdapter } = window.ChameleonUltraJS
 * </script>
 *
 * <!-- module -->
 * <script type="module">
 *   import { Buffer, ChameleonUltra } from 'https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm'
 *   import WebbleAdapter from 'https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/plugin/WebbleAdapter/+esm'
 *   import WebserialAdapter from 'https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/plugin/WebserialAdapter/+esm'
 * </script>
 *
 * <!-- module + async import -->
 * <script type="module">
 *   const { Buffer, ChameleonUltra } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
 *   const { default: WebbleAdapter } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/plugin/WebbleAdapter/+esm')
 *   const { default: WebserialAdapter } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/plugin/WebserialAdapter/+esm')
 * </script>
 * ```
 *
 * After importing the SDK, you need to register exactly one adapter to the `ChameleonUltra` instance:
 *
 * ```js
 * const ultraUsb = new ChameleonUltra()
 * await ultraUsb.use(new WebserialAdapter())
 * const ultraBle = new ChameleonUltra()
 * await ultraBle.use(new WebbleAdapter())
 * ```
 *
 * </details>
 */
export class ChameleonUltra extends Core {
  /**
   * The supported version of SDK.
   * @group Device
   */
  static VERSION_SUPPORTED = VERSION_SUPPORTED

  /** @function */
  static mf1TrailerBlockNoOfSector = Mf1Mixin.mf1TrailerBlockNoOfSector
  /** @function */
  static mf1IsValidAcl = Mf1Mixin.mf1IsValidAcl
  /** @function */
  static mf1UniqueKeys = Mf1Mixin.mf1UniqueKeys
  /** @function */
  static mf1GenMagicBlock0 = Mf1Mixin.mf1GenMagicBlock0
  /** @function */
  static mf1GenBlankDump = Mf1Mixin.mf1GenBlankDump
  /**
   * @deprecated Renamed, Use {@link ChameleonUltra.mf1GenBlankDump | `mf1GenBlankDump()`} instead.
   * @group Alias Methods
   * @function
   */
  static mf1GenEmptyDump = Mf1Mixin.mf1GenBlankDump
  /** @function */
  static mf1DumpToPm3Json = Mf1Mixin.mf1DumpToPm3Json
  /** @function */
  static mf1DumpFromPm3Json = Mf1Mixin.mf1DumpFromPm3Json
  /** @function */
  static mf1DumpToEml = Mf1Mixin.mf1DumpToEml
  /** @function */
  static mf1DumpFromEml = Mf1Mixin.mf1DumpFromEml
  /** @function */
  static mf1DumpToMct = Mf1Mixin.mf1DumpToMct
  /** @function */
  static mf1DumpFromMct = Mf1Mixin.mf1DumpFromMct
  /** @function */
  static mf1KeysFromDict = Mf1Mixin.mf1KeysFromDict
  /** @function */
  static mfuGenUidPages = MfuMixin.mfuGenUidPages
  /** @function */
  static mfuTdesKeySwapEndianness = MfuMixin.mfuTdesKeySwapEndianness
  /** @function */
  static mfuGenBlankDump = MfuMixin.mfuGenBlankDump
  /** @function */
  static mfuDumpToCfg = MfuMixin.mfuDumpToCfg
  /** @function */
  static mfuDumpFromCfg = MfuMixin.mfuDumpFromCfg
  /** @function */
  static mfuDumpToTdesCfg = MfuMixin.mfuDumpToTdesCfg
  /** @function */
  static mfuDumpFromTdesCfg = MfuMixin.mfuDumpFromTdesCfg
  /** @function */
  static mfuDumpToReadOnlyMap = MfuMixin.mfuDumpToReadOnlyMap
  /** @function */
  static mfuDumpToFindings = MfuMixin.mfuDumpToFindings
  /** @function */
  static mfuDumpToWritePlan = MfuMixin.mfuDumpToWritePlan
  /** @function */
  static mfuKeysFromDict = MfuMixin.mfuKeysFromDict
  /** @function */
  static mfuDumpToEml = MfuMixin.mfuDumpToEml
  /** @function */
  static mfuDumpFromEml = MfuMixin.mfuDumpFromEml
  /** @function */
  static mfuDumpToPm3Bin = MfuMixin.mfuDumpToPm3Bin
  /** @function */
  static mfuDumpFromPm3Bin = MfuMixin.mfuDumpFromPm3Bin
  /** @function */
  static mfuDumpToPm3Json = MfuMixin.mfuDumpToPm3Json
  /** @function */
  static mfuDumpFromPm3Json = MfuMixin.mfuDumpFromPm3Json
  /** @function */
  static mfuDumpToFlipper = MfuMixin.mfuDumpToFlipper
  /** @function */
  static mfuDumpFromFlipper = MfuMixin.mfuDumpFromFlipper
  /** @function */
  static mfuDumpFromFile = MfuMixin.mfuDumpFromFile
}

export interface ChameleonUltra extends
  DeviceMixin,
  SlotMixin,
  Hf14aMixin,
  EmvMixin,
  Mf1Mixin,
  MfuMixin,
  LfMixin,
  LfEm410xMixin,
  LfHidProxMixin,
  LfVikingMixin,
  LfIoProxMixin,
  LfPacMixin,
  LfIdteckMixin,
  LfJablotronMixin,
  LfPyramidMixin,
  LfEm4x05Mixin,
  DfuMixin {}

applyMixins(ChameleonUltra, [
  DeviceMixin,
  SlotMixin,
  Hf14aMixin,
  EmvMixin,
  Mf1Mixin,
  MfuMixin,
  LfMixin,
  LfEm410xMixin,
  LfHidProxMixin,
  LfVikingMixin,
  LfIoProxMixin,
  LfPacMixin,
  LfIdteckMixin,
  LfJablotronMixin,
  LfPyramidMixin,
  LfEm4x05Mixin,
  DfuMixin,
])
