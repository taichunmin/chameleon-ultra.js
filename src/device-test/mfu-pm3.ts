/**
 * MIFARE Ultralight / NTAG device test: a ChameleonUltra emulates on a slot, a Proxmark3 (Iceman) reads and writes it.
 *
 * Usage: `yarn tsx src/device-test/mfu-pm3.ts [options]`, see `--help`.
 */
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import * as _ from 'lodash-es'
import {
  Buffer,
  ChameleonUltra,
  DeviceMode,
  FreqType,
  MfuEmuWriteMode,
  MfuFirstCfgPageByTagType,
  MfuMaxPage,
  MfuTagFeatureByTagType,
  TagType,
} from '../index'
import SerialPortAdapter from '../plugin/SerialPortAdapter'
import { type MfuTagTypeWithCfgPages } from '../types'

const HELP = `Usage: yarn tsx src/device-test/mfu-pm3.ts [options]

  --emu <id>      emulator device: a serial path or part of it, default the first ChameleonUltra
  --pm3 <port>    Proxmark3 serial port, default the first one \`pm3 --list\` finds
  --pm3-bin <p>   Proxmark3 client, default proxmark3 on PATH
  --slot <1-8>    emulator slot to use, default 8; its HF half must be empty
  --tag <list>    comma separated TagType names, default all nine
  --help          show this help

Place the Proxmark3 HF antenna on the ChameleonUltra front (LED side). The emulator slot is
cleared and the original active slot is restored when the test ends.`

const { values: args } = parseArgs({
  options: {
    emu: { type: 'string' },
    help: { type: 'boolean', default: false },
    pm3: { type: 'string' },
    'pm3-bin': { type: 'string', default: 'proxmark3' },
    slot: { type: 'string', default: '8' },
    tag: { type: 'string' },
  },
})
if (args.help) {
  console.log(HELP)
  process.exit(0)
}

const SLOT = _.toInteger(args.slot) - 1
const PM3_BIN = args['pm3-bin']
const MFU_TAG_TYPES = [...MfuTagFeatureByTagType.keys()]
const TAG_TYPES = _.isNil(args.tag) ? MFU_TAG_TYPES : args.tag.split(',').map(name => TagType[name as keyof typeof TagType])
if (!_.inRange(SLOT, 0, 8)) throw new Error('--slot must be 1 to 8')
if (TAG_TYPES.some(tagType => !_.includes(MFU_TAG_TYPES, tagType))) throw new Error(`--tag must be among ${MFU_TAG_TYPES.map(t => TagType[t]).join(', ')}`)

/** What `hf mfu info` prints as TYPE for each emulated tag type. */
const PM3_TYPE = new Map<TagType, RegExp>([
  [TagType.MF0_ICU1, /MIFARE Ultralight \(/],
  [TagType.MF0_ICU2, /Ultralight C/],
  [TagType.MF0_UL11, /EV1 48/],
  [TagType.MF0_UL21, /EV1 128/],
  [TagType.NTAG_210, /NTAG 210/],
  [TagType.NTAG_212, /NTAG 212/],
  [TagType.NTAG_213, /NTAG 213/],
  [TagType.NTAG_215, /NTAG 215/],
  [TagType.NTAG_216, /NTAG 216/],
])

// serialport on some macOS + Node versions misses read events while the event loop is idle
setInterval(() => {}, 5)

const hex = (buf?: Buffer): string => buf?.toString('hex') ?? 'undefined'
const rnd = (len: number): Buffer => Buffer.from(randomBytes(len))
const page = (body: Buffer, no: number): Buffer => body.subarray(no * 4, no * 4 + 4)
const sleep = async (ms: number): Promise<void> => { await new Promise(resolve => setTimeout(resolve, ms)) }

class Known extends Error {}

const stats = { fail: 0, known: 0, pass: 0 }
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
    stats.fail++
    console.log(`  FAIL  [${scope}] ${name}: ${err.message}`)
  }
}

function eq (actual: unknown, expected: unknown, what = 'value'): void {
  const fmt = (val: unknown): unknown => Buffer.isBuffer(val) ? hex(val) : val
  if (!_.isEqual(fmt(actual), fmt(expected))) throw new Error(`${what} is ${fmt(actual)}, expected ${fmt(expected)}`)
}

/** Compare pages, skipping those a reader can't read back. */
function eqPages (actual: Buffer, expected: Buffer, skip: number[] = []): void {
  if (actual.length !== expected.length) throw new Error(`${actual.length / 4} pages, expected ${expected.length / 4}`)
  const diff = _.filter(_.range(actual.length / 4), no => !_.includes(skip, no) && !page(actual, no).equals(page(expected, no)))
  if (diff.length > 0) throw new Error(`${diff.length} pages differ: ${diff.slice(0, 4).map(no => `${no}:${hex(page(actual, no))}≠${hex(page(expected, no))}`).join(' ')}`)
}

