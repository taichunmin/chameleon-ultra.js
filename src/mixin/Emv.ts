import { Buffer } from '@taichunmin/buffer'
import { EmvDump, emvReadApplications } from '../Emv'
import {
  Cmd,
  DeviceMode,
  type Slot,
  TagType,
} from '../enums'
import { type EmvApduPair, type EmvLoadToSlotResp, type EmvTerminalData } from '../types'
import { type ChameleonUltra } from '../ChameleonUltra'
import { HF14A4_STATIC_RESP_MAX_LEN, Hf14aAntiColl, hf14a4AntiCollOrFail } from './Hf14a'

const HF14A4_STATIC_RESP_FLASH_MAX_LEN = 253 // longer responses are kept in RAM only
const HF14A4_MAX_STATIC_RESPONSES = 12
const HF14A4_MAX_LARGE_RESPONSES = 4

export class Hf14a4EmvScan {
  antiColl: Hf14aAntiColl
  pairs: EmvApduPair[]

  constructor (antiColl: Hf14aAntiColl, pairs: EmvApduPair[]) {
    ;[this.antiColl, this.pairs] = [antiColl, pairs]
  }

  static fromBuffer (buf: Buffer): Hf14a4EmvScan {
    // antiColl|cnt[1]|(cmdLen[1]|cmd[cmdLen]|respLen[2 LE]|resp[respLen])*cnt
    const antiColl = Hf14aAntiColl.fromBuffer(buf)
    let offset = antiColl.uid.length + antiColl.ats.length + 5
    const pairs: EmvApduPair[] = []
    for (let i = buf[offset++] ?? 0; i > 0; i--) {
      const cmdLen = buf[offset++]
      const cmd = buf.subarray(offset, offset += cmdLen)
      const respLen = buf.readUInt16LE(offset)
      offset += 2
      pairs.push({ cmd, resp: buf.subarray(offset, offset += respLen) })
    }
    return new Hf14a4EmvScan(antiColl, pairs)
  }
}

/** @hidden */
export class EmvMixin {
  /**
   * Read the first Application of an EMV card in one firmware call. Records over about 61 bytes may be skipped.
   * @returns The anti-collision data of the card and the exchanged APDU pairs.
   * @group EMV
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { antiColl, pairs } = await ultra.cmdHf14a4EmvScan()
   *   console.log(pairs.map(({ cmd, resp }) => `${cmd.toString('hex')} => ${resp.toString('hex')}`))
   * })(vm.ultra)
   * ```
   */
  async cmdHf14a4EmvScan (this: ChameleonUltra): Promise<{ antiColl: Hf14aAntiColl, pairs: EmvApduPair[] }> {
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.HF14A_4_EMV_SCAN // cmd = 6005
    const readResp = await this.$createReadRespFn({ cmd, timeout: 15e3 })
    await this.$sendCmd({ cmd })
    return Hf14a4EmvScan.fromBuffer((await readResp()).data)
  }

  /**
   * Read the first Application of an EMV card by {@link ChameleonUltra.cmdHf14a4EmvScan}.
   * @returns The EMV Dumps, at most one.
   * @group EMV
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const [dump] = await ultra.emvScanByFirmware()
   *   console.log(dump?.summary)
   * })(vm.ultra)
   * ```
   */
  async emvScanByFirmware (this: ChameleonUltra): Promise<EmvDump[]> {
    const { antiColl, pairs } = await this.cmdHf14a4EmvScan()
    return EmvDump.fromApduPairs(antiColl, pairs)
  }

