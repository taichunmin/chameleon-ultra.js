import { Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import { bufIsLenOrFail, bufUnpackToClass, readByteAtBit, writeByteAtBit } from '../helper'
import { Cmd, DeviceMode } from '../enums'
import { type IoProxTag } from '../types'
import { type ChameleonUltra } from '../ChameleonUltra'

/** Helpers of ioProx tag. */
export class LfIoProx implements IoProxTag {
  ver: number
  fc: number
  cn: number
  raw: Buffer

  constructor (ver: number, fc: number, cn: number, raw: Buffer) {
    ;[this.ver, this.fc, this.cn, this.raw] = [ver, fc, cn, raw]
  }

  static fromCmd3010 (buf: Buffer): LfIoProx {
    bufIsLenOrFail(buf, 16, 'buf')
    return bufUnpackToClass(buf.subarray(0, 12), '!BBH8s', LfIoProx)
  }

  /**
   * Decode the 8 bytes Raw Frame to ioProx Fields.
   * @param raw - The 8 bytes Raw Frame.
   * @returns The ioProx Fields.
   */
  static fromRaw (raw: Buffer): Omit<IoProxTag, 'raw'> {
    bufIsLenOrFail(raw, 8, 'raw')
    return { ver: readByteAtBit(raw, 27), fc: readByteAtBit(raw, 18), cn: (readByteAtBit(raw, 36) << 8) | readByteAtBit(raw, 45) }
  }

  /**
   * Encode ioProx Fields to the 8 bytes Raw Frame. Port of `ioprox_encode_params_to_data` in firmware: 7 bytes in 8+1 bit framing.
   * @param tag - The ioProx Fields.
   * @returns The 8 bytes Raw Frame.
   */
  static toRaw ({ ver, fc, cn }: Omit<IoProxTag, 'raw'>): Buffer {
    const bytes = [0x00, 0xF0, fc, ver, cn >>> 8, cn & 0xFF]
    bytes.push((0xFF - (_.sum(bytes.slice(1)) & 0xFF)) & 0xFF)
    const raw = Buffer.alloc(8)
    for (let i = 0; i < 7; i++) {
      writeByteAtBit(raw, i * 9, bytes[i])
      if (i > 0) raw.writeBitMSB(1, i * 9 + 8) // separator, 0 after SOF
    }
    raw.writeBitMSB(1, 63)
    return raw
  }

  /**
   * Encode ioProx tag to the payload of cmd.
   * @param tag - The 8 bytes Raw Frame (kept as is), or the ioProx Fields (`raw` is ignored).
   * @returns The 16 bytes payload.
   */
  static toBuf (tag: Buffer | Omit<IoProxTag, 'raw'>): Buffer {
    let fields: Omit<IoProxTag, 'raw'>
    let raw: Buffer
    if (Buffer.isBuffer(tag)) {
      raw = tag
      fields = LfIoProx.fromRaw(raw)
    } else {
      const { ver, fc, cn } = (tag ?? {}) as Partial<IoProxTag>
      if (!_.isSafeInteger(ver) || !_.isSafeInteger(fc) || !_.isSafeInteger(cn)) throw new TypeError('tag must be a Buffer or { ver, fc, cn }.')
      fields = { ver, fc, cn } as Omit<IoProxTag, 'raw'>
      if (fields.ver < 0 || fields.ver > 0xFF) throw new RangeError('Version must between 0 and 255')
      if (fields.fc < 0 || fields.fc > 0xFF) throw new RangeError('Facility must between 0 and 255')
      if (fields.cn < 0 || fields.cn > 0xFFFF) throw new RangeError('Card Number must between 0 and 65535')
      raw = LfIoProx.toRaw(fields)
    }
    return Buffer.concat([Buffer.pack('!BBH', fields.ver, fields.fc, fields.cn), raw, Buffer.alloc(4)])
  }
}

/** @hidden */
export class LfIoProxMixin {
  /**
   * Scan ioProx tag and read tag information.
   * @returns
   * - `ver`: The version of ioProx tag.
   * - `fc`: The facility code of ioProx tag.
   * - `cn`: The card number of ioProx tag.
   * - `raw`: The 8 bytes Raw Frame of ioProx tag.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const tag = await ultra.cmdIoProxScan()
   *   console.log({ ...tag, raw: tag.raw.toString('hex') })
   * })(vm.ultra)
   * ```
   */
  async cmdIoProxScan (this: ChameleonUltra): Promise<IoProxTag> {
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.IOPROX_SCAN // cmd = 3010
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!B', 0) }) // firmware ignores the format hint
    return LfIoProx.fromCmd3010((await readResp()).data)
  }

  /**
   * Write ioProx tag to t55xx tag.
   * @param tag - The 8 bytes Raw Frame (sent as is), or the ioProx Fields `{ ver, fc, cn }` to encode into one (`raw` is ignored). To clone bit-for-bit, pass the `raw` of the scanned tag.
   * @param newKey - The new key of t55xx tag.
   * @param oldKeys - The keys to be checked.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   // https://github.com/RfidResearchGroup/proxmark3/blob/master/client/dictionaries/t55xx_default_pwds.dic
   *   const newKey = Buffer.from('20206666', 'hex')
   *   const oldKeys = Buffer.from('5124364819920427', 'hex').chunk(4)
   *   await ultra.cmdIoProxWriteToT55xx({ ver: 1, fc: 2, cn: 3 }, newKey, oldKeys)
   * })(vm.ultra)
   * ```
   */
  async cmdIoProxWriteToT55xx (this: ChameleonUltra, tag: Buffer | Omit<IoProxTag, 'raw'>, newKey: Buffer, oldKeys: Buffer[]): Promise<void> {
    await this.$lfWriteToT55xx(Cmd.IOPROX_WRITE_TO_T55XX, LfIoProx.toBuf(tag), newKey, oldKeys) // cmd = 3011
  }

  /**
   * Decode the 8 bytes Raw Frame of ioProx tag.
   * @param raw - The 8 bytes Raw Frame of ioProx tag.
   * @returns The decoded ioProx tag.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const tag = await ultra.cmdIoProxDecodeRaw(Buffer.from('007840603059cf3f', 'hex'))
   *   console.log({ ...tag, raw: tag.raw.toString('hex') })
   * })(vm.ultra)
   * ```
   */
  async cmdIoProxDecodeRaw (this: ChameleonUltra, raw: Buffer): Promise<IoProxTag> {
    bufIsLenOrFail(raw, 8, 'raw')
    const cmd = Cmd.IOPROX_DECODE_RAW // cmd = 3012
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: raw })
    return LfIoProx.fromCmd3010((await readResp()).data)
  }

  /**
   * Compose the ioProx tag from version, facility code and card number.
   * @param tag - The ioProx tag without `raw`.
   * @returns The ioProx tag with generated `raw`.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const tag = await ultra.cmdIoProxComposeId({ ver: 1, fc: 2, cn: 3 })
   *   console.log({ ...tag, raw: tag.raw.toString('hex') })
   * })(vm.ultra)
   * ```
   */
  async cmdIoProxComposeId (this: ChameleonUltra, tag: Omit<IoProxTag, 'raw'>): Promise<IoProxTag> {
    const data = LfIoProx.toBuf(tag).subarray(0, 4) // ver, fc, cn
    const cmd = Cmd.IOPROX_COMPOSE_ID // cmd = 3013
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data })
    return LfIoProx.fromCmd3010((await readResp()).data)
  }

  /**
   * Set the ioProx emulated tag of actived slot.
   * @param tag - The 8 bytes Raw Frame (sent as is), or the ioProx Fields `{ ver, fc, cn }` to encode into one (`raw` is ignored). To clone bit-for-bit, pass the `raw` of the scanned tag.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Slot, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.slotChangeTagTypeAndActive(Slot.SLOT_1, null, TagType.ioProx)
   *   await ultra.cmdIoProxSetEmu({ ver: 1, fc: 2, cn: 3 })
   * })(vm.ultra)
   * ```
   */
  async cmdIoProxSetEmu (this: ChameleonUltra, tag: Buffer | Omit<IoProxTag, 'raw'>): Promise<void> {
    const data = LfIoProx.toBuf(tag)
    const cmd = Cmd.IOPROX_SET_EMU_ID // cmd = 5008
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data })
    await readResp()
  }

  /**
   * Get the ioProx emulated tag of actived slot.
   * @returns
   * - `ver`: The version of ioProx tag.
   * - `fc`: The facility code of ioProx tag.
   * - `cn`: The card number of ioProx tag.
   * - `raw`: The 8 bytes Raw Frame of ioProx tag.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Slot, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.slotChangeTagTypeAndActive(Slot.SLOT_1, null, TagType.ioProx)
   *   const tag = await ultra.cmdIoProxGetEmu()
   *   console.log({ ...tag, raw: tag.raw.toString('hex') })
   * })(vm.ultra)
   * ```
   */
  async cmdIoProxGetEmu (this: ChameleonUltra): Promise<IoProxTag> {
    const cmd = Cmd.IOPROX_GET_EMU_ID // cmd = 5009
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return LfIoProx.fromCmd3010((await readResp()).data)
  }
}