let pm3Port = args.pm3
/** Run Proxmark3 client commands and return their output without colours. */
function pm3 (...cmds: string[]): string {
  const res = spawnSync(PM3_BIN, [pm3Port ?? '', '-c', cmds.join('; ')], { encoding: 'utf8', timeout: 120_000 })
  if (!_.isNil(res.error)) throw res.error
  const out = res.stdout.replace(/\x1b\[[0-9;]*m/g, '') // eslint-disable-line no-control-regex
  if (out.includes('invalid serial port')) throw new Error(`Proxmark3 port ${pm3Port} is unavailable, is another client using it?`)
  return out
}

/** The bytes of `hf 14a raw` answer lines without their CRC, e.g. `04 3C 33` of `[+] 04 3C 33 ... [ 6A 05 ]`. */
function pm3RawResp (out: string): Buffer[] {
  return _.map([...out.matchAll(/^\[\+\] ((?:[0-9A-F]{2} )+)/gm)], m => Buffer.from(m[1].replace(/\s/g, ''), 'hex'))
}

const DUMP_DIR = mkdtempSync(join(tmpdir(), 'mfu-pm3-'))
/** Dump with `hf mfu dump` and parse the JSON it saves. */
function pm3Dump (name: string, key?: Buffer): ReturnType<typeof ChameleonUltra.mfuDumpFromPm3Json> {
  const file = join(DUMP_DIR, name)
  const out = pm3(`hf mfu dump -f ${file}${_.isNil(key) ? '' : ` -k ${hex(key)}`}`)
  try {
    return ChameleonUltra.mfuDumpFromPm3Json(readFileSync(`${file}.json`))
  } catch (err) {
    throw new Error(`${err.message}: ${_.filter(out.split('\n'), line => /^\[[!#-]\]/.test(line)).join(' | ')}`)
  }
}

async function openEmulator (): Promise<ChameleonUltra> {
  const devices = _.sortBy(await SerialPortAdapter.listDevices(), 'path')
  const found = _.isNil(args.emu) ? devices[0] : _.find(devices, d => d.path.includes(args.emu!) || (d.serialNumber ?? '').includes(args.emu!))
  if (_.isNil(found)) throw new Error(`device ${args.emu ?? ''} not found among: ${devices.map(d => d.path).join(', ') || 'none'}`)
  const ultra = new ChameleonUltra()
  await ultra.use(new SerialPortAdapter(), { path: found.path })
  ultra.emitter.on('error', () => {}) // reported by the checks
  console.log(`emulator ${found.path} (${await ultra.cmdGetGitVersion()})`)
  return ultra
}

function findPm3Port (): void {
  if (_.isNil(pm3Port)) {
    const res = spawnSync('pm3', ['--list'], { encoding: 'utf8' })
    pm3Port = res.stdout?.match(/^\d+: (\S+)/m)?.[1]
    if (_.isNil(pm3Port)) throw new Error('no Proxmark3 found, pass --pm3 <port>')
  }
  const ver = pm3('hw version').match(/Bootrom\.+\s*(\S+)/)?.[1]
  console.log(`pm3      ${pm3Port} (${ver ?? 'unknown version'})`)
}

interface Emulated {
  body: Buffer
  cfgPage: number
  key?: Buffer
  pack?: Buffer
  uid: Buffer
}

async function main (): Promise<void> {
  findPm3Port()
  const emu = await openEmulator()
  const emuActive = await emu.cmdSlotGetActive()
  const slotInfo = (await emu.cmdSlotGetInfo())[SLOT]
  if (slotInfo.hfTagType !== TagType.UNDEFINED) throw new Error(`HF of emulator slot ${SLOT + 1} holds ${TagType[slotInfo.hfTagType]}, pick an empty one with --slot`)

  let restored = false
  const restore = async (): Promise<void> => {
    if (restored) return
    restored = true
    const errs: string[] = []
    const step = async (name: string, fn: () => Promise<unknown>): Promise<void> => { await fn().catch(err => { errs.push(`${name}: ${err.message}`) }) }
    await step('clear slot', async () => { await emu.cmdSlotDeleteFreqType(SLOT, FreqType.HF) })
    await step('disable slot', async () => { await emu.cmdSlotSetEnable(SLOT, FreqType.HF, false) })
    await step('active slot', async () => { await emu.cmdSlotSetActive(emuActive) })
    console.log(errs.length === 0 ? `restored: slot ${SLOT + 1} cleared, active slot ${emuActive + 1}` : `RESTORE FAILED: ${errs.join('; ')}`)
    await emu.disconnect()
  }
  process.once('SIGINT', () => { void restore().finally(() => process.exit(130)) })

  /** Load a random dump of a tag type onto the slot, unsaved to spare the flash. */
  async function emulate (tagType: TagType, opts: { auth0?: number, prot?: boolean } = {}): Promise<Emulated> {
    const cfgPage = MfuFirstCfgPageByTagType.get(tagType) ?? 0
    const uid = Buffer.concat([Buffer.of(0x04), rnd(6)])
    const key = cfgPage > 0 ? rnd(4) : undefined
    const pack = cfgPage > 0 ? rnd(2) : undefined
    let body = ChameleonUltra.mfuGenBlankDump({ key, pack, tagType: tagType as MfuTagTypeWithCfgPages, uid }) // key and pack are undefined without cfg pages
    const userEnd = cfgPage > 0 ? cfgPage - (_.includes([TagType.MF0_UL11, TagType.NTAG_210], tagType) ? 0 : 1) : tagType === TagType.MF0_ICU2 ? 0x28 : MfuMaxPage.get(tagType) ?? 0
    body.set(rnd((userEnd - 4) * 4), 16)
    if (cfgPage > 0) {
      const cfg = ChameleonUltra.mfuDumpToCfg({ body, tagType: tagType as MfuTagTypeWithCfgPages })
      body = ChameleonUltra.mfuDumpFromCfg({
        body,
        cfg: { ...cfg, auth0: opts.auth0 ?? cfg.auth0, authlim: 0, nfcCntEn: false, prot: opts.prot ?? false },
        tagType: tagType as MfuTagTypeWithCfgPages,
      })
    }
    const step = async (name: string, fn: () => Promise<unknown>): Promise<void> => {
      await fn().catch(err => { throw new Error(`emulate ${TagType[tagType]}, ${name}: ${err.message}`) })
    }
    await step('tag mode', async () => { await emu.cmdChangeDeviceMode(DeviceMode.TAG) })
    await step('reset slot', async () => {
      for (let i = 0; ; i++) { // the flash write behind a slot reset fails now and then
        try {
          return await emu.slotChangeTagTypeAndActive(SLOT, tagType)
        } catch (err) {
          if (i < 10) {
            await sleep(1000)
            continue
          }
          throw new Error(`${err.message}, the firmware failed to write its flash: replug the ChameleonUltra and run again`)
        }
      }
    })
    await step('magic mode', async () => { await emu.cmdMfuSetEmuMagicMode(false) })
    await step('UID', async () => { await emu.cmdHf14aSetAntiCollData({ ...(await emu.cmdHf14aGetAntiCollData())!, uid }) })
    await step('dump', async () => { await emu.mfuWriteEmuDump(body) })
    await step('write mode', async () => { await emu.cmdMfuSetEmuWriteMode(MfuEmuWriteMode.NORMAL) })
    return { body, cfgPage, key, pack, uid }
  }

  try {
    scope = 'link'
    console.log('== link')
    await emulate(TagType.NTAG_213)
    const atqa = pm3RawResp(pm3('hf 14a raw -akb 7 52'))[0]
    if (hex(atqa) !== '4400') throw new Error(`REQA got ${hex(atqa)}, expected 4400: place the antennas together, or replug the ChameleonUltra if it persists`)
    console.log('  ATQA 4400')

    for (const tagType of TAG_TYPES) {
      scope = TagType[tagType]
      console.log(`== ${scope}`)
      if (tagType === TagType.MF0_ICU1) await testIcu1()
      else await testTagType(tagType)
    }
  } finally {
    console.log(`\npass ${stats.pass}, known ${stats.known}, fail ${stats.fail}; pm3 dumps in ${DUMP_DIR}`)
    await restore()
  }

  /** pm3 can't identify an emulated MF0_ICU1, so read it with raw READs. */
  async function testIcu1 (): Promise<void> {
    const e = await emulate(TagType.MF0_ICU1)
    await check('hf mfu info', async () => {
      if (/TYPE:/.test(pm3('hf mfu info'))) return
      const resp = pm3RawResp(pm3('hf 14a raw -s 300002a7'))[0] // a READ with a bad CRC
      throw new Known(`pm3 gives up: a READ with a bad CRC got ${_.isNil(resp) ? 'no answer' : `${resp.length} bytes`} instead of a 4-bit NAK`)
    })
    await check('raw READ pages 0-15', async () => {
      const pages: Buffer[] = []
      for (let no = 0; no < 16; no += 4) {
        const resp = pm3RawResp(pm3(`hf 14a raw -sc 30${no.toString(16).padStart(2, '0')}`))[0]
        if (resp?.length !== 16) throw new Error(`READ ${no} got ${hex(resp)}`)
        pages.push(resp.subarray(0, 16))
      }
      eqPages(Buffer.concat(pages), e.body)
      return '16 pages'
    })
  }

  async function testTagType (tagType: TagType): Promise<void> {
    const feature = MfuTagFeatureByTagType.get(tagType)!
    const e = await emulate(tagType)
    const counters: number[] = []
    for (const index of feature.counterAddrs.keys()) { // the slot counts from 0
      counters.push(_.random(0x10000, 0x1FFFF))
      await emu.cmdMfuSetEmuCounter({ addr: index, counter: counters[index], resetTearing: true })
    }

    await check('hf 14a reader UID', async () => {
      const uid = pm3('hf 14a reader').match(/UID:\s*([0-9A-F ]+)/i)?.[1] ?? ''
      eq(Buffer.from(uid.replace(/\s/g, ''), 'hex'), e.uid, 'UID')
    })
    await check('hf mfu info type', async () => {
      const type = pm3('hf mfu info').match(/TYPE:\s*(.*)/)?.[1]?.trim() ?? ''
      if (!PM3_TYPE.get(tagType)!.test(type)) throw new Error(`TYPE: ${type}`)
      return type
    })

    let dump: ReturnType<typeof pm3Dump> | undefined
    await check('hf mfu dump', async () => {
      dump = pm3Dump(scope)
      // PWD and PACK read as zeros, as do the UL-C key pages
      const hidden = tagType === TagType.MF0_ICU2 ? [0x2C, 0x2D, 0x2E, 0x2F] : e.cfgPage > 0 ? [e.cfgPage + 2, e.cfgPage + 3] : []
      eqPages(dump.body, e.body, hidden)
      return `${dump.body.length / 4} pages`
    })
    if (!_.isNil(dump)) {
      const d = dump
      if (feature.hasVersion) await check('dump version', async () => { eq(d.version, await emu.cmdMfuGetEmuVersion(), 'version') })
      if (feature.hasSignature) await check('dump signature', async () => { eq(d.signature, await emu.cmdMfuGetEmuSignature(), 'signature') })
      for (const [index, addr] of feature.counterAddrs.entries()) {
        await check(`dump counter ${addr}`, async () => {
          const actual = d.counters[addr]?.counter
          if (actual === counters[index]) return
          if (actual === new Buffer(3).writeUIntBE(counters[index], 0, 3).readUIntLE(0, 3)) throw new Known(`byte-swapped ${actual.toString(16)}, the firmware sends READ_CNT MSB first`)
          throw new Error(`counter is ${actual?.toString(16)}, expected ${counters[index].toString(16)}`)
        })
      }
    }

    await check('hf mfu wrbl page 4', async () => {
      const data = rnd(4)
      pm3(`hf mfu wrbl -b 4 -d ${hex(data)}`)
      eq(await emu.cmdMfuReadEmuPage(4), data, 'emulator page 4')
    })
    await check('hf mfu rdbl page 4', async () => {
      const data = rnd(4)
      await emu.cmdMfuWriteEmuPage(4, data)
      const actual = pm3('hf mfu rdbl -b 4').match(/04\/0x04\s*\|\s*([0-9A-F ]{11})/i)?.[1] ?? ''
      eq(Buffer.from(actual.replace(/\s/g, ''), 'hex'), data, 'pm3 page 4')
    })

    if (e.cfgPage === 0) return
    const p = await emulate(tagType, { auth0: 4, prot: true })
    await check('protected dump without key stops at AUTH0', async () => {
      const pages = pm3Dump(`${scope}-nokey`).body.length / 4
      eq(pages, 4, 'pages')
    })
    await check('protected dump with key', async () => {
      const d = pm3Dump(`${scope}-key`, p.key)
      eqPages(d.body, p.body, [p.cfgPage + 2, p.cfgPage + 3])
      eq(page(d.body, p.cfgPage + 3).subarray(0, 2), p.pack, 'PACK') // pm3 fills it in from the auth answer
      return `${d.body.length / 4} pages, PACK ok`
    })
    await check('wrbl with key', async () => {
      const data = rnd(4)
      pm3(`hf mfu wrbl -b 5 -d ${hex(data)} -k ${hex(p.key)}`)
      eq(await emu.cmdMfuReadEmuPage(5), data, 'emulator page 5')
    })
    await check('wrbl with wrong key refused', async () => {
      const before = await emu.cmdMfuReadEmuPage(6)
      const key = Buffer.from(p.key!)
      key[0] ^= 0xFF
      pm3(`hf mfu wrbl -b 6 -d 00000000 -k ${hex(key)}`)
      eq(await emu.cmdMfuReadEmuPage(6), before, 'emulator page 6')
    })
  }
}

main().then(() => {
  process.exit(stats.fail > 0 ? 1 : 0)
}, err => {
  console.error(`ABORT: ${err.message}`)
  process.exit(2)
})
