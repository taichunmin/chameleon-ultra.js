import { Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import { bufIsLenOrFail } from '../helper'
import { Cmd, DeviceMode } from '../enums'
import { type PacTag } from '../types'
import { type ChameleonUltra } from '../ChameleonUltra'

/** Helpers of PAC/Stanley tag. */
export class LfPac {
  /**
   * Decode the 8 bytes Tag ID of PAC/Stanley tag.
   * @param id - The 8 bytes Tag ID of PAC/Stanley tag.
   * @returns The Tag ID and the card number.
   */
  static fromId (id: Buffer): PacTag {
    bufIsLenOrFail(id, 8, 'id')
    return { id, cn: id.toString('latin1') }
  }

  /**
   * Encode PAC/Stanley tag to the 8 bytes Tag ID.
   * @param tag - The 8 bytes Tag ID, or `{ cn }` with 8 ASCII characters card number.
   * @returns The 8 bytes Tag ID.
   */
  static toId (tag: Buffer | Omit<PacTag, 'id'>): Buffer {
    let id: Buffer
    if (Buffer.isBuffer(tag)) id = tag
    else if (_.isString((tag as Partial<PacTag>)?.cn)) id = Buffer.from(tag.cn, 'utf8') // non-ASCII chars become bytes > 0x7F
    else throw new TypeError('tag must be a Buffer or { cn }.')
    if (_.some(id, b => b > 0x7F)) throw new TypeError('tag must be 7-bit ASCII.')
    bufIsLenOrFail(id, 8, 'tag')
    return id
  }
}

/** @hidden */
export class LfPacMixin {
  /**
   * Scan PAC/Stanley tag.
   * @returns
   * - `id`: The 8 bytes Tag ID of PAC/Stanley tag.
   * - `cn`: The 8 ASCII characters card number.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const tag = await ultra.cmdPacScan()
   *   console.log(tag.cn) // 'CARD0001'
   * })(vm.ultra)
   * ```
   */
  async cmdPacScan (this: ChameleonUltra): Promise<PacTag> {
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.PAC_SCAN // cmd = 3014
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return LfPac.fromId((await readResp()).data)
  }

  /**
   * Write PAC/Stanley tag to t55xx tag.
   * @param tag - The 8 bytes Tag ID, or `{ cn }` with 8 ASCII characters card number.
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
   *   await ultra.cmdPacWriteToT55xx({ cn: 'CARD0001' }, newKey, oldKeys)
   * })(vm.ultra)
   * ```
   */
  async cmdPacWriteToT55xx (this: ChameleonUltra, tag: Buffer | Omit<PacTag, 'id'>, newKey: Buffer, oldKeys: Buffer[]): Promise<void> {
    await this.$lfWriteToT55xx(Cmd.PAC_WRITE_TO_T55XX, LfPac.toId(tag), newKey, oldKeys) // cmd = 3015
  }

  /**
   * Set the PAC/Stanley emulated tag of actived slot.
   * @param tag - The 8 bytes Tag ID, or `{ cn }` with 8 ASCII characters card number.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Slot, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.slotChangeTagTypeAndActive(Slot.SLOT_1, null, TagType.PAC)
   *   await ultra.cmdPacSetEmu({ cn: 'CARD0001' })
   * })(vm.ultra)
   * ```
   */
  async cmdPacSetEmu (this: ChameleonUltra, tag: Buffer | Omit<PacTag, 'id'>): Promise<void> {
    const data = LfPac.toId(tag)
    const cmd = Cmd.PAC_SET_EMU_ID // cmd = 5006
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data })
    await readResp()
  }

  /**
   * Get the PAC/Stanley emulated tag of actived slot.
   * @returns
   * - `id`: The 8 bytes Tag ID of PAC/Stanley tag.
   * - `cn`: The 8 ASCII characters card number.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Slot, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.slotChangeTagTypeAndActive(Slot.SLOT_1, null, TagType.PAC)
   *   const tag = await ultra.cmdPacGetEmu()
   *   console.log(tag.cn) // 'CARD0001'
   * })(vm.ultra)
   * ```
   */
  async cmdPacGetEmu (this: ChameleonUltra): Promise<PacTag> {
    const cmd = Cmd.PAC_GET_EMU_ID // cmd = 5007
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return LfPac.fromId((await readResp()).data)
  }
}
