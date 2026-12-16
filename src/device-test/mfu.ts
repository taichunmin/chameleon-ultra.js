/**
 * MIFARE Ultralight / NTAG device test: one ChameleonUltra emulates on a slot, the other reads and writes it.
 *
 * Usage: `yarn tsx src/device-test/mfu.ts [options]`, see `--help`.
 */
import { randomBytes } from 'node:crypto'
import { parseArgs } from 'node:util'
import * as _ from 'lodash-es'
import {
  Buffer,
  ChameleonUltra,
  DeviceMode,
  FreqType,
  Hf14aBccMode,
  MfuEmuWriteMode,
  MfuFirstCfgPageByTagType,
  MfuMaxPage,
  MfuTagFeatureByTagType,
  NxpMfuType,
  TagType,
  UltraResCode,
} from '../index'
import SerialPortAdapter from '../plugin/SerialPortAdapter'
import { type MfuTagTypeWithCfgPages } from '../types'

const HELP = `Usage: yarn tsx src/device-test/mfu.ts [options]

  --reader <id>   reader device: a serial path or part of it, default the first path in sort order
  --emu <id>      emulator device: a serial path or part of it, default the second path in sort order
  --slot <1-8>    emulator slot to use, default 8; its HF half must be empty
  --group <list>  comma separated: product, protect, writeMode, magic, retry (default all but retry)
  --tag <list>    comma separated TagType names for the product group, default all nine
  --rf-retry <n>  retries of one RF exchange before it counts as failed, default 6
  --help          show this help

Place the two devices front to front (LED side). The emulator slot is cleared and the
original active slot and device modes are restored when the test ends.`

const { values: args } = parseArgs({
  options: {
    emu: { type: 'string' },
    group: { type: 'string', default: 'product,protect,writeMode,magic' },
    help: { type: 'boolean', default: false },
    reader: { type: 'string' },
    'rf-retry': { type: 'string', default: '6' },
    slot: { type: 'string', default: '8' },
    tag: { type: 'string' },
  },
})
if (args.help) {
  console.log(HELP)
  process.exit(0)
}

const SLOT = _.toInteger(args.slot) - 1
const RF_RETRY = _.toInteger(args['rf-retry'])
const GROUPS = new Set(args.group.split(','))
const MFU_TAG_TYPES = [...MfuTagFeatureByTagType.keys()]
const TAG_TYPES = _.isNil(args.tag) ? MFU_TAG_TYPES : args.tag.split(',').map(name => TagType[name as keyof typeof TagType])
if (!_.inRange(SLOT, 0, 8)) throw new Error('--slot must be 1 to 8')
if (TAG_TYPES.some(tagType => !_.includes(MFU_TAG_TYPES, tagType))) throw new Error(`--tag must be among ${MFU_TAG_TYPES.map(t => TagType[t]).join(', ')}`)

/** What the reader is expected to identify each emulated tag type as. */
const NXP_TYPE = new Map<TagType, NxpMfuType>([
  [TagType.MF0_ICU1, NxpMfuType.UL],
  [TagType.MF0_ICU2, NxpMfuType.UL_C],
  [TagType.MF0_UL11, NxpMfuType.UL_EV1_48],
  [TagType.MF0_UL21, NxpMfuType.UL_EV1_128],
  [TagType.NTAG_210, NxpMfuType.NTAG_210],
  [TagType.NTAG_212, NxpMfuType.NTAG_212],
  [TagType.NTAG_213, NxpMfuType.NTAG_213],
  [TagType.NTAG_215, NxpMfuType.NTAG_215],
  [TagType.NTAG_216, NxpMfuType.NTAG_216],
])
const RF_ERRS = new Set([
  UltraResCode.HF_TAG_NOT_FOUND,
  UltraResCode.HF_ERR_STAT,
  UltraResCode.HF_ERR_CRC,
  UltraResCode.HF_COLLISION,
  UltraResCode.HF_ERR_BCC,
  UltraResCode.HF_ERR_PARITY,
])

// serialport on some macOS + Node versions misses read events while the event loop is idle
setInterval(() => {}, 5)

