import { Buffer } from '@taichunmin/buffer'
import crc16a from '@taichunmin/crc/crc16a'
import * as _ from 'lodash-es'
import { bufIsLenOrFail, bufUnpackToClass, toUpperHex } from '../helper'
import {
  Cmd,
  MfuCmd,
  type MfuEmuWriteMode,
  MfuVerToNxpMfuType,
  NxpMfuType,
  TagType,
  UltraResCode,
  isMfuEmuTagType,
  isMfuEmuWriteMode,
} from '../enums'
import { type ChameleonUltra } from '../ChameleonUltra'

function mfuCheckRespNakCrc16a (resp: Buffer): Buffer {
  const createErr = (status: UltraResCode, msg: string): Error => _.merge(new Error(msg), { status, data: { resp } })
  if (resp.length === 1 && resp[0] !== 0x0A) throw createErr(UltraResCode.HF_ERR_STAT, `received NAK 0x${toUpperHex(resp)}`)
  if (resp.length < 3) throw createErr(UltraResCode.HF_ERR_CRC, 'unexpected resp')
  const data = resp.subarray(0, -2)
  if (crc16a(data) !== resp.readUInt16LE(data.length)) throw createErr(UltraResCode.HF_ERR_CRC, 'invalid crc16a of resp')
  return data
}

export class MfuEmuSettings {
  detection: boolean
  uid: boolean
  write: MfuEmuWriteMode

  constructor (detection: boolean, uid: boolean, write: MfuEmuWriteMode) {
    this.detection = detection
    this.uid = uid
    this.write = write
  }

  static fromCmd4037 (buf: Buffer): MfuEmuSettings {
    bufIsLenOrFail(buf, 3, 'buf')
    return bufUnpackToClass(buf, '!2?B', MfuEmuSettings)
  }
}

