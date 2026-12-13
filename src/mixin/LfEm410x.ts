import { Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import { bufIsLenOrFail } from '../helper'
import {
  Cmd,
  DeviceMode,
  TagType,
  TagTypeLfIdLen,
} from '../enums'
import { type ChameleonUltra } from '../ChameleonUltra'

/** @hidden */
export class LfEm410xMixin {
  /**
   * Scan em410x tag and read tag id
   * @returns The id of em410x tag.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const tag = await ultra.cmdEm410xScan()
   *   console.log({ tagType: TagType[tag.tagType], id: tag.id.toString('hex') }) // 'deadbeef88'
   * })(vm.ultra)
   * ```
   */
  async cmdEm410xScan (this: ChameleonUltra): Promise<{ tagType: TagType, id: Buffer }> {
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.EM410X_SCAN // cmd = 3000
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    const data = (await readResp()).data
    if (data.length === 5) return { tagType: TagType.EM410X_64, id: data }
    const tagType = data.readUint16BE(0)
    const lfIdLen = TagTypeLfIdLen.get(tagType)
    if (_.isNil(lfIdLen)) throw new Error(`lfIdLen not defined, tagType = ${TagType[tagType]}`)
    return {
      tagType,
      id: data.subarray(2).subarray(0, lfIdLen),
    }
  }

  /**
   * Write id of em410x tag to t55xx tag.
   * @param id - The 5 bytes id of em410x tag.
   * @param newKey - The new key of t55xx tag.
   * @param oldKeys - The keys to be checked.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const id = Buffer.from('deadbeef88', 'hex')
   *   // https://github.com/RfidResearchGroup/proxmark3/blob/master/client/dictionaries/t55xx_default_pwds.dic
   *   const newKey = Buffer.from('20206666', 'hex')
   *   const oldKeys = Buffer.from('5124364819920427', 'hex').chunk(4)
   *   await ultra.cmdEm410xWriteToT55xx(id, newKey, oldKeys)
   * })(vm.ultra)
   * ```
   */
  async cmdEm410xWriteToT55xx (this: ChameleonUltra, id: Buffer, newKey: Buffer, oldKeys: Buffer[]): Promise<void> {
    bufIsLenOrFail(id, 5, 'id')
    await this.$lfWriteToT55xx(Cmd.EM410X_WRITE_TO_T55XX, id, newKey, oldKeys) // cmd = 3001
  }

  /**
   * Write id of em410x electra tag to t55xx tag.
   * @param id - The 13 bytes id of em410x electra tag.
   * @param newKey - The new key of t55xx tag.
   * @param oldKeys - The keys to be checked.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const id = Buffer.from('000102030405060708090a0b0c', 'hex')
   *   // https://github.com/RfidResearchGroup/proxmark3/blob/master/client/dictionaries/t55xx_default_pwds.dic
   *   const newKey = Buffer.from('20206666', 'hex')
   *   const oldKeys = Buffer.from('5124364819920427', 'hex').chunk(4)
   *   await ultra.cmdEm410xElectraWriteToT55xx(id, newKey, oldKeys)
   * })(vm.ultra)
   * ```
   */
  async cmdEm410xElectraWriteToT55xx (this: ChameleonUltra, id: Buffer, newKey: Buffer, oldKeys: Buffer[]): Promise<void> {
    bufIsLenOrFail(id, 13, 'id')
    await this.$lfWriteToT55xx(Cmd.EM410X_ELECTRA_WRITE_TO_T55XX, id, newKey, oldKeys) // cmd = 3006
  }

  /**
   * Set the em410x id of actived slot. The size of id depends on the em410x tag type.
   * - 5 bytes for EM410x
   * - 13 bytes for EM410X ELECTRA
   * @param id - The em410x id of actived slot.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer, Slot, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.slotChangeTagTypeAndActive(Slot.SLOT_1, null, TagType.EM410X)
   *   await ultra.cmdEm410xSetEmuId(Buffer.from('deadbeef88', 'hex'))
   * })(vm.ultra)
   * ```
   */
  async cmdEm410xSetEmuId (this: ChameleonUltra, id: Buffer): Promise<void> {
    bufIsLenOrFail(id, [5, 13], 'id')
    const cmd = Cmd.EM410X_SET_EMU_ID // cmd = 5000
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: id })
    await readResp()
  }

  /**
   * Get the em410x id of actived slot.
   * @returns The em410x id of actived slot.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Slot, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.slotChangeTagTypeAndActive(Slot.SLOT_1, null, TagType.EM410X)
   *   const id = await ultra.cmdEm410xGetEmuId()
   *   console.log(id.toString('hex')) // 'deadbeef88'
   * })(vm.ultra)
   * ```
   */
  async cmdEm410xGetEmuId (this: ChameleonUltra): Promise<Buffer> {
    const cmd = Cmd.EM410X_GET_EMU_ID // cmd = 5001
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    const data = (await readResp()).data

    // Format 1: id
    // Format 2: tagType + id
    let isFormat2 = true
    isFormat2 &&= data.length >= 2
    const tagType = data.readUint16BE(0)
    isFormat2 &&= _.includes([
      TagType.EM410X,
      TagType.EM410X_ELECTRA,
    ], tagType)
    const idLen = TagTypeLfIdLen.get(tagType) ?? 0
    isFormat2 &&= data.length === idLen + 2

    return isFormat2 ? data.subarray(2) : data
  }
}
