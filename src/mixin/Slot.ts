import { Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import {
  Cmd,
  FreqType,
  type Slot,
  TagType,
  UltraResCode,
  isSlot,
  isTagType,
  isValidFreqType,
} from '../enums'
import { bufIsLenOrFail, bufUnpackToClass } from '../helper'
import { type PartialRecord } from '../types'
import { type ChameleonUltra } from '../ChameleonUltra'

export class SlotInfo {
  hfTagType: TagType
  lfTagType: TagType

  constructor (hf: TagType, lf: TagType) {
    this.hfTagType = hf
    this.lfTagType = lf
  }

  static fromCmd1019 (buf: Buffer): SlotInfo[] {
    bufIsLenOrFail(buf, 32, 'buf')
    return _.map(buf.chunk(4), chunk => bufUnpackToClass(chunk, '!HH', SlotInfo))
  }
}

export class SlotFreqIsEnable {
  hf: boolean
  lf: boolean

  constructor (hf: boolean, lf: boolean) {
    ;[this.hf, this.lf] = _.map([hf, lf], Boolean)
  }

  static fromCmd1023 (buf: Buffer): SlotFreqIsEnable[] {
    bufIsLenOrFail(buf, 16, 'buf')
    return _.map(buf.chunk(2), chunk => bufUnpackToClass(chunk, '!??', SlotFreqIsEnable))
  }
}

/** @hidden */
export class SlotMixin {
  /**
   * Change the active emulation tag slot of device.
   * @param slot - The slot to be active.
   * @group Slot
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Slot } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdSlotSetActive(Slot.SLOT_1)
   * })(vm.ultra)
   * ```
   */
  async cmdSlotSetActive (this: ChameleonUltra, slot: Slot): Promise<void> {
    if (!isSlot(slot)) throw new TypeError('Invalid slot')
    const cmd = Cmd.SET_ACTIVE_SLOT // cmd = 1003
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!B', slot) })
    await readResp()
  }

  /**
   * Change the emulation tag type of specified slot.
   * @param slot - The slot to be set.
   * @param tagType - The tag type to be set.
   * @group Slot
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Slot, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdSlotChangeTagType(Slot.SLOT_1, TagType.MIFARE_1024)
   * })(vm.ultra)
   * ```
   */
  async cmdSlotChangeTagType (this: ChameleonUltra, slot: Slot, tagType: TagType): Promise<void> {
    if (!isSlot(slot)) throw new TypeError('Invalid slot')
    if (!isTagType(tagType)) throw new TypeError('Invalid tagType')
    const cmd = Cmd.SET_SLOT_TAG_TYPE // cmd = 1004
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!BH', slot, tagType) })
    await readResp()
  }

  /**
   * Reset the emulation tag data of specified tag type in specified slot to default values.
   * @param slot - The slot to be reset.
   * @param tagType - The tag type to be reset.
   * @group Slot
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Slot, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdSlotResetTagType(Slot.SLOT_1, TagType.MIFARE_1024)
   * })(vm.ultra)
   * ```
   */
  async cmdSlotResetTagType (this: ChameleonUltra, slot: Slot, tagType: TagType): Promise<void> {
    if (!isSlot(slot)) throw new TypeError('Invalid slot')
    if (!isTagType(tagType)) throw new TypeError('Invalid tagType')
    const cmd = Cmd.SET_SLOT_DATA_DEFAULT // cmd = 1005
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!BH', slot, tagType) })
    await readResp()
  }

  /**
   * Enable or disable the specified slot.
   * @param slot - The slot to be enable/disable.
   * @param enable - `true` to enable the slot, `false` to disable the slot.
   * @group Slot
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { FreqType, Slot } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdSlotSetEnable(Slot.SLOT_1, FreqType.HF, true)
   * })(vm.ultra)
   * ```
   */
  async cmdSlotSetEnable (this: ChameleonUltra, slot: Slot, freq: FreqType, enable: boolean | number): Promise<void> {
    if (!isSlot(slot)) throw new TypeError('Invalid slot')
    if (!isValidFreqType(freq)) throw new TypeError('Invalid freq')
    if (_.isNil(enable)) throw new TypeError('enable is required')
    const cmd = Cmd.SET_SLOT_ENABLE // cmd = 1006
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!BB?', slot, freq, enable) })
    await readResp()
  }

  /**
   * Helper function to change slot to tagType, reset to default tagType data, enable slot, save settings and set active slot.
   * @param slot - The target slot.
   * @param hfTagType - The hf tagType to be change. If `null`, the hf of slot will be skip.
   * @param lfTagType - The lf tagType to be change. If `null`, the lf of slot will be skip.
   * @group Slot
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Slot, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.slotChangeTagTypeAndActive(Slot.SLOT_1, TagType.MIFARE_1024, TagType.EM410X)
   * })(vm.ultra)
   * ```
   */
  async slotChangeTagTypeAndActive (this: ChameleonUltra, slot: Slot, hfTagType?: TagType | null, lfTagType?: TagType | null): Promise<void> {
    if (!isSlot(slot)) throw new TypeError('Invalid slot')

    if (!_.isNil(hfTagType)) {
      if (!isTagType(hfTagType) || hfTagType <= TagType.LF_END) throw new TypeError(`Invalid hfTagType = ${hfTagType}`)
      await this.cmdSlotChangeTagType(slot, hfTagType)
      await this.cmdSlotResetTagType(slot, hfTagType)
      await this.cmdSlotSetEnable(slot, FreqType.HF, true)
    }

    if (!_.isNil(lfTagType)) {
      if (!isTagType(lfTagType) || lfTagType > TagType.LF_END) throw new TypeError(`Invalid lfTagType = ${lfTagType}`)
      await this.cmdSlotChangeTagType(slot, lfTagType)
      await this.cmdSlotResetTagType(slot, lfTagType)
      await this.cmdSlotSetEnable(slot, FreqType.LF, true)
    }

    await this.cmdSlotSaveSettings()
    await this.cmdSlotSetActive(slot)
  }

  /**
   * Set the nickname of specified freq type in specified slot.
   * @param slot - The slot to be set.
   * @param freq - The freq type to be set.
   * @param name - The name to be set. The `byteLength` of name should between `1` and `32`.
   * @group Slot
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Slot, FreqType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdSlotSetFreqName(Slot.SLOT_1, FreqType.HF, 'My Tag')
   * })(vm.ultra)
   * ```
   */
  async cmdSlotSetFreqName (this: ChameleonUltra, slot: Slot, freq: FreqType, name: string): Promise<void> {
    if (!isSlot(slot)) throw new TypeError('Invalid slot')
    if (!isValidFreqType(freq)) throw new TypeError('Invalid freq')
    if (!_.isString(name)) throw new TypeError('name should be a string')
    const buf1 = Buffer.from(name)
    if (!_.inRange(buf1.length, 1, 33)) throw new TypeError('byteLength of name should between 1 and 32')
    const cmd = Cmd.SET_SLOT_TAG_NICK // cmd = 1007
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack(`!BB${buf1.length}s`, slot, freq, buf1) })
    await readResp()
  }

  /**
   * Get the nickname of specified freq type in specified slot.
   * @param slot - The slot to be get.
   * @param freq - The freq type to be get.
   * @returns The nickname of specified freq type in specified slot.
   * @group Slot
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Slot, FreqType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const name = await ultra.cmdSlotGetFreqName(Slot.SLOT_1, FreqType.HF)
   *   console.log(name) // 'My Tag'
   * })(vm.ultra)
   * ```
   */
  async cmdSlotGetFreqName (this: ChameleonUltra, slot: Slot, freq: FreqType): Promise<string | undefined> {
    try {
      if (!isSlot(slot)) throw new TypeError('Invalid slot')
      if (!isValidFreqType(freq)) throw new TypeError('Invalid freq')
      const cmd = Cmd.GET_SLOT_TAG_NICK // cmd = 1008
      const readResp = await this.$createReadRespFn({ cmd })
      await this.$sendCmd({ cmd, data: Buffer.pack('!BB', slot, freq) })
      return (await readResp()).data.toString('utf8')
    } catch (err) {
      if (err.status === UltraResCode.FLASH_READ_FAIL) return // slot name is empty
      throw err
    }
  }

  /**
   * The SlotSettings, hf tag data and lf tag data will be written to persistent storage. But the slot nickname is not affected by this command.
   * @group Slot
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdMf1EmuWriteBlock(1, Buffer.alloc(16))
   *   await ultra.cmdSlotSaveSettings()
   * })(vm.ultra)
   * ```
   */
  async cmdSlotSaveSettings (this: ChameleonUltra): Promise<void> {
    const cmd = Cmd.SLOT_DATA_CONFIG_SAVE // cmd = 1009
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    await readResp()
  }

  /**
   * Get the active emulation tag slot of device.
   * @returns The active slot of device.
   * @group Slot
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Slot } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const slot = await ultra.cmdSlotGetActive()
   *   console.log(Slot[slot]) // 'SLOT_1'
   * })(vm.ultra)
   * ```
   */
  async cmdSlotGetActive (this: ChameleonUltra): Promise<Slot> {
    const cmd = Cmd.GET_ACTIVE_SLOT // cmd = 1018
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0]
  }

  /**
   * Get the slot info of all slots.
   * @returns The slot info of all slots.
   * @group Slot
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const slots = await ultra.cmdSlotGetInfo()
   *   console.log(JSON.stringify(slots))
   *   /**
   *    * [
   *    *   { "hfTagType": 1001, "lfTagType": 100 },
   *    *   { "hfTagType": 1001, "lfTagType": 0 },
   *    *   { "hfTagType": 0, "lfTagType": 100 },
   *    *   { "hfTagType": 0, "lfTagType": 0 },
   *    *   { "hfTagType": 0, "lfTagType": 0 },
   *    *   { "hfTagType": 0, "lfTagType": 0 },
   *    *   { "hfTagType": 0, "lfTagType": 0 },
   *    *   { "hfTagType": 0, "lfTagType": 0 }
   *    * ]
   *    *\/
   * })(vm.ultra)
   * ```
   */
  async cmdSlotGetInfo (this: ChameleonUltra): Promise<Array<{
    hfTagType: TagType
    lfTagType: TagType
  }>> {
    const cmd = Cmd.GET_SLOT_INFO // cmd = 1019
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return SlotInfo.fromCmd1019((await readResp()).data)
  }

  /**
   * Delete the nick name of the slot
   * @param slot - Slot number
   * @param freq - Frequency type
   * @returns `true` if success, `false` if slot name is empty.
   * @group Slot
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Slot, FreqType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   console.log(await ultra.cmdSlotDeleteFreqName(Slot.SLOT_1, FreqType.HF)) // true
   * })(vm.ultra)
   * ```
   */
  async cmdSlotDeleteFreqName (this: ChameleonUltra, slot: Slot, freq: FreqType): Promise<boolean> {
    try {
      if (!isSlot(slot)) throw new TypeError('Invalid slot')
      if (!isValidFreqType(freq)) throw new TypeError('Invalid freq')
      const cmd = Cmd.DELETE_SLOT_TAG_NICK // cmd = 1021
      const readResp = await this.$createReadRespFn({ cmd })
      await this.$sendCmd({ cmd, data: Buffer.pack('!BB', slot, freq) })
      await readResp()
      return true
    } catch (err) {
      if (err.status === UltraResCode.FLASH_WRITE_FAIL) return false // slot name is empty
      throw err
    }
  }

  /**
   * Get enabled slots.
   * @returns Enabled slots.
   * @group Slot
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const enabledSlots = await ultra.cmdSlotGetIsEnable()
   *   console.log(JSON.stringify(enabledSlots))
   *   // [
   *   //   { "hf": true, "lf": true },
   *   //   { "hf": true, "lf": false },
   *   //   { "hf": false, "lf": true },
   *   //   { "hf": false, "lf": false },
   *   //   { "hf": false, "lf": false },
   *   //   { "hf": false, "lf": false },
   *   //   { "hf": false, "lf": false },
   *   //   { "hf": true, "lf": false }
   *   // ]
   * })(vm.ultra)
   * ```
   */
  async cmdSlotGetIsEnable (this: ChameleonUltra): Promise<Array<{
    hf: boolean
    lf: boolean
  }>> {
    const cmd = Cmd.GET_ENABLED_SLOTS // cmd = 1023
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return SlotFreqIsEnable.fromCmd1023((await readResp()).data)
  }

  /**
   * Delete the emulation tag data of specified freq type in specified slot.
   * @param slot - The slot to be deleted.
   * @param freq - The freq type of slot.
   * @group Slot
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Slot, FreqType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdSlotDeleteFreqType(Slot.SLOT_1, FreqType.HF)
   * })(vm.ultra)
   * ```
   */
  async cmdSlotDeleteFreqType (this: ChameleonUltra, slot: Slot, freq: FreqType): Promise<void> {
    if (!isSlot(slot)) throw new TypeError('Invalid slot')
    if (!isValidFreqType(freq)) throw new TypeError('Invalid freq')
    const cmd = Cmd.DELETE_SLOT_SENSE_TYPE // cmd = 1024
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!BB', slot, freq) })
    await readResp()
  }

  /**
   * Retrieves the nicknames for all frequency types (HF and LF) across all slots.
   * @group Slot
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Slot, FreqType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const resp = await ultra.cmdSlotGetFreqNames()
   *   console.log(resp[Slot.SLOT_1][FreqType.HF]) // 'My Tag'
   * })(vm.ultra)
   * ```
   */
  async cmdSlotGetFreqNames (this: ChameleonUltra): Promise<Array<Record<FreqType.HF | FreqType.LF, string | undefined>>> {
    const cmd = Cmd.GET_ALL_SLOT_NICKS // cmd = 1038
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    let data = (await readResp())?.data
    const resp: any[] = []
    for (let slot = 0; slot < 8; slot++) {
      const freqNames: PartialRecord<FreqType.HF | FreqType.LF, string> = {}
      for (const freq of [FreqType.HF, FreqType.LF] as const) {
        let name: string | undefined
        if (data.length >= 1) {
          if (data[0] > 0) name = data.subarray(1, 1 + data[0]).toString('utf8')
          data = data.subarray(1 + data[0])
        }
        freqNames[freq] = name
      }
      resp.push(freqNames)
    }
    return resp
  }
}
