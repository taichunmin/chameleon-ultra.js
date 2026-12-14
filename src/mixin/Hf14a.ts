import { Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import { bufIsLenOrFail, bufUnpackToClass, toUpperHex } from '../helper'
import {
  Cmd,
  DeviceMode,
  type Hf14aBccMode,
  type Hf14aCascadeLevelMode,
  type Hf14aRatsMode,
  type Mf1PrngType,
  NxpTypeBySak,
  UltraResCode,
  isHf14aBccMode,
  isHf14aCascadeLevelMode,
  isHf14aRatsMode,
} from '../enums'
import { type Hf14aAntiCollData, type Hf14aTagInfo } from '../types'
import { type ChameleonUltra } from '../ChameleonUltra'
import { READ_DEFAULT_TIMEOUT } from './Core'

const TCL_FSC_TABLE = [16, 24, 32, 40, 48, 64, 96, 128, 256]
const TCL_MAX_WTX = 64
const HF14A4_STATIC_CMD_MAX_LEN = 16
export const HF14A4_STATIC_RESP_MAX_LEN = 255

export function hf14a4AntiCollOrFail (antiColl: Hf14aAntiCollData): void {
  bufIsLenOrFail(antiColl.uid, [4, 7, 10], 'uid')
  bufIsLenOrFail(antiColl.atqa, 2, 'atqa')
  bufIsLenOrFail(antiColl.sak, 1, 'sak')
  if (!Buffer.isBuffer(antiColl.ats) || antiColl.ats.length > 254) throw new TypeError('ats must be a Buffer with length at most 254')
}

/**
 * Class for Hf14aAntiColl Decoding.
 */
export class Hf14aAntiColl {
  uid: Buffer
  atqa: Buffer
  sak: Buffer
  ats: Buffer

  constructor (uid: Buffer, atqa: Buffer, sak: Buffer, ats: Buffer) {
    ;[this.uid, this.atqa, this.sak, this.ats] = [uid, atqa, sak, ats]
  }

  static fromBuffer (buf: Buffer): Hf14aAntiColl {
    // uidlen[1]|uid[uidlen]|atqa[2]|sak[1]|atslen[1]|ats[atslen]
    const uidLen = buf[0]
    if (buf.length < uidLen + 4) throw new Error('invalid length of uid')
    const atsLen = buf[uidLen + 4]
    if (buf.length < uidLen + atsLen + 5) throw new Error('invalid length of ats')
    return bufUnpackToClass(buf, `!${uidLen + 1}p2ss${atsLen + 1}p`, Hf14aAntiColl)
  }

  static fromCmd2000 (buf: Buffer): Hf14aAntiColl[] {
    if (!Buffer.isBuffer(buf)) throw new TypeError('buf must be a Buffer')
    const tags: Hf14aAntiColl[] = []
    while (buf.length > 0) {
      const tag = Hf14aAntiColl.fromBuffer(buf)
      buf = buf.subarray(tag.uid.length + tag.ats.length + 5)
      tags.push(tag)
    }
    return tags
  }
}

export class Hf14aSettings {
  bcc: Hf14aBccMode
  cl2: Hf14aCascadeLevelMode
  cl3: Hf14aCascadeLevelMode
  rats: Hf14aRatsMode

  constructor (bcc: Hf14aBccMode, cl2: Hf14aCascadeLevelMode, cl3: Hf14aCascadeLevelMode, rats: Hf14aRatsMode) {
    ;[this.bcc, this.cl2, this.cl3, this.rats] = [bcc, cl2, cl3, rats]
  }

  static fromCmd2200 (buf: Buffer): Hf14aSettings {
    bufIsLenOrFail(buf, 4, 'buf')
    return bufUnpackToClass(buf, '!BBBB', Hf14aSettings)
  }
}

/** @hidden */
export class Hf14aMixin {
  /**
   * Scan 14a tag, and return basic information. The device mode must be set to READER before using this command.
   * @returns The basic infomation of scanned tag.
   * @throws This command will throw an error if tag not scanned or any error occured.
   * @group HF 14a
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const antiColl = _.first(await ultra.cmdHf14aScan())
   *   console.log(_.mapValues(antiColl, val => val.toString('hex')))
   *   // { uid: '040dc4420d2981', atqa: '4400', sak: '00', ats: ''}
   * })(vm.ultra)
   * ```
   */
  async cmdHf14aScan (this: ChameleonUltra): Promise<Array<{
    uid: Buffer
    atqa: Buffer
    sak: Buffer
    ats: Buffer
  }>> {
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.HF14A_SCAN // cmd = 2000
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return Hf14aAntiColl.fromCmd2000((await readResp()).data)
  }

  /**
   * Get the info composed of `cmdHf14aScan()` and `cmdMf1TestNtLevel()`.
   * @returns The info about 14a tag and mifare protocol.
   * @group HF 14a
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Mf1PrngType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const tag = _.first(await ultra.hf14aInfo())
   *   console.log(tag.nxpTypeBySak) // 'MIFARE Classic 1K | Plus SE 1K | Plug S 2K | Plus X 2K'
   *   console.log(Mf1PrngType[tag.prngType]) // 'WEAK'
   *   console.log(_.mapValues(tag.antiColl, val => val.toString('hex')))
   *   // { uid: 'dbe3d63d', atqa: '0400', sak: '08', ats: '' }
   * })(vm.ultra)
   * ```
   */
  async hf14aInfo (this: ChameleonUltra): Promise<Array<{
    antiColl: Hf14aAntiCollData
    nxpTypeBySak?: string
    prngType?: Mf1PrngType
  }>> {
    const items = []
    const antiColls = await this.cmdHf14aScan()
    for (const antiColl of antiColls) {
      const item: Hf14aTagInfo = { antiColl, nxpTypeBySak: NxpTypeBySak.get(antiColl.sak[0]) }
      items.push(item)
    }
    if (antiColls.length === 1 && await this.cmdMf1IsSupport()) {
      items[0].prngType = await this.cmdMf1TestPrngType()
    }
    return items
  }

  /**
   * Send raw NfcA data to a tag and receive the response.
   * @param opts.activateRfField - Set `true` to activate RF field. If `data` is not empty or `autoSelect` is true, `activateRfField` will be set to `true`.
   * @param opts.appendCrc - Set `true` to add CRC before sending data.
   * @param opts.autoSelect - Set `true` to automatically select card before sending data.
   * @param opts.checkResponseCrc - Set `true` to verify CRC of response and remove. If CRC of response is valid, CRC will be removed from response, otherwise will throw HF_ERR_CRC error.
   * @param opts.data - The data to be send. If `appendCrc` is `true`, the maximum length of data is `62`, otherwise is `64`.
   * @param opts.dataBitLength - Number of bits to send. Useful for send partial byte. `dataBitLength` is incompatible with `appendCrc`.
   * @param opts.keepRfField - Set `true` to keep the RF field active after sending.
   * @param opts.waitResponse - Default value is `true`. Set `false` to skip reading tag response.
   * @param opts.timeout - Default value is `1000 ms`. Maximum timeout for reading tag response in ms while `waitResponse` is `true`.
   * @returns The response from tag.
   * @group HF 14a
   */
  async cmdHf14aRaw (this: ChameleonUltra, opts: {
    activateRfField?: boolean
    appendCrc?: boolean
    autoSelect?: boolean
    checkResponseCrc?: boolean
    data?: Buffer
    dataBitLength?: number
    keepRfField?: boolean
    waitResponse?: boolean
    timeout?: number
  }): Promise<Buffer> {
    let {
      activateRfField = false,
      waitResponse = true,
      appendCrc = false,
      autoSelect = false,
      keepRfField = false,
      checkResponseCrc = false,
      dataBitLength = 0,
      timeout = 1000,
      data = new Buffer(),
    } = opts

    if (!Buffer.isBuffer(data)) throw new TypeError('data must be a Buffer')
    if (!_.isSafeInteger(timeout)) throw new TypeError('Invalid timeout')
    if (!_.isSafeInteger(dataBitLength)) throw new TypeError('Invalid dataBitLength')

    // [8, 1, 2, 3, 4, 5, 6, 7]
    dataBitLength = (data.length - 1) * 8 + (dataBitLength + 7) % 8 + 1
    const buf1 = Buffer.pack(`!xHH${data.length}s`, timeout, dataBitLength, data)

    // options
    for (const [bitOffset, val] of [
      [0, activateRfField],
      [1, waitResponse],
      [2, appendCrc],
      [3, autoSelect],
      [4, keepRfField],
      [5, checkResponseCrc],
    ] as Array<[number, boolean]>) buf1.writeBitMSB(val, bitOffset)

    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.HF14A_RAW // cmd = 2010
    const readResp = await this.$createReadRespFn({ cmd, timeout: READ_DEFAULT_TIMEOUT + timeout })
    await this.$sendCmd({ cmd, data: buf1 })
    return (await readResp()).data
  }

  /**
   * Scan 14a tag with RATS and keep the RF field on, for {@link ChameleonUltra.hf14a4Apdu}.
   * @returns The anti-collision data of the tag.
   * @throws This command will throw an error if tag not scanned or any error occured.
   * @group HF 14a
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const antiColl = await ultra.cmdHf14aScanKeep()
   *   console.log(_.mapValues(antiColl, val => val.toString('hex')))
   *   // { uid: '0102030405060708', atqa: '0400', sak: '20', ats: '0578807002' }
   * })(vm.ultra)
   * ```
   */
  async cmdHf14aScanKeep (this: ChameleonUltra): Promise<Hf14aAntiColl> {
    this.$tcl = null
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.HF14A_SCAN_KEEP // cmd = 2016
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    const antiColl = Hf14aAntiColl.fromBuffer((await readResp()).data)
    const ats = antiColl.ats
    const fsci = ats.length >= 2 ? ats[1] & 0x0F : 2 // FSCI in T0, default 2 (32 bytes)
    this.$tcl = { blockNum: 0, fsc: TCL_FSC_TABLE[fsci] ?? 256 }
    return antiColl
  }

  /**
   * Select the tag and send one APDU. The tag state is reset on every call; use {@link ChameleonUltra.hf14a4Apdu} for multi-step exchanges.
   * @param apdu - The APDU, `1~61 bytes`.
   * @returns The response APDU, including SW1 SW2.
   * @group HF 14a
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = window.ChameleonUltraJS
   *   const resp = await ultra.cmdHf14a4ReaderApdu(Buffer.from('00A404000E325041592E5359532E444446303100', 'hex'))
   *   console.log(resp.toString('hex'))
   * })(vm.ultra)
   * ```
   */
  async cmdHf14a4ReaderApdu (this: ChameleonUltra, apdu: Buffer): Promise<Buffer> {
    if (!Buffer.isBuffer(apdu) || apdu.length < 1 || apdu.length > 61) throw new TypeError('apdu must be a Buffer with length between 1 and 61')
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.HF14A_4_READER_APDU // cmd = 6004
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: apdu })
    return (await readResp()).data
  }

  /**
   * Exchange one APDU with the tag selected by {@link ChameleonUltra.cmdHf14aScanKeep}. Chaining and WTX are handled.
   * @param apdu - The APDU.
   * @param opts.timeout - Maximum timeout for each block in ms. Default is `1000`.
   * @returns The response APDU, including SW1 SW2.
   * @group HF 14a
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = window.ChameleonUltraJS
   *   await ultra.cmdHf14aScanKeep()
   *   const resp = await ultra.hf14a4Apdu(Buffer.from('00A404000E325041592E5359532E444446303100', 'hex'))
   *   console.log(resp.toString('hex'))
   * })(vm.ultra)
   * ```
   */
  async hf14a4Apdu (this: ChameleonUltra, apdu: Buffer, opts: { timeout?: number } = {}): Promise<Buffer> {
    if (!Buffer.isBuffer(apdu) || apdu.length < 1) throw new TypeError('apdu must be a non-empty Buffer')
    const tcl = this.$tcl
    if (_.isNil(tcl)) throw new Error('Please invoke cmdHf14aScanKeep() first')
    const { timeout = 1000 } = opts
    const transceive = async (frame: Buffer): Promise<Buffer> => {
      let resp = await this.cmdHf14aRaw({ data: frame, appendCrc: true, checkResponseCrc: true, keepRfField: true, timeout })
      for (let wtx = 0; resp.length >= 2 && (resp[0] & 0xF7) === 0xF2; wtx++) { // S(WTX), CID is optional
        if (wtx >= TCL_MAX_WTX) throw new Error('Too many ISO14443-4 WTX requests')
        const reply = Buffer.from(resp)
        reply[reply.length - 1] &= 0x3F // WTXM
        resp = await this.cmdHf14aRaw({ data: reply, appendCrc: true, checkResponseCrc: true, keepRfField: true, timeout })
      }
      if (resp.length < 1) throw new Error('Empty ISO14443-4 block')
      return resp
    }

    // PCD chaining
    const maxInf = Math.min(tcl.fsc - 3, 61)
    const chunks = apdu.chunk(maxInf)
    let resp = new Buffer()
    for (let i = 0; i < chunks.length; i++) {
      const isLast = i === chunks.length - 1
      resp = await transceive(Buffer.concat([Buffer.of(0x02 | tcl.blockNum | (isLast ? 0 : 0x10)), chunks[i]]))
      if (isLast) break
      if ((resp[0] & 0xF6) !== 0xA2 || (resp[0] & 0x01) !== tcl.blockNum) throw new Error(`Unexpected ISO14443-4 block: ${toUpperHex(resp)}`)
      tcl.blockNum ^= 1
    }

    // PICC chaining
    const infs: Buffer[] = []
    while (true) {
      const pcb = resp[0]
      if ((pcb & 0xE2) !== 0x02) throw new Error(`Unexpected ISO14443-4 block: ${toUpperHex(resp)}`)
      if ((pcb & 0x01) === tcl.blockNum) tcl.blockNum ^= 1
      infs.push(resp.subarray(1 + ((pcb >>> 3) & 1) + ((pcb >>> 2) & 1))) // skip CID and NAD
      if ((pcb & 0x10) === 0) break
      resp = await transceive(Buffer.of(0xA2 | tcl.blockNum))
    }
    return Buffer.concat(infs)
  }

  /**
   * Get how the reader handles the four parts of ISO14443-A anti-collision a tag can get wrong: the check byte (BCC), cascade level 2, cascade level 3 and RATS.
   *
   * Each is `STANDARD` on a device that has not been told otherwise, which is the behaviour every reader command already assumes:
   *
   * - `bcc` — {@link Hf14aBccMode.STANDARD | `STANDARD`} refuses a tag whose check byte does not match the UID beside it, with {@link UltraResCode.HF_ERR_BCC | `HF_ERR_BCC`}; {@link Hf14aBccMode.UID_CALC | `UID_CALC`} selects it with the check byte computed from that UID; {@link Hf14aBccMode.BLOCK0 | `BLOCK0`} selects it with the check byte the tag itself answered. The last is what a UID write needs, since a tag whose UID has been half-written answers a check byte that no longer matches it.
   * - `cl2` / `cl3` — {@link Hf14aCascadeLevelMode.STANDARD | `STANDARD`} goes to the next cascade level only when the SAK says the UID is incomplete; `FORCE` always goes, `SKIP` never does.
   * - `rats` — {@link Hf14aRatsMode.STANDARD | `STANDARD`} sends RATS only when the SAK claims ISO14443-4; `FORCE` always sends it, `SKIP` never does.
   *
   * This is device state that outlives the call and is shared by every reader command, {@link ChameleonUltra.cmdHf14aScan | `cmdHf14aScan()`} and {@link ChameleonUltra.cmdHf14aRaw | `cmdHf14aRaw()`} included — so whatever changes it should put back what it found, which is what {@link ChameleonUltra.hf14aWithSettings | `hf14aWithSettings()`} is for. It does **not** survive a device restart: the firmware keeps it in RAM and {@link ChameleonUltra.cmdSaveSettings | `cmdSaveSettings()`} does not write it, so a power cycle returns all four to `STANDARD`.
   * @returns
   * - `bcc`: What the reader does with a check byte that does not match the UID.
   * - `cl2`: Whether the reader runs cascade level 2.
   * - `cl3`: Whether the reader runs cascade level 3.
   * - `rats`: Whether the reader sends RATS.
   * @group HF 14a
   * @see [Data payloads | ChameleonUltraDocs](https://github.com/RfidResearchGroup/ChameleonUltraDocs/blob/main/protocol.md#data-payloads) for the frame this command travels in, and the official CLI's `hf 14a config`, which is the same four fields on a command line.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const settings = await ultra.cmdHf14aGetSettings()
   *   console.log(JSON.stringify(settings))
   *   /* Example output:
   *   {"bcc":0,"cl2":0,"cl3":0,"rats":0}
   *   *\/
   * })(vm.ultra)
   * ```
  */
  async cmdHf14aGetSettings (this: ChameleonUltra): Promise<{
    bcc: Hf14aBccMode
    cl2: Hf14aCascadeLevelMode
    cl3: Hf14aCascadeLevelMode
    rats: Hf14aRatsMode
  }> {
    const cmd = Cmd.HF14A_GET_CONFIG // cmd = 2200
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return Hf14aSettings.fromCmd2200((await readResp()).data)
  }

  /**
   * Set how the reader handles the four parts of ISO14443-A anti-collision a tag can get wrong. All four are given at once; {@link ChameleonUltra.cmdHf14aGetSettings | `cmdHf14aGetSettings()`} says what each value means, and {@link ChameleonUltra.hf14aSettings | `hf14aSettings()`} changes one of them without naming the other three.
   *
   * What is set here outlives the call and is shared by every reader command, so anything that relaxes a check for one operation is expected to put back what it found afterwards — {@link ChameleonUltra.hf14aWithSettings | `hf14aWithSettings()`} does that, including when the operation between the two throws. It is RAM only: a device restart returns all four to `STANDARD` and {@link ChameleonUltra.cmdSaveSettings | `cmdSaveSettings()`} will not keep it.
   * @param opts - The settings to be set.
   * @param opts.bcc - What the reader does with a check byte that does not match the UID.
   * @param opts.cl2 - Whether the reader runs cascade level 2.
   * @param opts.cl3 - Whether the reader runs cascade level 3.
   * @param opts.rats - Whether the reader sends RATS.
   * @group HF 14a
   * @see [Data payloads | ChameleonUltraDocs](https://github.com/RfidResearchGroup/ChameleonUltraDocs/blob/main/protocol.md#data-payloads) for the frame this command travels in, and the official CLI's `hf 14a config`, which is the same four fields on a command line.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Hf14aBccMode, Hf14aCascadeLevelMode, Hf14aRatsMode } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const settings = {
   *     bcc: Hf14aBccMode.STANDARD,
   *     cl2: Hf14aCascadeLevelMode.STANDARD,
   *     cl3: Hf14aCascadeLevelMode.STANDARD,
   *     rats: Hf14aRatsMode.STANDARD,
   *   }
   *   await ultra.cmdHf14aSetSettings(settings)
   * })(vm.ultra)
   * ```
  */
  async cmdHf14aSetSettings (this: ChameleonUltra, opts: {
    bcc: Hf14aBccMode
    cl2: Hf14aCascadeLevelMode
    cl3: Hf14aCascadeLevelMode
    rats: Hf14aRatsMode
  }): Promise<void> {
    if (!isHf14aBccMode(opts.bcc)) throw new TypeError('Invalid opts.bcc')
    if (!isHf14aCascadeLevelMode(opts.cl2)) throw new TypeError('Invalid opts.cl2')
    if (!isHf14aCascadeLevelMode(opts.cl3)) throw new TypeError('Invalid opts.cl3')
    if (!isHf14aRatsMode(opts.rats)) throw new TypeError('Invalid opts.rats')

    const cmd = Cmd.HF14A_SET_CONFIG // cmd = 2201
    const readResp = await this.$createReadRespFn({ cmd })
    const data = Buffer.concat([Buffer.pack('!BBBB', opts.bcc, opts.cl2, opts.cl3, opts.rats)])
    await this.$sendCmd({ cmd, data })
    await readResp()
  }

  /**
   * Change some of the reader's anti-collision overrides and read back all four, leaving the fields that were not named as they were. {@link ChameleonUltra.cmdHf14aGetSettings | `cmdHf14aGetSettings()`} says what each value means.
   *
   * The change outlives the call, so this is for setting the reader up, not for borrowing it: an operation that needs a check relaxed only while it runs wants {@link ChameleonUltra.hf14aWithSettings | `hf14aWithSettings()`}, which puts back what it found.
   * @param opts - The settings to be set. Every field is optional and an empty object only reads.
   * @param opts.bcc - What the reader does with a check byte that does not match the UID.
   * @param opts.cl2 - Whether the reader runs cascade level 2.
   * @param opts.cl3 - Whether the reader runs cascade level 3.
   * @param opts.rats - Whether the reader sends RATS.
   * @returns All four settings as they now read on the device.
   * @group HF 14a
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Hf14aBccMode, Hf14aCascadeLevelMode, Hf14aRatsMode } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const settings = await ultra.hf14aSettings({ bcc: Hf14aBccMode.STANDARD })
   *   console.log(JSON.stringify(settings))
   * })(vm.ultra)
   * ```
  */
  async hf14aSettings (this: ChameleonUltra, opts: {
    bcc?: Hf14aBccMode
    cl2?: Hf14aCascadeLevelMode
    cl3?: Hf14aCascadeLevelMode
    rats?: Hf14aRatsMode
  }): Promise<Awaited<ReturnType<this['cmdHf14aGetSettings']>>> {
    if (!_.isEmpty(opts)) {
      // spread the decoded instance so `isEqual` compares plain fields
      const old = { ...await this.cmdHf14aGetSettings() }
      const new1 = { ...old, ...opts }
      if (!_.isEqual(old, new1)) await this.cmdHf14aSetSettings(new1)
    }
    return await this.cmdHf14aGetSettings() as any
  }

  /**
   * Run `fn` with some of the reader's anti-collision overrides changed, and put back what was there when it is over — including when `fn` throws. {@link ChameleonUltra.cmdHf14aGetSettings | `cmdHf14aGetSettings()`} says what each value means.
   *
   * These overrides are device state shared by every reader command, so relaxing one is a loan rather than a setting: what the device was told stays told until something tells it otherwise, and a page that left {@link Hf14aBccMode.BLOCK0 | `BLOCK0`} behind would go on selecting tags whose check byte is wrong long after the write that needed it. All four are put back as they were read, so a change `fn` made to them for itself does not outlive it either; when what was asked for is already what the device reads, nothing is set at all and nothing is put back.
   *
   * The one operation that cannot do without it is a **UID write**. Changing a 7 bytes UID means writing pages `00`, `01` and `02` — the UID's own bytes, then the second check byte that comes after them — and each page is a command of its own that selects the tag afresh. Between page `01` and page `02` the tag answers cascade level 2 with a UID its check byte no longer matches, which a `STANDARD` reader refuses with {@link UltraResCode.HF_ERR_BCC | `HF_ERR_BCC`}, so page `02` never lands and the UID is left in a state nothing can select — the fix included. Wrapping the write in `BLOCK0` is what proxmark3's `hf mfu setuid` does for the same reason.
   * @param opts - The settings to be set while `fn` runs. Every field is optional, and an empty object runs `fn` with the reader as it is.
   * @param opts.bcc - What the reader does with a check byte that does not match the UID.
   * @param opts.cl2 - Whether the reader runs cascade level 2.
   * @param opts.cl3 - Whether the reader runs cascade level 3.
   * @param opts.rats - Whether the reader sends RATS.
   * @param fn - The operation to run. Its resolved value is this method's.
   * @returns Whatever `fn` resolved to.
   * @throws Whatever `fn` throws. A failure to put the settings back is thrown only when `fn` itself succeeded; when both fail, `fn`'s error is thrown and the restore's is emitted as an `'error'` event, since the first failure is the one worth reading.
   * @group HF 14a
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer, ChameleonUltra, Hf14aBccMode } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   // pages 00 to 02 of a factory-fresh tag carrying this UID, both check bytes recomputed; to keep the tag's own
   *   // lock bytes instead, plan the pages with `ChameleonUltra.mfuDumpToWritePlan()`
   *   const pages = ChameleonUltra.mfuGenUidPages({ uid: Buffer.from('046895FA5C6480', 'hex') }).chunk(4)
   *   await ultra.hf14aWithSettings({ bcc: Hf14aBccMode.BLOCK0 }, async () => {
   *     for (const [page, data] of pages.entries()) await ultra.mfuWritePage({ data, start: page })
   *   })
   * })(vm.ultra)
   * ```
   */
  async hf14aWithSettings<T> (this: ChameleonUltra, opts: {
    bcc?: Hf14aBccMode
    cl2?: Hf14aCascadeLevelMode
    cl3?: Hf14aCascadeLevelMode
    rats?: Hf14aRatsMode
  }, fn: () => Promise<T>): Promise<T> {
    if (!_.isFunction(fn)) throw new TypeError('fn should be a function')
    // the decoder answers a class instance, which lodash calls unequal to a plain object of the same fields
    const old = { ...await this.cmdHf14aGetSettings() }
    const new1 = { ...old, ...opts }
    if (_.isEqual(old, new1)) return await fn() // nothing was changed, so there is nothing to put back
    await this.cmdHf14aSetSettings(new1)
    let res: T
    try {
      res = await fn()
    } catch (err) {
      // restore failure is emitted, never thrown over the original error
      await this.cmdHf14aSetSettings(old).catch(err1 => { this.$emitErr(err1 as Error) })
      throw err
    }
    await this.cmdHf14aSetSettings(old)
    return res
  }

  /**
   * Set the mifare anti-collision data of actived slot.
   * @param opts.uid - The new uid to be set.
   * @param opts.atqa - `2 bytes`, the new atqa to be set.
   * @param opts.sak - `1 byte`, the new sak to be set.
   * @param opts.ats - The new ats to be set.
   * @group HF 14a
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdHf14aSetAntiCollData({
   *     atqa: Buffer.from('0400', 'hex'),
   *     sak: Buffer.of(0x08),
   *     uid: Buffer.from('01020304', 'hex')
   *   })
   * })(vm.ultra)
   * ```
   */
  async cmdHf14aSetAntiCollData (this: ChameleonUltra, opts: {
    uid: Buffer
    atqa: Buffer
    sak: Buffer
    ats?: Buffer
  }): Promise<void> {
    const { uid, atqa, sak, ats = new Buffer() } = opts
    bufIsLenOrFail(uid, [4, 7, 10], 'uid')
    bufIsLenOrFail(atqa, 2, 'atqa')
    bufIsLenOrFail(sak, 1, 'sak')
    if (!Buffer.isBuffer(ats)) throw new TypeError('ats must be a Buffer')
    const cmd = Cmd.HF14A_SET_ANTI_COLL_DATA // cmd = 4001
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack(`!${uid.length + 1}p2ss${ats.length + 1}p`, uid, atqa, sak, ats) })
    await readResp()
  }

  /**
   * Set the anti-collision data of the actived ISO14443-4 slot.
   * @param opts.uid - The uid, `4`, `7` or `10` bytes.
   * @param opts.atqa - `2 bytes`, the atqa in ChameleonUltra byte order.
   * @param opts.sak - `1 byte`, the sak, usually `0x20`.
   * @param opts.ats - The ats, including the TL byte, at most `254` bytes.
   * @group HF 14a
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = window.ChameleonUltraJS
   *   await ultra.cmdHf14a4SetAntiColl({
   *     uid: Buffer.from('01020304', 'hex'),
   *     atqa: Buffer.from('0400', 'hex'),
   *     sak: Buffer.of(0x20),
   *     ats: Buffer.from('0578807002', 'hex'),
   *   })
   * })(vm.ultra)
   * ```
   */
  async cmdHf14a4SetAntiColl (this: ChameleonUltra, opts: Hf14aAntiCollData): Promise<void> {
    hf14a4AntiCollOrFail(opts)
    const { uid, atqa, sak, ats } = opts
    const cmd = Cmd.HF14A_4_SET_ANTI_COLL // cmd = 6002
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack(`!${uid.length + 1}p2ss${ats.length + 1}p`, uid, atqa, sak, ats) })
    await readResp()
  }

  /**
   * Add a Static Response to the actived ISO14443-4 slot: reply `resp` to any APDU starting with `cmd`. Responses over `253` bytes are kept in RAM only.
   * @param cmd - The command prefix to match, `1~16 bytes`.
   * @param resp - The response, including SW1 SW2, at most `255` bytes.
   * @group HF 14a
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = window.ChameleonUltraJS
   *   await ultra.cmdHf14a4AddStaticResponse(Buffer.from('80A80000', 'hex'), Buffer.from('770A820200009404080101009000', 'hex'))
   * })(vm.ultra)
   * ```
   */
  async cmdHf14a4AddStaticResponse (this: ChameleonUltra, cmd: Buffer, resp: Buffer): Promise<void> {
    if (!Buffer.isBuffer(cmd) || cmd.length < 1 || cmd.length > HF14A4_STATIC_CMD_MAX_LEN) throw new TypeError(`cmd must be a Buffer with length between 1 and ${HF14A4_STATIC_CMD_MAX_LEN}`)
    if (!Buffer.isBuffer(resp) || resp.length > HF14A4_STATIC_RESP_MAX_LEN) throw new TypeError(`resp must be a Buffer with length at most ${HF14A4_STATIC_RESP_MAX_LEN}`)
    const cmdId = Cmd.HF14A_4_STATIC_RESP // cmd = 6003
    const readResp = await this.$createReadRespFn({ cmd: cmdId })
    await this.$sendCmd({ cmd: cmdId, data: Buffer.pack(`!${cmd.length + 1}pH${resp.length}s`, cmd, resp.length, resp) })
    await readResp()
  }

  /**
   * Clear all Static Responses of the actived ISO14443-4 slot.
   * @group HF 14a
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdHf14a4ClearStaticResponses()
   * })(vm.ultra)
   * ```
   */
  async cmdHf14a4ClearStaticResponses (this: ChameleonUltra): Promise<void> {
    const cmd = Cmd.HF14A_4_STATIC_RESP // cmd = 6003
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.of(0) })
    await readResp()
  }

  /**
   * Poll an APDU from the reader that has no matching Static Response. The reader waits until {@link ChameleonUltra.cmdHf14a4ApduSend} is called.
   * @returns The received APDU, or `null` if no APDU is pending.
   * @group HF 14a
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const apdu = await ultra.cmdHf14a4ApduRecv()
   *   console.log(apdu?.toString('hex'))
   * })(vm.ultra)
   * ```
   */
  async cmdHf14a4ApduRecv (this: ChameleonUltra): Promise<Buffer | null> {
    try {
      const cmd = Cmd.HF14A_4_APDU_RECV // cmd = 6000
      const readResp = await this.$createReadRespFn({ cmd })
      await this.$sendCmd({ cmd })
      return (await readResp()).data
    } catch (err) {
      if (err.status === UltraResCode.HF_TAG_NOT_FOUND) return null
      throw err
    }
  }

  /**
   * Send the response of the APDU polled by {@link ChameleonUltra.cmdHf14a4ApduRecv} to the reader.
   * @param resp - The response, including SW1 SW2, at most `260` bytes.
   * @group HF 14a
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = window.ChameleonUltraJS
   *   await ultra.cmdHf14a4ApduSend(Buffer.from('6A82', 'hex'))
   * })(vm.ultra)
   * ```
   */
  async cmdHf14a4ApduSend (this: ChameleonUltra, resp: Buffer): Promise<void> {
    if (!Buffer.isBuffer(resp) || resp.length > 260) throw new TypeError('resp must be a Buffer with length at most 260')
    const cmd = Cmd.HF14A_4_APDU_SEND // cmd = 6001
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack(`!H${resp.length}s`, resp.length, resp) })
    await readResp()
  }

  /**
   * Get anti-collision data from actived slot.
   * @returns The anti-collision data from actived slot.
   * @group HF 14a
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const res = await ultra.cmdHf14aGetAntiCollData()
   *   console.log(JSON.stringify(res))
   *   // {
   *   //   "uid": { "type": "Buffer", "data": [222, 173, 190, 239] },
   *   //   "atqa": { "type": "Buffer", "data": [4, 0] },
   *   //   "sak": { "type": "Buffer", "data": [8] },
   *   //   "ats": { "type": "Buffer", "data": [] }
   *   // }
   * })(vm.ultra)
   * ```
   */
  async cmdHf14aGetAntiCollData (this: ChameleonUltra): Promise<Hf14aAntiCollData | null> {
    const cmd = Cmd.HF14A_GET_ANTI_COLL_DATA // cmd = 4018
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    const data = (await readResp()).data
    return data.length > 0 ? Hf14aAntiColl.fromBuffer(data) : null
  }
}