/** @hidden */
export class MfuMixin {
  /**
   * Get the magic mode of actived slot.
   *
   * If the actived slot is in magic mode, all read and write protection is bypassed.
   *
   * - The UID (page 0-1) can be write.
   * - Static Lock Bytes (page 2) and Dynamic Lock Bytes can be write with any value.
   * - The Capability Container CC of NTAG (page 3) can be write with any value.
   * - PWD and PACK can be read.
   * - All other pages can be read/write without authentication.
   * - The counter of NTAG can be read without authentication.
   * @group Mifare Ultralight
   * @returns The magic mode of actived slot.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdMfuGetMagicMode()) // false
   * })(vm.ultra)
   * ```
   */
  async cmdMfuGetMagicMode (this: ChameleonUltra): Promise<boolean> {
    const cmd = Cmd.MF0_NTAG_GET_UID_MAGIC_MODE // cmd = 4019
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0] === 1
  }

  /**
   * Set the magic mode of actived slot.
   *
   * If the actived slot is in magic mode, all read and write protection is bypassed.
   *
   * - The UID (page 0-1) can be write.
   * - Static Lock Bytes (page 2) and Dynamic Lock Bytes can be write with any value.
   * - The Capability Container CC of NTAG (page 3) can be write with any value.
   * - PWD and PACK can be read.
   * - All other pages can be read/write without authentication.
   * - The counter of NTAG can be read without authentication.
   * @param enable - The magic mode of actived slot.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdMfuSetMagicMode(false)
   * })(vm.ultra)
   * ```
   */
  async cmdMfuSetMagicMode (this: ChameleonUltra, enable: boolean | number): Promise<void> {
    if (_.isNil(enable)) throw new TypeError('enable is required')
    const cmd = Cmd.MF0_NTAG_SET_UID_MAGIC_MODE // cmd = 4020
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!?', enable) })
    await readResp()
  }

  /**
   * Get the page data of actived slot.
   * @param offset - The start page of actived slot.
   * @param length - The count of pages to be get. Must satisfy: `1 <= length <= 128`.
   * @group Mifare Ultralight
   * @returns The page data of actived slot.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const data = await ultra.cmdMfuReadEmuPage(1)
   *   console.log(data.toString('hex')) // 'fa5c6480'
   * })(vm.ultra)
   * ```
   */
  async cmdMfuReadEmuPage (this: ChameleonUltra, offset: number = 0, length: number = 1): Promise<Buffer> {
    if (!_.inRange(length, 1, 129)) throw new TypeError('length must be in range [1, 128]')
    const cmd = Cmd.MF0_NTAG_READ_EMU_PAGE_DATA // cmd = 4021
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!BB', offset, length) })
    return (await readResp()).data
  }

  /**
   * Set the page data of actived slot.
   * @param offset - The start page of actived slot.
   * @param data - The data to be write. Length of data must be multiples of 4 and satisfy: `4 <= data.length <= 508`.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdMfuWriteEmuPage(1, Buffer.from('fa5c6480', 'hex'))
   * })(vm.ultra)
   * ```
   */
  async cmdMfuWriteEmuPage (this: ChameleonUltra, offset: number, data: Buffer): Promise<void> {
    if (!_.isSafeInteger(offset)) throw new TypeError('Invalid offset')
    if (!Buffer.isBuffer(data)) throw new TypeError('data must be a Buffer')
    if (!_.inRange(data.length, 4, 509)) throw new TypeError('data.length must be in range [4, 508]')
    const pageSize = Math.trunc(data.length / 4)
    if (data.length !== pageSize * 4) throw new TypeError('data.length must be multiples of 4')
    const cmd = Cmd.MF0_NTAG_WRITE_EMU_PAGE_DATA // cmd = 4022
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack(`!BB${data.length}s`, offset, pageSize, data) })
    await readResp()
  }

  /**
   * Get the version of actived slot. The version is used to retrieve information on the NTAG family, the product version, storage size and other product data required to identify the specific NTAG21x.
   * @group Mifare Ultralight
   * @returns The version of actived slot.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const data = await ultra.cmdMfuGetEmuVersion()
   *   console.log(data.toString('hex')) // '0004040201001103'
   * })(vm.ultra)
   * ```
   */
  async cmdMfuGetEmuVersion (this: ChameleonUltra): Promise<Buffer | undefined> {
    const cmd = Cmd.MF0_NTAG_GET_VERSION_DATA // cmd = 4023
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    const { data } = await readResp()
    return data.length > 0 ? data : undefined
  }

  /**
   * Set the version of actived slot. The version is used to retrieve information on the NTAG family, the product version, storage size and other product data required to identify the specific NTAG21x.
   * @param version - The version of actived slot.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdMfuSetEmuVersion(Buffer.from('0004040201001103', 'hex'))
   * })(vm.ultra)
   * ```
   */
  async cmdMfuSetEmuVersion (this: ChameleonUltra, version: Buffer): Promise<void> {
    bufIsLenOrFail(version, 8, 'version')
    const cmd = Cmd.MF0_NTAG_SET_VERSION_DATA // cmd = 4024
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: version })
    await readResp()
  }

  /**
   * Get the signature of actived slot. NTAG21x features a cryptographically supported originality check. The signature is used to verify with a certain confidence that the tag is using an IC manufactured by NXP Semiconductors. The signature digital is based on standard Elliptic Curve Cryptography (curve name secp128r1), according to the ECDSA algorithm.
   * @group Mifare Ultralight
   * @returns The signature of actived slot.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const data = await ultra.cmdMfuGetEmuSignature()
   *   console.log(data.toString('hex')) // '0000000000000000000000000000000000000000000000000000000000000000'
   * })(vm.ultra)
   * ```
   */
  async cmdMfuGetEmuSignature (this: ChameleonUltra): Promise<Buffer | undefined> {
    const cmd = Cmd.MF0_NTAG_GET_SIGNATURE_DATA // cmd = 4025
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    const { data } = await readResp()
    return data.length > 0 ? data : undefined
  }

  /**
   * Set the signature of actived slot. NTAG21x features a cryptographically supported originality check. The signature is used to verify with a certain confidence that the tag is using an IC manufactured by NXP Semiconductors. The signature digital is based on standard Elliptic Curve Cryptography (curve name secp128r1), according to the ECDSA algorithm.
   * @param signature - The signature. The signature must be a 32 bytes Buffer.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const signature = Buffer.from('0000000000000000000000000000000000000000000000000000000000000000', 'hex')
   *   await ultra.cmdMfuSetEmuSignature(signature)
   * })(vm.ultra)
   * ```
   */
  async cmdMfuSetEmuSignature (this: ChameleonUltra, signature: Buffer): Promise<void> {
    bufIsLenOrFail(signature, 32, 'signature')
    const cmd = Cmd.MF0_NTAG_SET_SIGNATURE_DATA // cmd = 4026
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: signature })
    await readResp()
  }

  /**
   * Read the counter and tearing of actived slot.
   *
   * NTAG21x features a NFC counter function. The NFC counter is enabled or disabled with the NFC_CNT_EN bit. This function enables NTAG21x to automatically increase the 24 bit counter value, triggered by the first valid READ or FAST_READ command after the NTAG21x tag is powered by an RF field.
   * @param addr - The address of the counter.
   * @group Mifare Ultralight
   * @returns
   * - counter: The counter of the specified address.
   * - tearing: The slot is in tearing mode or not.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdMfuGetEmuCounter(0))
   *   // { "counter": 0, "tearing": false }
   * })(vm.ultra)
   * ```
   */
  async cmdMfuGetEmuCounter (this: ChameleonUltra, addr: number): Promise<{ counter?: number, tearing?: boolean }> {
    if (!_.includes([0, 1, 2], addr)) throw new TypeError('Invalid addr')
    const cmd = Cmd.MF0_NTAG_GET_COUNTER_DATA // cmd = 4027
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!B', addr) })
    const { data } = await readResp()
    if (data.length !== 4) return { counter: undefined, tearing: undefined }
    const [counter, tearing] = [data.readUIntBE(0, 3), data[3] === 0x00]
    return { counter, tearing }
  }

  /**
   * Set the counter and reset tearing of actived slot.
   *
   * NTAG21x features a NFC counter function. The NFC counter is enabled or disabled with the NFC_CNT_EN bit. This function enables NTAG21x to automatically increase the 24 bit counter value, triggered by the first valid READ or FAST_READ command after the NTAG21x tag is powered by an RF field.
   * @param opts.addr - The address of the counter.
   * @param opts.counter - The counter to be write. The counter must be a 24-bit unsigned integer.
   * @param opts.resetTearing - `true` to reset tearing.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdMfuSetEmuCounter({ addr: 0, counter: 1 })
   *   console.log(await ultra.cmdMfuGetEmuCounter(0))
   *   // { "counter": 1, "tearing": false }
   * })(vm.ultra)
   * ```
   */
  async cmdMfuSetEmuCounter (this: ChameleonUltra, opts: {
    addr?: number
    counter?: number
    resetTearing?: boolean
  }): Promise<void> {
    const { addr = 2, counter = 0, resetTearing = false } = opts
    if (!_.includes([0, 1, 2], addr)) throw new TypeError('Invalid addr')
    if (!_.isSafeInteger(counter) || !_.inRange(counter, 0x1000000)) throw new TypeError('Invalid counter')
    const data = new Buffer(4)
    data[0] = (resetTearing ? 0x80 : 0x00) + addr
    data.writeUIntBE(counter, 1, 3)
    const cmd = Cmd.MF0_NTAG_SET_COUNTER_DATA // cmd = 4028
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data })
    await readResp()
  }

  /**
   * Reset the authentication failed counter of actived slot.
   * @group Mifare Ultralight
   * @returns The original value of the unsuccessful auth counter before reset.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdMfuResetEmuAuthFailedCounter()) // 0
   * })(vm.ultra)
   * ```
   */
  async cmdMfuResetEmuAuthFailedCounter (this: ChameleonUltra): Promise<number> {
    const cmd = Cmd.MF0_NTAG_RESET_AUTH_CNT // cmd = 4029
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0]
  }

  /**
   * Get the number of pages available in the actived slot.
   * @group Mifare Ultralight
   * @returns The number of pages available in the actived slot.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdMfuGetEmuPageSize()) // 135
   * })(vm.ultra)
   * ```
   */
  async cmdMfuGetEmuPageSize (this: ChameleonUltra): Promise<number> {
    const cmd = Cmd.MF0_NTAG_GET_PAGE_COUNT // cmd = 4030
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0]
  }

  /**
   * Get the emulator write mode in the actived slot.
   * @group Mifare Ultralight
   * @returns The emulator write mode in the actived slot.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { MfuEmuWriteMode } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   console.log(MfuEmuWriteMode[await ultra.cmdMfuGetEmuWriteMode()]) // 135
   * })(vm.ultra)
   * ```
   */
  async cmdMfuGetEmuWriteMode (this: ChameleonUltra): Promise<MfuEmuWriteMode> {
    const cmd = Cmd.MF0_NTAG_GET_WRITE_MODE // cmd = 4031
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0]
  }

  /**
   * Set the emulator write mode of actived slot.
   * @param mode - The emulator write mode of actived slot.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { MfuEmuWriteMode } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdMfuSetWriteMode(MfuEmuWriteMode.NORMAL)
   * })(vm.ultra)
   * ```
   */
  async cmdMfuSetWriteMode (this: ChameleonUltra, mode: MfuEmuWriteMode): Promise<void> {
    if (!isMfuEmuWriteMode(mode)) throw new TypeError('Invalid mode')
    const cmd = Cmd.MF0_NTAG_SET_WRITE_MODE // cmd = 4032
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!B', mode) })
    await readResp()
  }

  /**
   * Enable/disable the AUTH logger of NTAG emulator.
   * @param enable - `true` to enable the detection, `false` to disable the detection.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdMfuSetDetectionEnable(true)
   * })(vm.ultra)
   * ```
   */
  async cmdMfuSetDetectionEnable (this: ChameleonUltra, enable: boolean | number): Promise<void> {
    if (_.isNil(enable)) throw new TypeError('enable is required')
    const cmd = Cmd.MF0_NTAG_SET_DETECTION_ENABLE // cmd = 4033
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!?', enable) })
    await readResp()
  }

  /**
   * Get the AUTH log count of NTAG emulator.
   * @returns The count of AUTH logs.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdMfuGetDetectionCount()) // 0
   * })(vm.ultra)
   * ```
   */
  async cmdMfuGetDetectionCount (this: ChameleonUltra): Promise<number> {
    const cmd = Cmd.MF0_NTAG_GET_DETECTION_COUNT // cmd = 4034
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data.readUInt32BE()
  }

  /**
   * Get the AUTH log of NTAG emulator.
   * @param offset - The start log of detections to be get.
   * @returns The AUTH logs.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const pwds = await ultra.cmdMfuGetDetectionLogs(0)
   *   console.log(pwds[0]?.toString('hex')) // 'AA55AA55'
   * })(vm.ultra)
   * ```
   */
  async cmdMfuGetDetectionLogs (this: ChameleonUltra, offset: number = 0): Promise<Buffer[]> {
    if (!_.isSafeInteger(offset)) throw new TypeError('Invalid offset')
    const cmd = Cmd.MF0_NTAG_GET_DETECTION_LOG // cmd = 4035
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!I', offset) })
    return (await readResp()).data.chunk(4)
  }

  /**
   * Get the AUTH logger of NTAG emulator is enabled or not.
   * @returns `true` if the feature of mifare MFKey32 detections is enabled, otherwise return `false`.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdMfuGetDetectionEnable()) // false
   * })(vm.ultra)
   * ```
   */
  async cmdMfuGetDetectionEnable (this: ChameleonUltra): Promise<boolean> {
    const cmd = Cmd.MF0_NTAG_GET_DETECTION_ENABLE // cmd = 4036
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0] === 1
  }

  /**
   * Get configuration of NTAG emulator.
   * @returns The configuration of NTAG emulator.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdMfuGetEmuSettings())
   *   /*
   *   {
   *     "detection": false,
   *     "uid": true,
   *     "write": 0
   *   }
   *   *\/
   * })(vm.ultra)
   * ```
   */
  async cmdMfuGetEmuSettings (this: ChameleonUltra): Promise<{
    detection: boolean
    uid: boolean
    write: MfuEmuWriteMode
  }> {
    const cmd = Cmd.MF0_NTAG_GET_EMULATOR_CONFIG // cmd = 4037
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return MfuEmuSettings.fromCmd4037((await readResp()).data)
  }

  /**
   * A protected memory area can be accessed only after a successful password verification using the PWD_AUTH command. The AUTH0 configuration byte defines the protected area. It specifies the first page that the password mechanism protects. The level of protection can be configured using the PROT bit either for write protection or read/write protection. The PWD_AUTH command takes the password as parameter and, if successful, returns the password authentication acknowledge, PACK. By setting the AUTHLIM configuration bits to a value larger than 000b, the number of unsuccessful password verifications can be limited. Each unsuccessful authentication is then counted in a counter featuring anti-tearing support. After reaching the limit of unsuccessful attempts, the memory access specified in PROT, is no longer possible.
   * @param opts.autoSelect - `true` to enable auto-select, `false` to disable auto-select.
   * @param opts.keepRfField - `true` to keep RF field after auth, `false` to disable RF field.
   * @param opts.key - The password to be verified. The password must be a 4 bytes Buffer.
   * @group Mifare Ultralight
   * @returns The password authentication acknowledge, PACK
   */
  async mfuAuth (this: ChameleonUltra, opts: {
    autoSelect?: boolean
    keepRfField?: boolean
    key: Buffer
    timeout?: number
  }): Promise<Buffer> {
    try {
      const { autoSelect = true, keepRfField = true, key, timeout } = opts
      if (!Buffer.isBuffer(key)) throw new TypeError('key must be a Buffer')
      if (key.length === 16) throw new Error('auth Ultralight-C is not implemented')
      if (key.length !== 4) throw new Error('key must be a 4 bytes Buffer.')
      const resp = await this.cmdHf14aRaw({
        appendCrc: true,
        autoSelect,
        data: Buffer.pack(`!B${key.length}s`, MfuCmd.PWD_AUTH, key),
        keepRfField,
        waitResponse: true,
        timeout,
      })
      try {
        return mfuCheckRespNakCrc16a(resp)
      } catch (err) {
        const resp = err?.data?.resp
        if (resp.length === 1 && resp[0] === 0x04) err.status = UltraResCode.MF_ERR_AUTH
        throw err
      }
    } catch (err) {
      throw new Error(`Auth failed: ${err.message}`, { cause: err })
    }
  }

  /**
   * Read 4 pages (16 bytes) from Mifare Ultralight
   * @param opts.start - start page address
   * @param opts.key - The password to be verified. The password must be a 4 bytes Buffer.
   * @returns 4 pages (16 bytes)
   * @group Mifare Ultralight
   * @see [MF0ICU1 MIFARE Ultralight contactless single-ticket IC](https://www.nxp.com/docs/en/data-sheet/MF0ICU1.pdf#page=16)
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const data = await ultra.mfuReadPages({ start: 0 })
   *   console.log(data.toString('hex')) // '040dc445420d2981e7480000e1100600'
   * })(vm.ultra)
   * ```
   */
  async mfuReadPages (this: ChameleonUltra, opts: { key?: Buffer, start: number, timeout?: number }): Promise<Buffer> {
    const { key, start, timeout } = opts
    if (!_.isSafeInteger(start)) throw new TypeError('Invalid start')
    if (!_.isNil(key)) await this.mfuAuth({ keepRfField: true, key })
    return await this.cmdHf14aRaw({
      appendCrc: true,
      autoSelect: _.isNil(key),
      checkResponseCrc: true,
      data: Buffer.pack('!BB', MfuCmd.READ, start),
      timeout,
    })
  }

  /**
   * Read multiple pages from start to end. For example if the start address is 0x03 and the end address is 0x07 then pages 0x03, 0x04, 0x05, 0x06 and 0x07 are returned. If the addressed page is outside of accessible area, NTAG21x replies a NAK.
   * @param opts.start - start page address
   * @param opts.end - end page address
   * @param opts.key - The password to be verified. The password must be a 4 bytes Buffer.
   * @returns 4 pages (16 bytes)
   * @group Mifare Ultralight
   * @see [MF0ICU1 MIFARE Ultralight contactless single-ticket IC](https://www.nxp.com/docs/en/data-sheet/MF0ICU1.pdf#page=16)
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const data = await ultra.mfuFastReadPages({ start: 0, end: 3 })
   *   console.log(data.toString('hex')) // '047c79896cb62a8171480000e1103e00'
   * })(vm.ultra)
   * ```
   */
  async mfuFastReadPages (this: ChameleonUltra, opts: { key?: Buffer, start: number, end: number, timeout?: number }): Promise<Buffer> {
    const { end, key, start, timeout } = opts
    if (!_.isSafeInteger(start) || start < 0 || start > end) throw new TypeError('Invalid start')
    if (!_.isSafeInteger(end) || end < start || end > 0xFF) throw new TypeError('Invalid end')
    if (!_.isNil(key)) await this.mfuAuth({ keepRfField: true, key })
    return await this.cmdHf14aRaw({
      appendCrc: true,
      autoSelect: _.isNil(key),
      checkResponseCrc: true,
      data: Buffer.pack('!BBB', MfuCmd.FAST_READ, start, end),
      timeout,
    })
  }

  /**
   * Detect Mifare Ultralight tag and return the tag infomation.
   * @returns The tag infomation of detected tag.
   * @group Mifare Ultralight
   * @see [Proxmark3 `hf mfu info`](https://github.com/RfidResearchGroup/proxmark3/blob/4e0d4d3ad454285e62fc1a22c2ef3adda508ed01/client/src/cmdhfmfu.c#L2089)
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { NxpMfuTypeName } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const NxpMfuType = await ultra.mfuDetectTagType()
   *   console.log(`tagType = ${NxpMfuTypeName.get(NxpMfuType)}`)
   * })(vm.ultra)
   * ```
   */
  async mfuDetectTagType (this: ChameleonUltra): Promise<NxpMfuType> {
    const timeout = 500
    const tags = await this.cmdHf14aScan()
    if (tags.length > 1) throw new Error('More than one tag detected.')
    else if (tags.length === 0) throw new Error('Tag not found.')

    const tag = tags[0]
    if (!(tag.atqa.readUint16LE(0) === 0x0044 && tag.sak[0] === 0x00)) throw new Error(`Unknown tag: atqa = ${toUpperHex(tag.atqa.toReversed())}, sak = ${toUpperHex(tag.sak)}`)

    if (tag.uid[0] === 0x05) { // Infinition MY-D tests, Exam high nibble
      const nib = tag.uid[1] >>> 4
      if (nib === 1) return NxpMfuType.MY_D
      else if (nib === 2) return NxpMfuType.MY_D_NFC
      else if (nib === 3) return NxpMfuType.MY_D_MOVE
      else if (nib === 7) return NxpMfuType.MY_D_MOVE_LEAN
      else return NxpMfuType.UNKNOWN
    }

    // try GET_VERSION cmd
    // const ver1 = await this.mfuGetVersion({ timeout }).catch(err => { this.$emitErr(err) })
    const ver1 = await this.cmdHf14aRaw({
      appendCrc: true,
      autoSelect: true,
      data: Buffer.pack('!B', MfuCmd.GET_VERSION),
      timeout,
    }).catch(err => { this.$emitErr(err) })
    // console.log(`ver1 = ${ver1?.toString('hex')}`)

    if (Buffer.isBuffer(ver1)) {
      if (ver1.length === 10) {
        let tagType: NxpMfuType | undefined
        tagType = MfuVerToNxpMfuType.get(toUpperHex(ver1.subarray(0, 8)))
        if (!_.isNil(tagType)) return tagType
        tagType = MfuVerToNxpMfuType.get(toUpperHex(ver1.subarray(0, 7)))
        if (!_.isNil(tagType)) return tagType
        if (ver1[2] === 0x04) return NxpMfuType.NTAG
        if (ver1[2] === 0x03) return NxpMfuType.UL_EV1
      } else if (ver1.length === 1) return NxpMfuType.UL_C
      else if (ver1.length === 0) return NxpMfuType.UL
      else return NxpMfuType.UNKNOWN
    }

    // try TDES_AUTH cmd (should has resp if it is a Ultralight-C)
    const auth1 = await this.cmdHf14aRaw({
      appendCrc: true,
      autoSelect: true,
      data: Buffer.pack('!B', MfuCmd.TDES_AUTH),
      timeout,
    }).catch(err => { this.$emitErr(err) })
    // console.log(`auth1 = ${auth1?.toString('hex')}`)
    if (Buffer.isBuffer(auth1)) return NxpMfuType.UL_C

    // try read page 0x26 (should error if it is a Ultralight)
    const read1 = await this.mfuReadPages({ start: 0x26, timeout }).catch(err => { this.$emitErr(err) })
    // console.log(`read1 = ${read1?.toString('hex')}`)
    if ((read1?.length ?? 0) === 0) return NxpMfuType.UL

    // try read page 0x30 (should error if it is a ntag203)
    const read2 = await this.mfuReadPages({ start: 0x30, timeout }).catch(err => { this.$emitErr(err) })
    // console.log(`read2 = ${read2?.toString('hex')}`)
    if ((read2?.length ?? 0) === 0) return NxpMfuType.NTAG_203

    return NxpMfuType.UNKNOWN
  }

  /**
   * Read the dump of Mifare Ultralight tag.
   * @param opts.key - The key to read pages if tag is read protected.
   * @param opts.start - start page address
   * @param opts.end - end page address
   * @returns The dump of Mifare Ultralight tag.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const dump = await ultra.mfuReadDump()
   *   console.log(`Read ${dump.length} bytes.`) // Read 160 bytes.
   *   return dump
   * })(vm.ultra)
   * ```
   */
  async mfuReadDump (this: ChameleonUltra, opts: {
    key?: Buffer
    end?: number
    start?: number
  } = {}): Promise<Buffer> {
    const { key, end = 0x100, start = 0 } = opts
    const dump = new Buffer(4 * (end - start))
    let dumpOffset = 0
    try { // read until error
      while (dumpOffset < dump.length) {
        let buf1 = await this.mfuReadPages({ key, start: start + (dumpOffset / 4) })
        if (buf1.length === 0) break
        if (buf1.length > dump.length - dumpOffset) buf1 = buf1.subarray(0, dump.length - dumpOffset)
        dump.set(buf1, dumpOffset)
        dumpOffset += buf1.length
      }
    } catch (err) {
      this.$emitErr(err)
    }
    return dump.subarray(0, dumpOffset)
  }

  /**
   * Assert the tag type of actived slot is Mifare Ultralight like. Throw an error if the tag type is not Mifare Ultralight like.
   * @returns The tag type of actived slot.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const tagType = await ultra.mfuAssertEmuTagType()
   *   console.log(TagType[tagType]) // '040dc445420d2981e7480000e1100600'
   * })(vm.ultra)
   * ```
   */
  async mfuAssertEmuTagType (this: ChameleonUltra): Promise<TagType> {
    const slot = await this.cmdSlotGetActive()
    const slotInfo = await this.cmdSlotGetInfo()
    const { hfTagType } = slotInfo[slot]
    if (!isMfuEmuTagType(hfTagType)) throw new Error(`Invalid tagType: ${TagType[hfTagType]}`)
    return hfTagType
  }

  /**
   * Get the mifare ultralight settings of actived emulator slot.
   * @group Mifare Ultralight
   * @returns
   * - counters: The value of the NFC one-way counter.
   * - magic: The magic mode.
   * - pageSize: The page size.
   * - signature: The IC specific, 32-byte ECC signature.
   * - tearing: The slot is in tearing mode or not.
   * - version: The version information for the specific NTAG21x type.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const data = await ultra.mfuGetEmuSettings()
   *   console.log(data)
   * })(vm.ultra)
   * ```
   */
  async mfuGetEmuSettings (this: ChameleonUltra): Promise<{
    counters: Array<number | undefined>
    magic?: boolean
    pageSize?: number
    signature?: Buffer
    tearing?: boolean
    version?: Buffer
  }> {
    await this.mfuAssertEmuTagType()
    const catchErr = (err: Error): undefined => { this.$emitErr(err) }
    const magic = await this.cmdMfuGetMagicMode().catch(catchErr)
    const pageSize = await this.cmdMfuGetEmuPageSize().catch(catchErr)
    const signature = await this.cmdMfuGetEmuSignature().catch(catchErr)
    const version = await this.cmdMfuGetEmuVersion().catch(catchErr)
    let tearing: boolean | undefined
    const counters: Array<number | undefined> = []
    for (let i = 0; i < 3; i++) {
      const counter = await this.cmdMfuGetEmuCounter(i).catch(catchErr)
      counters.push(counter?.counter)
      tearing ??= counter?.tearing
    }
    return { counters, magic, pageSize, signature, tearing, version }
  }

  /**
   * The READ_CNT command is used to read out the current value of the NFC one-way counter of the Mifare Ultralight. The command has a single argument specifying the counter number and returns the 24-bit counter value of the corresponding counter. If the NFC_CNT_PWD_PROT bit is set to 1b the counter is password protected and can only be read with the READ_CNT command after a previous valid password authentication.
   * @param opts.addr - The counter addr to read. Must be `0`, `1` or `2`. Default is `2`.
   * @param opts.key - The password to be verified. The password must be a 4 bytes Buffer.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const cnt = await ultra.mfuReadCounter({ addr: 2 })
   *   console.log(cnt) // 0
   * })(vm.ultra)
   * ```
   */
  async mfuReadCounter (this: ChameleonUltra, opts: { addr?: number, key?: Buffer }): Promise<number> {
    const { addr = 2, key } = opts
    if (!_.includes([0, 1, 2], addr)) throw new TypeError('Invalid addr of counter')
    if (!_.isNil(key)) await this.mfuAuth({ keepRfField: true, key })
    const resp = await this.cmdHf14aRaw({
      appendCrc: true,
      autoSelect: _.isNil(key),
      waitResponse: true,
      data: Buffer.pack('!BB', MfuCmd.READ_CNT, addr),
    })
    return mfuCheckRespNakCrc16a(resp).readUintLE(0, 3)
  }

  /**
   * The READ_SIG command returns an IC specific, 32-byte ECC signature, to verify NXP Semiconductors as the silicon vendor. The signature is programmed at chip production and cannot be changed afterwards.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const data = await ultra.mfuReadSignature()
   *   console.log(data.toString('base64url')) // 'w9dq8MPprf1Ro-C1si32rg3y7cO8UChrtXlNyjLScS4'
   * })(vm.ultra)
   * ```
   */
  async mfuReadSignature (this: ChameleonUltra): Promise<Buffer> {
    const resp = await this.cmdHf14aRaw({
      appendCrc: true,
      autoSelect: true,
      data: Buffer.pack('!BB', MfuCmd.READ_SIG, 0x00),
    })
    return mfuCheckRespNakCrc16a(resp)
  }

  /**
   * The GET_VERSION command is used to retrieve information on the NTAG family, the product version, storage size and other product data required to identify the specific NTAG21x. This command is also available on other NTAG products to have a common way of identifying products across platforms and evolution steps. The GET_VERSION command has no arguments and replies the version information for the specific NTAG21x type.
   * @group Mifare Ultralight
   * @returns
   * -  response for NTAG213, NTAG215 and NTAG216
   *
   * | Byte no. | Description | NTAG213 | NTAG215 | NTAG216 | Interpretation |
   * | --- | --- | --- | --- | --- | --- |
   * | 0 | fixed Header | 0x00 | 0x00 | 0x00 |  |
   * | 1 | vendor ID | 0x04 | 0x04 | 0x04 | NXP Semiconductors |
   * | 2 | product type | 0x04 | 0x04 | 0x04 | NTAG |
   * | 3 | product subtype | 0x02 | 0x02 | 0x02 | 50 pF |
   * | 4 | major product version | 0x01 | 0x01 | 0x01 | 1 |
   * | 5 | minor product version | 0x00 | 0x00 | 0x00 | V0 |
   * | 6 | storage size | 0x0F | 0x11 | 0x13 | [reference](https://www.nxp.com/docs/en/data-sheet/NTAG213_215_216.pdf#page=36) |
   * | 7 | protocol | 0x03 | 0x03 | 0x03 | ISO/IEC 14443-3 compliant |
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const data = await ultra.mfuGetVersion()
   *   console.log(data.toString('hex')) // '0004040201001103'
   * })(vm.ultra)
   * ```
   */
  async mfuGetVersion (this: ChameleonUltra, opts: { timeout?: number } = {}): Promise<Buffer> {
    const resp = await this.cmdHf14aRaw({
      appendCrc: true,
      autoSelect: true,
      data: Buffer.pack('!B', MfuCmd.GET_VERSION),
      timeout: opts.timeout,
    })
    return mfuCheckRespNakCrc16a(resp)
  }

  /**
   * Write 1 page (4 bytes) to Mifare Ultralight
   * @param opts.start - start page address
   * @param opts.data - `4 bytes`, the page data to be written.
   * @param opts.key - The password to be verified. The password must be a 4 bytes Buffer.
   * @group Mifare Ultralight
   * @see [MF0ICU1 MIFARE Ultralight contactless single-ticket IC](https://www.nxp.com/docs/en/data-sheet/MF0ICU1.pdf#page=17)
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const data = await ultra.mfuWritePage({ start: 9, data: Buffer.from('00000000', 'hex') })
   * })(vm.ultra)
   * ```
   */
  async mfuWritePage (this: ChameleonUltra, opts: { data: Buffer, key?: Buffer, start: number }): Promise<void> {
    const { data, key, start } = opts
    if (!_.isSafeInteger(start)) throw new TypeError('Invalid start')
    bufIsLenOrFail(data, 4, 'data')
    if (!_.isNil(key)) await this.mfuAuth({ keepRfField: true, key })
    await this.cmdHf14aRaw({
      appendCrc: true,
      autoSelect: _.isNil(key),
      checkResponseCrc: true,
      data: Buffer.pack('!BB4s', MfuCmd.WRITE, start, data),
    })
  }

  /**
   * Get the mifare ultralight emulator data of actived slot.
   * @returns The mifare ultralight emulator data of actived slot.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const dump = await ultra.mfuReadEmuDump()
   *   console.log(`Read ${dump.length} bytes.`)
   * })(vm.ultra)
   * ```
   */
  async mfuReadEmuDump (this: ChameleonUltra): Promise<Buffer> {
    const pageSize = await this.cmdMfuGetEmuPageSize()
    const dump = new Buffer(pageSize * 4)
    for (let i = 0; i < pageSize; i += 128) { // max length of resp is 512 bytes
      const buf1 = dump.subarray(i * 4)
      buf1.set(await this.cmdMfuReadEmuPage(i, Math.min(128, pageSize - i)))
    }
    return dump
  }

  /**
   * Write new dump to the actived slot.
   * @param dump - New dump to be write to actived slot.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const dump = new Buffer(540) // Dump size of NTAG_213 is 540 bytes.
   *   dump.set(Buffer.from('04689571fa5c648042480fe0', 'hex'))
   *   dump.set(Buffer.from('040000ff00000000ffffffff', 'hex'), 524)
   *   await ultra.mfuWriteEmuDump(dump)
   * })(vm.ultra)
   * ```
   */
  async mfuWriteEmuDump (this: ChameleonUltra, dump: Buffer): Promise<void> {
    const pageSize = await this.cmdMfuGetEmuPageSize()
    dump = dump.subarray(0, pageSize * 4) // truncate dump
    bufIsLenOrFail(dump, pageSize * 4, 'dump')
    for (let i = 0; i < pageSize; i += 127) { // max length of req is 512 bytes, (512 - 2) / 4 = 127
      const buf1 = dump.subarray(i * 4).subarray(0, 508) // 127 * 4
      await this.cmdMfuWriteEmuPage(i, buf1)
    }
  }
}