const hex = (buf?: Buffer): string => buf?.toString('hex') ?? 'undefined'
const rnd = (len: number): Buffer => Buffer.from(randomBytes(len))
const page = (body: Buffer, no: number): Buffer => body.subarray(no * 4, no * 4 + 4)

class Known extends Error {}

const stats = { fail: 0, known: 0, pass: 0, rfRetries: 0 }
let scope = ''

/** Run one check: a thrown `Known` is a documented firmware limitation, any other error a failure. */
async function check (name: string, fn: () => Promise<string | undefined | void>): Promise<void> {
  try {
    const note = await fn()
    stats.pass++
    console.log(`  ok    ${name}${_.isString(note) ? `: ${note}` : ''}`)
  } catch (err) {
    if (err instanceof Known) {
      stats.known++
      console.log(`  KNOWN ${name}: ${err.message}`)
      return
    }
    if (err?.linkDead === true) throw err
    stats.fail++
    console.log(`  FAIL  [${scope}] ${name}: ${err.message}`)
  }
}

function eq (actual: unknown, expected: unknown, what = 'value'): void {
  const fmt = (val: unknown): unknown => Buffer.isBuffer(val) ? hex(val) : val
  if (!_.isEqual(fmt(actual), fmt(expected))) throw new Error(`${what} is ${fmt(actual)}, expected ${fmt(expected)}`)
}

function eqPages (actual: Buffer, expected: Buffer): void {
  if (actual.length !== expected.length) throw new Error(`${actual.length / 4} pages, expected ${expected.length / 4}`)
  const diff = _.filter(_.range(actual.length / 4), no => !page(actual, no).equals(page(expected, no)))
  if (diff.length > 0) throw new Error(`${diff.length} pages differ: ${diff.slice(0, 4).map(no => `${no}:${hex(page(actual, no))}≠${hex(page(expected, no))}`).join(' ')}`)
}

function isRfErr (err: any): boolean {
  const cause = err?.cause ?? err
  return RF_ERRS.has(cause?.status) && cause?.data?.resp?.length !== 1
}

let rfStreak = 0
/** Retry an exchange the RF link dropped; a refusal by the tag is returned as is. */
async function rf<T> (fn: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      const result = await fn()
      rfStreak = 0
      return result
    } catch (err) {
      if (!isRfErr(err) || i >= RF_RETRY) throw err
      stats.rfRetries++
      if (++rfStreak >= 20) throw Object.assign(new Error('the RF link is dead, move the devices front to front and run again'), { linkDead: true })
    }
  }
}

/** The tag's answer to a raw WRITE, `ACK` or `NAK xx`, which `mfuWritePage()` turns into a throw. */
async function rawWrite (reader: ChameleonUltra, no: number, data: Buffer): Promise<string> {
  const resp = await rf(async () => await reader.cmdHf14aRaw({ appendCrc: true, autoSelect: true, data: Buffer.concat([Buffer.of(0xA2, no), data]) }))
  return resp.length === 1 && resp[0] === 0x0A ? 'ACK' : `NAK ${hex(resp)}`
}

async function rejects (fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn()
  } catch (err) {
    return err.message
  }
  throw new Error('resolved, expected a rejection')
}

