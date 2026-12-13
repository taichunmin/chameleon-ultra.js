import { Buffer } from '@taichunmin/buffer'
import { bufIsLenOrFail } from '../helper'
import { Cmd, DeviceMode } from '../enums'
import { type JablotronTag } from '../types'
import { type ChameleonUltra } from '../ChameleonUltra'

/** Helpers of Jablotron tag. */
export class LfJablotron {
  /**
   * Decode the 5 bytes Tag ID of Jablotron tag. Nibbles above 9 are not rejected, same as Proxmark3 `getJablontronCardId`.
   * @param id - The 5 bytes Tag ID of Jablotron tag.
   * @returns The Tag ID and the card number.
   */
  static fromId (id: Buffer): JablotronTag {
    bufIsLenOrFail(id, 5, 'id')
    let cn = 0
    for (const b of id) cn = cn * 100 + (b >>> 4) * 10 + (b & 0xF)
    return { id, cn }
  }

  /**
   * Assert that the Tag ID of Jablotron is valid.
   * @param id - The 5 bytes Tag ID (first byte `0x00` ~ `0x7F`).
   */
  static idOrFail (id: Buffer): void {
    bufIsLenOrFail(id, 5, 'id')
    if (id[0] > 0x7F) throw new RangeError('The first bit of id must be 0') // required by the firmware decoder
  }
}

/** @hidden */
export class LfJablotronMixin {
  /**
   * Scan Jablotron tag.
   * @returns
   * - `id`: The 5 bytes Tag ID of Jablotron tag, without preamble and checksum.
   * - `cn`: The card number decoded from `id`, can not be encoded back to `id`.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const tag = await ultra.cmdJablotronScan()
   *   console.log({ id: tag.id.toString('hex'), cn: tag.cn }) // { id: '0000112233', cn: 112233 }
   * })(vm.ultra)
   * ```
   */
  async cmdJablotronScan (this: ChameleonUltra): Promise<JablotronTag> {
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.JABLOTRON_SCAN // cmd = 3019
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return LfJablotron.fromId((await readResp()).data)
  }

  /**
   * Write Jablotron tag to t55xx tag.
   * @param id - The 5 bytes Tag ID (first byte `0x00` ~ `0x7F`), without preamble and checksum.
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
   *   await ultra.cmdJablotronWriteToT55xx(Buffer.from('0000112233', 'hex'), newKey, oldKeys)
   * })(vm.ultra)
   * ```
   */
  async cmdJablotronWriteToT55xx (this: ChameleonUltra, id: Buffer, newKey: Buffer, oldKeys: Buffer[]): Promise<void> {
    LfJablotron.idOrFail(id)
    await this.$lfWriteToT55xx(Cmd.JABLOTRON_WRITE_TO_T55XX, id, newKey, oldKeys) // cmd = 3020
  }

  /**
   * Set the Jablotron emulated tag of actived slot.
   * @param id - The 5 bytes Tag ID (first byte `0x00` ~ `0x7F`), without preamble and checksum.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer, Slot, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.slotChangeTagTypeAndActive(Slot.SLOT_1, null, TagType.Jablotron)
   *   await ultra.cmdJablotronSetEmu(Buffer.from('0000112233', 'hex'))
   * })(vm.ultra)
   * ```
   */
  async cmdJablotronSetEmu (this: ChameleonUltra, id: Buffer): Promise<void> {
    LfJablotron.idOrFail(id)
    const cmd = Cmd.JABLOTRON_SET_EMU_ID // cmd = 5010
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: id })
    await readResp()
  }

  /**
   * Get the Jablotron emulated tag of actived slot.
   * @returns
   * - `id`: The 5 bytes Tag ID of Jablotron tag, without preamble and checksum.
   * - `cn`: The card number decoded from `id`, can not be encoded back to `id`.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Slot, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.slotChangeTagTypeAndActive(Slot.SLOT_1, null, TagType.Jablotron)
   *   const tag = await ultra.cmdJablotronGetEmu()
   *   console.log({ id: tag.id.toString('hex'), cn: tag.cn }) // { id: '0000112233', cn: 112233 }
   * })(vm.ultra)
   * ```
   */
  async cmdJablotronGetEmu (this: ChameleonUltra): Promise<JablotronTag> {
    const cmd = Cmd.JABLOTRON_GET_EMU_ID // cmd = 5011
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return LfJablotron.fromId((await readResp()).data)
  }
}