  /**
   * Read every Application of an EMV card, sending each APDU from the host. `61xx` and `6Cxx` are handled.
   * @param opts.terminalData - Terminal Data to fill PDOL, merged over {@link emvDefaultTerminalData}.
   * @param opts.timeout - Maximum timeout for each block in ms. Default is `1000`.
   * @returns One EMV Dump per Application.
   * @group EMV
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = window.ChameleonUltraJS
   *   const dumps = await ultra.emvScanByHost({ terminalData: { '9F66': Buffer.from('26000000', 'hex') } })
   *   console.log(dumps.map(dump => dump.summary))
   * })(vm.ultra)
   * ```
   */
  async emvScanByHost (this: ChameleonUltra, opts: { terminalData?: EmvTerminalData, timeout?: number } = {}): Promise<EmvDump[]> {
    const apdu = async (cmd: Buffer): Promise<Buffer> => {
      const resp = await this.hf14a4Apdu(cmd, { timeout: opts.timeout })
      if (resp.length !== 2 || resp[0] !== 0x6C) return resp
      return await this.hf14a4Apdu(Buffer.concat([cmd.subarray(0, -1), resp.subarray(1)]), { timeout: opts.timeout }) // wrong Le, retry with Le = SW2
    }
    const transceive = async (cmd: Buffer): Promise<Buffer> => {
      let resp = await apdu(cmd)
      const datas: Buffer[] = []
      for (let i = 0; i < 32 && resp.length >= 2 && resp[resp.length - 2] === 0x61; i++) { // 61xx: GET RESPONSE
        datas.push(resp.subarray(0, -2))
        resp = await apdu(Buffer.pack('!HHB', 0x00C0, 0x0000, resp[resp.length - 1]))
      }
      return datas.length > 0 ? Buffer.concat([...datas, resp]) : resp
    }

    try {
      const antiColl = await this.cmdHf14aScanKeep()
      return EmvDump.fromApduPairs(antiColl, await emvReadApplications(transceive, opts))
    } finally {
      this.$tcl = null
      await this.cmdHf14aRaw({}).catch(() => {}) // turn off RF field
    }
  }

  /**
   * Load an EMV Dump into a slot for emulation: up to `12` Static Responses plus `4` RAM-only ones over `253` bytes. Responses over the firmware limits are reported instead of failing.
   * @param slot - The slot to be used.
   * @param dump - The EMV Dump.
   * @returns The Static Responses loaded, kept in RAM only, and skipped.
   * @group EMV
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { EmvDump, Slot } = window.ChameleonUltraJS
   *   const dump = EmvDump.fromJson(JSON.parse(text))
   *   const { skipped } = await ultra.emvLoadToSlot(Slot.SLOT_8, dump)
   *   console.log(skipped.map(item => `${item.label}: ${item.reason}`))
   * })(vm.ultra)
   * ```
   */
  async emvLoadToSlot (this: ChameleonUltra, slot: Slot, dump: EmvDump): Promise<EmvLoadToSlotResp> {
    if (!(dump instanceof EmvDump)) throw new TypeError('dump must be an EmvDump')
    hf14a4AntiCollOrFail(dump)
    await this.slotChangeTagTypeAndActive(slot, TagType.HF14A_4)
    await this.cmdHf14a4SetAntiColl(dump)
    await this.cmdHf14a4ClearStaticResponses()
    const res: EmvLoadToSlotResp = { loaded: [], ramOnly: [], skipped: [] }
    let [flashCnt, ramCnt] = [0, 0]
    for (const item of dump.toStaticResponses()) {
      const len = item.resp.length
      if (len > HF14A4_STATIC_RESP_MAX_LEN) { res.skipped.push({ ...item, reason: 'tooLong' }); continue }
      const isRam = len > HF14A4_STATIC_RESP_FLASH_MAX_LEN
      if (isRam ? ramCnt >= HF14A4_MAX_LARGE_RESPONSES : flashCnt >= HF14A4_MAX_STATIC_RESPONSES) { res.skipped.push({ ...item, reason: 'full' }); continue }
      await this.cmdHf14a4AddStaticResponse(item.cmd, item.resp)
      if (isRam) { ramCnt++; res.ramOnly.push(item) } else flashCnt++
      res.loaded.push(item)
    }
    await this.cmdSlotSaveSettings()
    return res
  }
}