async function openDevice (id: string | undefined, fallback: number): Promise<ChameleonUltra> {
  const devices = _.sortBy(await SerialPortAdapter.listDevices(), 'path') // the listing order is not stable
  const found = _.isNil(id) ? devices[fallback] : _.find(devices, d => d.path.includes(id) || (d.serialNumber ?? '').includes(id))
  if (_.isNil(found)) throw new Error(`device ${id ?? `#${fallback + 1}`} not found among: ${devices.map(d => d.path).join(', ') || 'none'}`)
  const ultra = new ChameleonUltra()
  await ultra.use(new SerialPortAdapter(), { path: found.path })
  ultra.emitter.on('error', () => {}) // retried or reported by the checks
  console.log(`${fallback === 0 ? 'reader  ' : 'emulator'} ${found.path} (${await ultra.cmdGetGitVersion()})`)
  return ultra
}

interface Emulated {
  body: Buffer
  key?: Buffer
  pack?: Buffer
  uid: Buffer
}

async function main (): Promise<void> {
  const reader = await openDevice(args.reader, 0)
  const emu = await openDevice(args.emu, 1)
  if (reader === emu) throw new Error('--reader and --emu must be different devices')
  const emuActive = await emu.cmdSlotGetActive()
  const slotInfo = (await emu.cmdSlotGetInfo())[SLOT]
  if (slotInfo.hfTagType !== TagType.UNDEFINED) throw new Error(`HF of emulator slot ${SLOT + 1} holds ${TagType[slotInfo.hfTagType]}, pick an empty one with --slot`)
  const otherSlot = emuActive !== SLOT ? emuActive : (SLOT + 1) % 8

  let restored = false
  const restore = async (): Promise<void> => {
    if (restored) return
    restored = true
    const errs: string[] = []
    const step = async (name: string, fn: () => Promise<unknown>): Promise<void> => { await fn().catch(err => { errs.push(`${name}: ${err.message}`) }) }
    await step('reader mode', async () => { await reader.cmdChangeDeviceMode(DeviceMode.TAG) })
    await step('emulator mode', async () => { await emu.cmdChangeDeviceMode(DeviceMode.TAG) })
    await step('clear slot', async () => { await emu.cmdSlotDeleteFreqType(SLOT, FreqType.HF) })
    await step('disable slot', async () => { await emu.cmdSlotSetEnable(SLOT, FreqType.HF, false) })
    await step('active slot', async () => { await emu.cmdSlotSetActive(emuActive) })
    await step('save', async () => { await emu.cmdSlotSaveSettings() })
    console.log(errs.length === 0 ? `restored: slot ${SLOT + 1} cleared, active slot ${emuActive + 1}` : `RESTORE FAILED: ${errs.join('; ')}`)
    await reader.disconnect()
    await emu.disconnect()
  }
  process.once('SIGINT', () => { void restore().finally(() => process.exit(130)) })

  /** Load a random dump of a tag type onto the slot, its write mode last so a shadow mode does not drop it. */
  async function emulate (tagType: TagType, opts: { auth0?: number, authlim?: number, detection?: boolean, magic?: boolean, nfcCntEn?: boolean, prot?: boolean, write?: MfuEmuWriteMode } = {}): Promise<Emulated> {
    const firstCfgPage = MfuFirstCfgPageByTagType.get(tagType) ?? 0
    const uid = Buffer.concat([Buffer.of(0x04), rnd(6)])
    const key = firstCfgPage > 0 ? rnd(4) : undefined
    const pack = firstCfgPage > 0 ? rnd(2) : undefined
    let body = ChameleonUltra.mfuGenBlankDump({ key, pack, tagType: tagType as MfuTagTypeWithCfgPages, uid }) // key and pack are undefined without cfg pages
    const userEnd = firstCfgPage > 0 ? firstCfgPage - (_.includes([TagType.MF0_UL11, TagType.NTAG_210], tagType) ? 0 : 1) : tagType === TagType.MF0_ICU2 ? 0x28 : MfuMaxPage.get(tagType) ?? 0
    body.set(rnd((userEnd - 4) * 4), 16)
    if (firstCfgPage > 0) {
      const cfg = ChameleonUltra.mfuDumpToCfg({ body, tagType: tagType as MfuTagTypeWithCfgPages })
      body = ChameleonUltra.mfuDumpFromCfg({
        body,
        cfg: { ...cfg, auth0: opts.auth0 ?? cfg.auth0, authlim: opts.authlim ?? 0, nfcCntEn: opts.nfcCntEn ?? false, prot: opts.prot ?? false },
        tagType: tagType as MfuTagTypeWithCfgPages,
      })
    }
    const step = async (name: string, fn: () => Promise<unknown>): Promise<void> => {
      await fn().catch(err => { throw new Error(`emulate ${TagType[tagType]}, ${name}: ${err.message}`) })
    }
    await step('reader to tag mode', async () => { await reader.cmdChangeDeviceMode(DeviceMode.TAG) })
    await step('emulator to tag mode', async () => { await emu.cmdChangeDeviceMode(DeviceMode.TAG) })
    await step('reset slot', async () => { await emu.slotChangeTagTypeAndActive(SLOT, tagType) })
    await step('magic mode', async () => { await emu.cmdMfuSetEmuMagicMode(opts.magic ?? false) })
    await step('detection', async () => { await emu.cmdMfuSetEmuDetectionEnable(opts.detection ?? false) })
    await step('UID', async () => { await emu.cmdHf14aSetAntiCollData({ ...(await emu.cmdHf14aGetAntiCollData())!, uid }) })
    await step('dump', async () => { await emu.mfuWriteEmuDump(body) })
    await step('save', async () => { await emu.cmdSlotSaveSettings() })
    await step('write mode', async () => { await emu.cmdMfuSetEmuWriteMode(opts.write ?? MfuEmuWriteMode.NORMAL) })
    await step('reader to reader mode', async () => { await reader.cmdChangeDeviceMode(DeviceMode.READER) })
    return { body, key, pack, uid }
  }

  /** Read a dump over RF: the pages up to the first one that was not read. */
  async function readDump (end: number, key?: Buffer): Promise<Buffer> {
    const { data, success } = await reader.mfuReadDump({ end, key, maxRetry: RF_RETRY })
    const failed = success.indexOf(false)
    return data.subarray(0, (failed < 0 ? success.length : failed) * 4)
  }

  try {
    scope = 'link'
    console.log('== link')
    await emulate(TagType.NTAG_213)
    let scans = 0
    for (let i = 0; i < 10; i++) if (await reader.cmdHf14aScan().then(() => true, () => false)) scans++
    if (scans < 5) throw new Error(`only ${scans}/10 scans succeeded, move the devices front to front and run again`)
    console.log(`  ${scans}/10 scans`)

    if (GROUPS.has('product')) await groupProduct()
    if (GROUPS.has('protect')) await groupProtect()
    if (GROUPS.has('writeMode')) await groupWriteMode()
    if (GROUPS.has('magic')) await groupMagic()
    if (GROUPS.has('retry')) await groupRetry()
  } finally {
    console.log(`\npass ${stats.pass}, known ${stats.known}, fail ${stats.fail}, RF retries ${stats.rfRetries}`)
    await restore()
  }

  async function groupProduct (): Promise<void> {
    for (const tagType of TAG_TYPES) {
      scope = TagType[tagType]
      console.log(`== product ${scope}`)
      const feature = MfuTagFeatureByTagType.get(tagType)!
      const maxPage = MfuMaxPage.get(tagType)!
      const firstCfgPage = MfuFirstCfgPageByTagType.get(tagType) ?? 0
      const isNtagCounter = feature.counterAddrs.length === 1
      const { body, key, pack, uid } = await emulate(tagType, { nfcCntEn: isNtagCounter })
      const signature = rnd(32)
      const counters = feature.counterAddrs.map((_addr, idx) => 0x010203 + idx)

      await check('emulator holds every page', async () => { eq(await emu.cmdMfuGetEmuPageSize(), maxPage, 'page count') })
      await check('emulator dump round trip', async () => { eqPages(await emu.mfuReadEmuDump(), body) })
      if (feature.hasSignature) await check('emulator signature', async () => { await emu.cmdMfuSetEmuSignature(signature); eq(await emu.cmdMfuGetEmuSignature(), signature) })
      for (const [idx, addr] of feature.counterAddrs.entries()) {
        await check(`emulator counter${addr} at slot index ${idx}`, async () => {
          await emu.cmdMfuSetEmuCounter({ addr: idx, counter: counters[idx], resetTearing: true })
          eq((await emu.cmdMfuGetEmuCounter(idx)).counter, counters[idx])
        })
      }

      await check('scan', async () => { eq((await rf(async () => await reader.cmdHf14aScan()))[0].uid, uid, 'uid') })
      await check('detect tag type', async () => {
        const expected = NXP_TYPE.get(tagType)!
        // mfuDetectTagType() reads an RF dropout as no answer, so a dropout can turn into another type
        const tries = []
        for (let i = 0; i < 3; i++) {
          const actual = await rf(async () => await reader.mfuDetectTagType())
          tries.push(NxpMfuType[actual])
          if (actual === expected) return i > 0 ? `after ${tries.join(', ')}` : undefined
        }
        throw new Error(`${tries.join(', ')}, expected ${NxpMfuType[expected]}`)
      })
      await check('read dump', async () => {
        const expected = Buffer.from(body)
        if (firstCfgPage > 0) expected.fill(0, (firstCfgPage + 2) * 4) // PWD and PACK read as zeros
        if (tagType === TagType.MF0_ICU2) expected.fill(0, 0x2C * 4) // so do the 3DES key pages
        const started = Date.now()
        eqPages(await readDump(maxPage), expected)
        return `${maxPage} pages in ${Date.now() - started}ms`
      })
      if (feature.hasVersion) await check('version', async () => { eq(await rf(async () => await reader.mfuGetVersion()), await emu.cmdMfuGetEmuVersion()) })
      if (feature.hasSignature) await check('signature', async () => { eq(await rf(async () => await reader.mfuReadSignature()), signature) })
      if (firstCfgPage > 0) await check('fast read', async () => { eqPages(await rf(async () => await reader.mfuFastReadPages({ start: 4, end: 15 })), body.subarray(16, 64)) })
      for (const [idx, addr] of feature.counterAddrs.entries()) {
        await check(`counter${addr}`, async () => {
          await emu.cmdMfuSetEmuCounter({ addr: idx, counter: counters[idx], resetTearing: true })
          const actual = await rf(async () => await reader.mfuReadCounter({ addr }))
          // NTAG may count the READ_CNT's own field-up
          const accepted = isNtagCounter ? [counters[idx], counters[idx] + 1] : [counters[idx]]
          if (_.includes(accepted, actual)) return
          const swapped = (n: number): number => Buffer.from([n & 0xFF, (n >> 8) & 0xFF, n >> 16]).readUIntBE(0, 3)
          if (_.some(accepted, n => swapped(n) === actual)) throw new Known(`emulator answers READ_CNT MSB first: 0x${actual.toString(16)} for 0x${counters[idx].toString(16)}`)
          throw new Error(`0x${actual.toString(16)}, expected 0x${counters[idx].toString(16)}`)
        })
        if (!isNtagCounter) await check(`tearing${addr}`, async () => { eq(await rf(async () => await reader.mfuReadTearing({ addr })), 0xBD) })
      }
      if (!_.isNil(key)) {
        await check('auth with the right key', async () => { eq(await rf(async () => await reader.mfuAuth({ key })), pack, 'PACK') })
        await check('auth with a wrong key is refused', async () => await rejects(async () => await rf(async () => await reader.mfuAuth({ key: Buffer.from('DEADBEEF', 'hex') }))))
      }
      await check('write page', async () => {
        const data = rnd(4)
        await rf(async () => { await reader.mfuWritePage({ data, start: 5 }) })
        eq((await rf(async () => await reader.mfuReadPages({ start: 5 }))).subarray(0, 4), data, 'read back')
        eq(await emu.cmdMfuReadEmuPage(5), data, 'emulator page')
      })
      await check('write plan of user memory', async () => {
        const next = Buffer.from(body)
        next.set(rnd((Math.min(maxPage, firstCfgPage > 0 ? firstCfgPage : maxPage) - 4) * 4), 16)
        const plan = ChameleonUltra.mfuDumpToWritePlan({ body: next, tagType })
        for (const { data, page: no } of plan.pages) await rf(async () => { await reader.mfuWritePage({ data, start: no }) })
        const actual = await emu.mfuReadEmuDump()
        const wrong = plan.pages.filter(({ data, page: no }) => !page(actual, no).equals(data))
        if (wrong.length > 0) {
          // tell a write that missed from a read-back that is off
          const viaRf = await Promise.all(wrong.slice(0, 3).map(async ({ page: no }) => hex((await rf(async () => await reader.mfuReadPages({ start: no }))).subarray(0, 4))))
          throw new Error(`${wrong.length} pages differ, ${wrong.slice(0, 3).map(({ data, page: no }, i) => `page ${no}: wrote ${hex(data)}, emulator ${hex(page(actual, no))}, RF ${viaRf[i]}`).join('; ')}`)
        }
        return `${plan.pages.length} pages`
      })
      await check('file formats round trip', async () => {
        const dump = await emu.mfuReadEmuDump()
        for (const [name, file] of [
          ['EML', ChameleonUltra.mfuDumpToEml({ body: dump })],
          ['PM3 bin', ChameleonUltra.mfuDumpToPm3Bin({ body: dump })],
          ['PM3 json', JSON.stringify(ChameleonUltra.mfuDumpToPm3Json({ body: dump }))],
        ] as const) {
          try {
            eqPages(ChameleonUltra.mfuDumpFromFile(file).body, dump)
          } catch (err) {
            throw new Error(`${name}: ${err.message}`)
          }
        }
      })
    }
  }

  async function groupProtect (): Promise<void> {
    for (const tagType of [TagType.NTAG_213, TagType.NTAG_215, TagType.MF0_UL21]) {
      scope = `${TagType[tagType]} protect`
      console.log(`== ${scope}`)
      const maxPage = MfuMaxPage.get(tagType)!
      const firstCfgPage = MfuFirstCfgPageByTagType.get(tagType)!
      for (const prot of [false, true]) {
        const { body, key } = await emulate(tagType, { auth0: 0x10, detection: true, prot })
        await check(`prot=${prot} read without key`, async () => { eq((await readDump(maxPage)).length / 4, prot ? 0x10 : maxPage, 'pages') })
        await check(`prot=${prot} write without key is refused`, async () => {
          eq(await rawWrite(reader, 0x10, rnd(4)), 'NAK 00', 'answer')
          eq(await emu.cmdMfuReadEmuPage(0x10), page(body, 0x10), 'emulator page')
          return await rejects(async () => { await reader.mfuWritePage({ data: rnd(4), start: 0x10 }) })
        })
        await check(`prot=${prot} read with key`, async () => {
          const expected = Buffer.from(body)
          expected.fill(0, (firstCfgPage + 2) * 4)
          eqPages(await readDump(maxPage, key), expected)
        })
        await check(`prot=${prot} write with key`, async () => {
          const data = rnd(4)
          await rf(async () => { await reader.mfuWritePage({ data, key, start: 0x10 }) })
          eq(await emu.cmdMfuReadEmuPage(0x10), data)
        })
        await check(`prot=${prot} detection log has the key`, async () => {
          const logs = await emu.cmdMfuGetEmuDetectionLogs(0)
          if (!logs.some(log => log.equals(key!))) throw new Error(`${logs.length} logs without ${hex(key)}`)
          return `${await emu.cmdMfuGetEmuDetectionCount()} logs`
        })
      }
      await check('AUTHLIM locks the key out until reset', async () => {
        const { key, pack } = await emulate(tagType, { auth0: 0x10, authlim: 3 })
        for (let i = 0; i < 3; i++) await rejects(async () => await rf(async () => await reader.mfuAuth({ key: Buffer.from('DEADBEEF', 'hex') })))
        await rejects(async () => await rf(async () => await reader.mfuAuth({ key: key! })))
        eq(await emu.cmdMfuResetEmuAuthFailedCounter(), 3, 'failed count')
        eq(await rf(async () => await reader.mfuAuth({ key: key! })), pack, 'PACK after reset')
      })
    }
  }

  async function groupWriteMode (): Promise<void> {
    const expected: Array<[MfuEmuWriteMode, string, 'new' | 'old', 'new' | 'old']> = [
      [MfuEmuWriteMode.NORMAL, 'ACK', 'new', 'new'],
      [MfuEmuWriteMode.DENIED, 'NAK 00', 'old', 'old'],
      [MfuEmuWriteMode.DECEIVE, 'ACK', 'old', 'old'],
      [MfuEmuWriteMode.SHADOW, 'ACK', 'new', 'old'],
      [MfuEmuWriteMode.SHADOW_REQ, 'ACK', 'new', 'new'], // the reload saves the writes, then turns SHADOW
    ]
    for (const tagType of [TagType.NTAG_213, TagType.MF0_ICU1]) {
      scope = `${TagType[tagType]} write mode`
      console.log(`== ${scope}`)
      for (const [mode, answer, now, afterReload] of expected) {
        await check(`${MfuEmuWriteMode[mode]}: ${answer}, ${now} now, ${afterReload} after reload`, async () => {
          const { body } = await emulate(tagType, { write: mode })
          // SHADOW is only requested until the slot is saved, and the save before it would keep the RF writes
          if (mode === MfuEmuWriteMode.SHADOW) await emu.cmdSlotSaveSettings()
          eq(await emu.cmdMfuGetEmuWriteMode(), mode, 'write mode')
          const data = rnd(4)
          const which = (buf: Buffer): string => buf.equals(data) ? 'new' : buf.equals(page(body, 6)) ? 'old' : hex(buf)
          eq(await rawWrite(reader, 6, data), answer, 'answer')
          eq(which((await rf(async () => await reader.mfuReadPages({ start: 6 }))).subarray(0, 4)), now, 'reader sees')
          eq(which(await emu.cmdMfuReadEmuPage(6)), now, 'emulator holds')
          await reader.cmdChangeDeviceMode(DeviceMode.TAG)
          await emu.cmdSlotSetActive(otherSlot)
          await emu.cmdSlotSetActive(SLOT)
          eq(which(await emu.cmdMfuReadEmuPage(6)), afterReload, 'after reload')
        })
      }
    }
  }

  async function groupMagic (): Promise<void> {
    for (const tagType of [TagType.NTAG_213, TagType.MF0_ICU1, TagType.MF0_UL11]) {
      scope = `${TagType[tagType]} magic`
      console.log(`== ${scope}`)
      await check('UID write refused without magic', async () => {
        const { uid } = await emulate(tagType)
        eq(await rawWrite(reader, 0, rnd(4)), 'NAK 00', 'answer')
        eq((await rf(async () => await reader.cmdHf14aScan()))[0].uid, uid, 'uid')
      })
      const { body } = await emulate(tagType, { magic: true })
      const uid = Buffer.concat([Buffer.of(0x04), rnd(6)])
      const next = ChameleonUltra.mfuGenUidPages({ body: Buffer.from(body), uid })
      await check('whole write plan with magic', async () => {
        eq(await emu.cmdMfuGetEmuMagicMode(), true, 'magic mode')
        const before = await reader.cmdHf14aGetSettings()
        const plan = ChameleonUltra.mfuDumpToWritePlan({ body: next, cfgPages: true, oneWayPages: true, tagType, uidPages: true })
        await reader.hf14aWithSettings({ bcc: Hf14aBccMode.BLOCK0 }, async () => {
          for (const { data, page: no } of plan.pages) await rf(async () => { await reader.mfuWritePage({ data, start: no }) })
        })
        eq(await reader.cmdHf14aGetSettings(), before, 'reader 14a settings')
        eqPages(await emu.mfuReadEmuDump(), next)
        return `${plan.pages.length} pages`
      })
      await check('anti-collision follows the new UID pages', async () => {
        const actual = (await rf(async () => await reader.cmdHf14aScan()))[0].uid
        if (!actual.equals(uid)) throw new Known(`firmware keeps answering ${hex(actual)}, not ${hex(uid)} from pages 0-2`)
      })
    }
  }

  async function groupRetry (): Promise<void> {
    scope = 'retry'
    console.log('== retry: NTAG_216 read 10 times each')
    const maxPage = MfuMaxPage.get(TagType.NTAG_216)!
    await emulate(TagType.NTAG_216)
    for (const maxRetry of [0, 3]) {
      await check(`mfuReadDump maxRetry=${maxRetry}`, async () => {
        let full = 0
        for (let i = 0; i < 10; i++) if ((await reader.mfuReadDump({ end: maxPage, maxRetry })).success.every(ok => ok)) full++
        return `${full}/10 complete`
      })
    }
  }
}

main().then(() => {
  process.exit(stats.fail > 0 ? 1 : 0)
}).catch(err => {
  console.error(err.message)
  process.exit(2)
})
