import { Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import { bufUnpackToClass } from '../helper'
import { Cmd, DeviceMode, HidProxFormat, HidProxFormatLimit } from '../enums'
import { type HidProxTag, type OptionalHidProxTag } from '../types'
import { type ChameleonUltra } from '../ChameleonUltra'

/** Helpers of HID Prox tag. */
export class LfHidProx implements HidProxTag {
  format: HidProxFormat
  fc: number
  cn: number
  il: number
  oem: number

  constructor (format: HidProxFormat, fc: number, cn1: number, cn2: number, il: number, oem: number) {
    ;[this.format, this.fc, this.cn, this.il, this.oem] = [format, fc, cn1 * 0x100000000 + cn2, il, oem]
  }

  static fromCmd3002 (buf: Buffer): LfHidProx {
    // scan returns 16 bytes, get emu returns 13 bytes
    if (!Buffer.isBuffer(buf) || buf.length < 13) throw new TypeError('buf must be a Buffer with length of at least 13.')
    return bufUnpackToClass(buf.subarray(0, 13), '!BIBIBH', LfHidProx)
  }

  static validOrFail (tag: OptionalHidProxTag): HidProxTag {
    if (Buffer.isBuffer(tag) || !_.isObject(tag)) throw new TypeError('tag must be an object.')
    const filled = _.defaults({ ...tag }, { format: HidProxFormat.H10301, fc: 0, il: 0, oem: 0 })
    for (const k of ['format', 'fc', 'cn', 'il', 'oem'] as const) {
      if (!_.isSafeInteger(filled[k])) throw new TypeError(`${k} of tag must be an integer.`)
    }

    const fmtlimit = HidProxFormatLimit.get(filled.format) ?? [0xFFFFFFFF, 0xFFFFFFFFFF, 0xFF, 0xFFFF] // sizes of payload
    if (filled.fc < 0 || filled.fc > fmtlimit[0]) throw new RangeError(`Facility must between 0 and ${fmtlimit[0]}`)
    if (filled.cn < 0 || filled.cn > fmtlimit[1]) throw new RangeError(`Card Number must between 0 and ${fmtlimit[1]}`)
    if (filled.il < 0 || filled.il > fmtlimit[2]) throw new RangeError(`Issue Level must between 0 and ${fmtlimit[2]}`)
    if (filled.oem < 0 || filled.oem > fmtlimit[3]) throw new RangeError(`OEM must between 0 and ${fmtlimit[3]}`)
    return filled
  }

  /**
   * Encode HID Prox tag to the payload of cmd.
   * @param tag - The HID Prox tag.
   * @returns The 13 bytes payload.
   * @throws TypeError if `tag` is not an object, or a field is not an integer.
   * @throws RangeError if a field exceeds the limit of the format.
   */
  static toBuf (tag: OptionalHidProxTag): Buffer {
    const { format, fc, cn, il, oem } = LfHidProx.validOrFail(tag)
    return Buffer.pack('!BIBIBH', format, fc, Math.trunc(cn / 0x100000000), cn & 0xFFFFFFFF, il, oem)
  }
}

/** @hidden */
export class LfHidProxMixin {
  /**
   * Scan HID Prox tag and read tag information.
   * @param format - Only try this format, omit to auto detect.
   * @returns
   * - `format`: The format of HID Prox tag.
   * - `fc`: The facility code of HID Prox tag.
   * - `cn`: The card number of HID Prox tag.
   * - `il`: The issue level of HID Prox tag.
   * - `oem`: The OEM code of HID Prox tag.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { HidProxFormat } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const tag = await ultra.cmdHidProxScan()
   *   console.log(JSON.stringify({ ...tag, format: HidProxFormat[tag.format] }))
   * })(vm.ultra)
   * ```
   */
  async cmdHidProxScan (this: ChameleonUltra, format?: HidProxFormat): Promise<HidProxTag> {
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.HIDPROX_SCAN // cmd = 3002
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!B', format ?? 0) })
    return LfHidProx.fromCmd3002((await readResp()).data)
  }

  /**
   * Write HID Prox tag to t55xx tag.
   * @param newKey - The new key of t55xx tag.
   * @param oldKeys - The keys to be checked.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer, HidProxFormat } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   // https://github.com/RfidResearchGroup/proxmark3/blob/master/client/dictionaries/t55xx_default_pwds.dic
   *   const newKey = Buffer.from('20206666', 'hex')
   *   const oldKeys = Buffer.from('5124364819920427', 'hex').chunk(4)
   *   await ultra.cmdHidProxWriteToT55xx({ format: HidProxFormat.H10301, fc: 118, cn: 1603 }, newKey, oldKeys)
   * })(vm.ultra)
   * ```
   */
  async cmdHidProxWriteToT55xx (this: ChameleonUltra, tag: OptionalHidProxTag, newKey: Buffer, oldKeys: Buffer[]): Promise<void> {
    await this.$lfWriteToT55xx(Cmd.HIDPROX_WRITE_TO_T55XX, LfHidProx.toBuf(tag), newKey, oldKeys) // cmd = 3003
  }

  /**
   * Set the HID Prox emulated tag of active slot.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { HidProxFormat, Slot, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.slotChangeTagTypeAndActive(Slot.SLOT_1, null, TagType.HIDProx)
   *   await ultra.cmdHidProxSetEmu({ format: HidProxFormat.H10301, fc: 118, cn: 1603 })
   * })(vm.ultra)
   * ```
   */
  async cmdHidProxSetEmu (this: ChameleonUltra, tag: OptionalHidProxTag): Promise<void> {
    const bufTag = LfHidProx.toBuf(tag)
    const cmd = Cmd.HIDPROX_SET_EMU_ID // cmd = 5002
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: bufTag })
    await readResp()
  }

  /**
   * Get the HID Prox emulated tag of active slot.
   * @returns
   * - `format`: The format of HID Prox tag.
   * - `fc`: The facility code of HID Prox tag.
   * - `cn`: The card number of HID Prox tag.
   * - `il`: The issue level of HID Prox tag.
   * - `oem`: The OEM code of HID Prox tag.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { HidProxFormat, Slot, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.slotChangeTagTypeAndActive(Slot.SLOT_1, null, TagType.HIDProx)
   *   const tag = await ultra.cmdHidProxGetEmu()
   *   console.log(JSON.stringify({ ...tag, format: HidProxFormat[tag.format] }))
   *   // {
   *   //   "format": "H10301",
   *   //   "fc": 118,
   *   //   "cn": 1603,
   *   //   "il": 0,
   *   //   "oem": 0
   *   // }
   * })(vm.ultra)
   * ```
   */
  async cmdHidProxGetEmu (this: ChameleonUltra): Promise<HidProxTag> {
    const cmd = Cmd.HIDPROX_GET_EMU_ID // cmd = 5003
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return LfHidProx.fromCmd3002((await readResp()).data)
  }
}
