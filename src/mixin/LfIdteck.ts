import { Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import { bufIsLenOrFail } from '../helper'
import { Cmd } from '../enums'
import { type IdteckTag } from '../types'
import { type ChameleonUltra } from '../ChameleonUltra'

/** Helpers of IDTECK tag. */
export class LfIdteck {
  static readonly #PREAMBLE = 0x4944544B

  static #checksum (lo3: number): number {
    return ((lo3 >>> 16) + (lo3 >>> 8) + lo3) & 0xFF
  }

  /**
   * Decode the 8 bytes Raw Frame of IDTECK tag.
   * @param raw - The 8 bytes Raw Frame.
   * @returns The Raw Frame and the card number, `cn` is omitted if the preamble or checksum is invalid.
   */
  static fromRaw (raw: Buffer): IdteckTag {
    bufIsLenOrFail(raw, 8, 'raw')
    const payload = raw.readUInt32BE(4)
    const lo3 = payload & 0xFFFFFF
    if (raw.readUInt32BE(0) !== LfIdteck.#PREAMBLE || (payload >>> 24) !== LfIdteck.#checksum(lo3)) return { raw }
    const cn = ((lo3 >>> 16) & 0xFF) | (((lo3 >>> 8) & 0xFF) << 8) | ((lo3 & 0xFF) << 16)
    return { raw, cn }
  }

  /**
   * Encode IDTECK tag to the 8 bytes Raw Frame.
   * @param tag - The 8 bytes Raw Frame (returned as is), or `{ cn }` with 24 bits card number.
   * @returns The 8 bytes Raw Frame.
   */
  static toRaw (tag: Buffer | Required<Omit<IdteckTag, 'raw'>>): Buffer {
    if (Buffer.isBuffer(tag)) {
      bufIsLenOrFail(tag, 8, 'tag')
      return tag
    }
    const cn = (tag as Partial<IdteckTag>)?.cn as number
    if (!_.isSafeInteger(cn)) throw new TypeError('tag must be a Buffer or { cn }.')
    if (cn < 0 || cn > 0xFFFFFF) throw new RangeError('Card Number must between 0 and 16777215')
    const reversed = ((cn & 0xFF) << 16) | (((cn >>> 8) & 0xFF) << 8) | ((cn >>> 16) & 0xFF)
    return Buffer.pack('!II', LfIdteck.#PREAMBLE, ((LfIdteck.#checksum(reversed) << 24) | reversed) >>> 0)
  }
}

/** @hidden */
export class LfIdteckMixin {
  /**
   * Write IDTECK tag to t55xx tag.
   * @param tag - The 8 bytes Raw Frame (sent as is), or `{ cn }` with 24 bits card number.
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
   *   await ultra.cmdIdteckWriteToT55xx({ cn: 12345 }, newKey, oldKeys)
   * })(vm.ultra)
   * ```
   */
  async cmdIdteckWriteToT55xx (this: ChameleonUltra, tag: Buffer | Required<Omit<IdteckTag, 'raw'>>, newKey: Buffer, oldKeys: Buffer[]): Promise<void> {
    await this.$lfWriteToT55xx(Cmd.IDTECK_WRITE_TO_T55XX, LfIdteck.toRaw(tag), newKey, oldKeys) // cmd = 3018
  }

  /**
   * Set the IDTECK emulated tag of actived slot.
   * @param tag - The 8 bytes Raw Frame (sent as is), or `{ cn }` with 24 bits card number.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Slot, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.slotChangeTagTypeAndActive(Slot.SLOT_1, null, TagType.IDTECK)
   *   await ultra.cmdIdteckSetEmu({ cn: 12345 })
   * })(vm.ultra)
   * ```
   */
  async cmdIdteckSetEmu (this: ChameleonUltra, tag: Buffer | Required<Omit<IdteckTag, 'raw'>>): Promise<void> {
    const data = LfIdteck.toRaw(tag)
    const cmd = Cmd.IDTECK_SET_EMU_ID // cmd = 5012
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data })
    await readResp()
  }

  /**
   * Get the IDTECK emulated tag of actived slot.
   * @returns
   * - `raw`: The 8 bytes Raw Frame of IDTECK tag.
   * - `cn`: The 24 bits card number, `undefined` if preamble or checksum is invalid.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Slot, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.slotChangeTagTypeAndActive(Slot.SLOT_1, null, TagType.IDTECK)
   *   const tag = await ultra.cmdIdteckGetEmu()
   *   console.log({ raw: tag.raw.toString('hex'), cn: tag.cn })
   * })(vm.ultra)
   * ```
   */
  async cmdIdteckGetEmu (this: ChameleonUltra): Promise<IdteckTag> {
    const cmd = Cmd.IDTECK_GET_EMU_ID // cmd = 5013
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return LfIdteck.fromRaw((await readResp()).data)
  }
}
