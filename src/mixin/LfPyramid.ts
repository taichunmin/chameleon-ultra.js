import { Buffer } from '@taichunmin/buffer'
import { bufIsLenOrFail, readByteAtBit, writeByteAtBit } from '../helper'
import { Cmd, DeviceMode } from '../enums'
import { type PyramidTag } from '../types'
import { type ChameleonUltra } from '../ChameleonUltra'

/** Helpers of Farpointe/Pyramid tag. */
export class LfPyramid {
  /** Port of `pyramid_decode` in the official Python CLI (mirrors Proxmark `demodPyramid`). */
  static fromRaw (raw: Buffer): PyramidTag {
    bufIsLenOrFail(raw, 16, 'raw')
    const bits = Buffer.alloc(14) // strip odd parity: 15 groups of 7 data bits
    for (let i = 0; i < 15; i++) writeByteAtBit(bits, i * 7, raw[i + 1] & 0xFE)
    const readU16AtBit = (bitOffset: number): number => (readByteAtBit(bits, bitOffset) << 8) | readByteAtBit(bits, bitOffset + 8)
    const firstByte = bits.findIndex(b => b > 0)
    const len = 97 - (firstByte < 0 ? 105 : firstByte * 8 + Math.clz32(bits[firstByte]) - 24) // 105 bits - leading zeros - 8
    if (len === 26) return { raw, len, fc: readByteAtBit(bits, 73), cn: readU16AtBit(81) }
    if (len === 45) return { raw, len: 42, fc: readU16AtBit(53) >>> 6, cn: readU16AtBit(63) * 0x10000 + readU16AtBit(79) }
    return { raw, len, cn: readU16AtBit(81) }
  }
}

/** @hidden */
export class LfPyramidMixin {
  /**
   * Scan Farpointe/Pyramid tag.
   * @returns
   * - `raw`: The 16 bytes (128 bits) Raw Frame of Pyramid tag.
   * - `len`: The format length in bits.
   * - `fc`: The facility code, `undefined` if the format length is not recognized.
   * - `cn`: The card number.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const tag = await ultra.cmdPyramidScan()
   *   console.log({ ...tag, raw: tag.raw.toString('hex') })
   * })(vm.ultra)
   * ```
   */
  async cmdPyramidScan (this: ChameleonUltra): Promise<PyramidTag> {
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.PYRAMID_SCAN // cmd = 3021
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return LfPyramid.fromRaw((await readResp()).data)
  }
}
