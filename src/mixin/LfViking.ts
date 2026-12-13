import { Buffer } from '@taichunmin/buffer'
import { bufIsLenOrFail } from '../helper'
import { Cmd, DeviceMode } from '../enums'
import { type ChameleonUltra } from '../ChameleonUltra'

/** @hidden */
export class LfVikingMixin {
  /**
   * Scan ID of Viking tags.
   * @returns The Viking tag ID be scanned.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const tagId = await ultra.cmdVikingScan()
   *   console.log(tagId.toString('hex')) // 'deadbeef'
   * })(vm.ultra)
   * ```
   */
  async cmdVikingScan (this: ChameleonUltra): Promise<Buffer> {
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.VIKING_SCAN // cmd = 3004
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data
  }

  /**
   * Write id of viking tag to t55xx tag.
   * @param id - The id of viking tag.
   * @param newKey - The new key of t55xx tag.
   * @param oldKeys - The keys to be checked.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const id = Buffer.from('deadbeef', 'hex')
   *   // https://github.com/RfidResearchGroup/proxmark3/blob/master/client/dictionaries/t55xx_default_pwds.dic
   *   const newKey = Buffer.from('20206666', 'hex')
   *   const oldKeys = Buffer.from('5124364819920427', 'hex').chunk(4)
   *   await ultra.cmdVikingWriteToT55xx(id, newKey, oldKeys)
   * })(vm.ultra)
   * ```
   */
  async cmdVikingWriteToT55xx (this: ChameleonUltra, id: Buffer, newKey: Buffer, oldKeys: Buffer[]): Promise<void> {
    bufIsLenOrFail(id, 4, 'id')
    await this.$lfWriteToT55xx(Cmd.VIKING_WRITE_TO_T55XX, id, newKey, oldKeys) // cmd = 3005
  }

  /**
   * Set the viking id of actived slot.
   * @param id - The viking id of actived slot.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer, Slot, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.slotChangeTagTypeAndActive(Slot.SLOT_1, null, TagType.Viking)
   *   await ultra.cmdVikingSetEmuId(Buffer.from('deadbeef', 'hex'))
   * })(vm.ultra)
   * ```
   */
  async cmdVikingSetEmuId (this: ChameleonUltra, id: Buffer): Promise<void> {
    bufIsLenOrFail(id, 4, 'id')
    const cmd = Cmd.VIKING_SET_EMU_ID // cmd = 5004
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: id })
    await readResp()
  }

  /**
   * Get the viking id of actived slot.
   * @returns The viking id of actived slot.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Slot, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.slotChangeTagTypeAndActive(Slot.SLOT_1, null, TagType.Viking)
   *   const id = await ultra.cmdVikingGetEmuId()
   *   console.log(id.toString('hex')) // 'deadbeef'
   * })(vm.ultra)
   * ```
   */
  async cmdVikingGetEmuId (this: ChameleonUltra): Promise<Buffer> {
    const cmd = Cmd.VIKING_GET_EMU_ID // cmd = 5005
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data
  }
}
