import { Buffer } from '@taichunmin/buffer'
import crc16a from '@taichunmin/crc/crc16a'
import * as _ from 'lodash-es'
import { EmvTags } from './EmvTags'
import {
  type EmvApduPair,
  type EmvDumpSummary,
  type EmvDumpToJsonOpts,
  type EmvStaticResponse,
  type EmvTagFormat,
  type EmvTerminalData,
} from './types'

/** `2PAY.SYS.DDF01`, the name of the contactless Proximity Payment System Environment. */
export const EMV_PPSE_NAME = /* @__PURE__ */ Buffer.from('2PAY.SYS.DDF01')

const SW_OK = 0x9000

// PM3 `$.ApplicationData` names, client/src/emv/emvjson.c
const EmvAppDataName = /* @__PURE__ */ new Map<number, string>([
  [0x82, 'AIP'],
  [0x94, 'AFL'],
  [0x5A, 'PAN'],
  [0x5F34, 'PANSeqNo'],
  [0x5F24, 'ExpirationDate'],
  [0x5F25, 'EffectiveDate'],
  [0x5F28, 'IssuerCountryCode'],
  [0x50, 'ApplicationLabel'],
  [0x9F08, 'VersionNumber'],
  [0x9F42, 'CurrencyCode'],
  [0x5F2D, 'LanguagePreference'],
  [0x87, 'PriorityIndicator'],
  [0x9F36, 'ATC'],
  [0x5F20, 'CardholderName'],
  [0x9F38, 'PDOL'],
  [0x8C, 'CDOL1'],
  [0x8D, 'CDOL2'],
  [0x9F07, 'AUC'],
  [0x9F6C, 'CTQ'],
  [0x8E, 'CVMList'],
  [0x9F0D, 'IACDefault'],
  [0x9F0E, 'IACDeny'],
  [0x9F0F, 'IACOnline'],
  [0x8F, 'CertificationAuthorityPublicKeyIndex'],
  [0x9F32, 'IssuerPublicKeyExponent'],
  [0x92, 'IssuerPublicKeyRemainder'],
  [0x90, 'IssuerPublicKeyCertificate'],
  [0x9F47, 'ICCPublicKeyExponent'],
  [0x9F46, 'ICCPublicKeyCertificate'],
])
const EmvAppDataTag = /* @__PURE__ */ new Map(_.map([...EmvAppDataName], ([tag, name]) => [name, tag]))

/** @hidden */
export function toSpacedHex (buf: Buffer): string {
  return _.join(_.map([...buf], b => _.padStart(b.toString(16).toUpperCase(), 2, '0')), ' ')
}

/** @hidden */
export function hexToBuf (hex: unknown, name: string): Buffer {
  if (!_.isString(hex)) throw new TypeError(`${name} must be a hex string`)
  const str = hex.replace(/\s+/g, '')
  if (!/^(?:[0-9a-fA-F]{2})*$/.test(str)) throw new TypeError(`${name} must be a hex string`)
  return Buffer.from(str, 'hex')
}

function uintToBuf (num: number): Buffer {
  const bytes: number[] = []
  do {
    bytes.unshift(num & 0xFF)
    num = Math.floor(num / 256)
  } while (num > 0)
  return Buffer.from(bytes)
}

/**
 * A BER-TLV data object as used by EMV.
 * @example
 * ```js
 * const { EmvTlv, Buffer } = window.ChameleonUltraJS
 * const [fci] = EmvTlv.parse(Buffer.from('6F0F840E325041592E5359532E4444463031', 'hex'))
 * console.log(fci.tagHex, fci.children[0].name) // 6F Dedicated File (DF) Name
 * ```
 */
export class EmvTlv {
  /** The tag number, e.g. `0x9F38`. */
  tag: number
  /** The raw value bytes. For a constructed object it is the encoded children. */
  value: Buffer
  /** The parsed children of a constructed object, `null` for primitive objects or unparsable values. */
  children: EmvTlv[] | null

  constructor (tag: number, value: Buffer, children: EmvTlv[] | null = null) {
    ;[this.tag, this.value, this.children] = [tag, value, children]
  }

  /**
   * Create a constructed object from its children.
   * @param tag - The tag number.
   * @param children - The children objects.
   */
  static fromChildren (tag: number, children: EmvTlv[]): EmvTlv {
    return new EmvTlv(tag, Buffer.concat(_.map(children, c => c.toBuffer())), children)
  }

  /**
   * Whether the tag is a constructed tag (bit 6 of the first tag byte).
   * @param tag - The tag number.
   */
  static isConstructedTag (tag: number): boolean {
    return (uintToBuf(tag)[0] & 0x20) !== 0
  }

  /**
   * Encode the length field of BER-TLV.
   * @param len - The length.
   */
  static encodeLength (len: number): Buffer {
    if (len < 0x80) return Buffer.of(len)
    const buf = uintToBuf(len)
    return Buffer.concat([Buffer.of(0x80 | buf.length), buf])
  }

  /**
   * Parse a sequence of BER-TLV objects. Padding bytes `0x00` and `0xFF` between objects are skipped, but `0xFF` followed by a tag byte starts a tag (e.g. `FF8101`).
   * @param buf - The bytes to parse.
   * @returns The parsed objects.
   * @throws When the bytes are not valid BER-TLV.
   */
  static parse (buf: Buffer): EmvTlv[] {
    if (!Buffer.isBuffer(buf)) throw new TypeError('buf must be a Buffer')
    const tlvs: EmvTlv[] = []
    let i = 0
    while (i < buf.length) {
      if (buf[i] === 0x00 || (buf[i] === 0xFF && [undefined, 0x00, 0xFF].includes(buf[i + 1]))) { i++; continue }
      const tagStart = i
      if ((buf[i++] & 0x1F) === 0x1F) {
        while (i < buf.length && (buf[i] & 0x80) !== 0) i++
        i++
      }
      if (i > buf.length || i - tagStart > 4) throw new Error('Invalid TLV tag')
      const tag = buf.readUIntBE(tagStart, i - tagStart)
      if (i >= buf.length) throw new Error('Invalid TLV length')
      let len = buf[i++]
      if (len & 0x80) {
        const lenBytes = len & 0x7F
        if (lenBytes < 1 || lenBytes > 3 || i + lenBytes > buf.length) throw new Error('Invalid TLV length')
        len = buf.readUIntBE(i, lenBytes)
        i += lenBytes
      }
      if (i + len > buf.length) throw new Error('Invalid TLV value')
      const value = buf.subarray(i, i + len)
      i += len
      let children: EmvTlv[] | null = null
      if (EmvTlv.isConstructedTag(tag)) {
        try { children = EmvTlv.parse(value) } catch { children = null }
      }
      tlvs.push(new EmvTlv(tag, value, children))
    }
    return tlvs
  }

  /** The tag as uppercase hex without spaces, e.g. `9F38`. */
  get tagHex (): string { return uintToBuf(this.tag).toString('hex').toUpperCase() }

  /** The tag name from the EMV tag dictionary. */
  get name (): string | undefined { return EmvTags.get(this.tag)?.[0] }

  /** The value format from the EMV tag dictionary, `generic` for unknown tags. */
  get format (): EmvTagFormat { return EmvTags.get(this.tag)?.[1] ?? 'generic' }

  /** Whether this object is constructed. */
  get isConstructed (): boolean { return EmvTlv.isConstructedTag(this.tag) }

  /** Encode this object to BER-TLV bytes. */
  toBuffer (): Buffer {
    return Buffer.concat([uintToBuf(this.tag), EmvTlv.encodeLength(this.value.length), this.value])
  }

  /**
   * Depth-first search for the first object with the tag, including itself.
   * @param tag - The tag number.
   */
  find (tag: number): EmvTlv | undefined {
    if (this.tag === tag) return this
    for (const child of this.children ?? []) {
      const found = child.find(tag)
      if (!_.isNil(found)) return found
    }
  }
}

/**
 * Parse a Data Object List (DOL), e.g. PDOL `9F38`.
 * @param buf - The DOL bytes.
 * @returns The tags and lengths requested.
 */
export function emvParseDol (buf: Buffer): Array<{ tag: number, length: number }> {
  const entries: Array<{ tag: number, length: number }> = []
  let i = 0
  while (i < buf.length) {
    const tagStart = i
    if ((buf[i++] & 0x1F) === 0x1F) {
      while (i < buf.length && (buf[i] & 0x80) !== 0) i++
      i++
    }
    if (i >= buf.length) throw new Error('Invalid DOL')
    entries.push({ tag: buf.readUIntBE(tagStart, i - tagStart), length: buf[i++] })
  }
  return entries
}

/**
 * Build the data for a DOL from Terminal Data. Missing tags are zero-filled.
 * @param dol - The DOL bytes.
 * @param terminalData - The Terminal Data, keyed by tag hex.
 */
export function emvBuildDolData (dol: Buffer, terminalData: EmvTerminalData): Buffer {
  const data = _.mapKeys(terminalData, (v, k) => k.replace(/\s+/g, '').toUpperCase())
  return Buffer.concat(_.map(emvParseDol(dol), ({ tag, length }) => {
    const val = data[uintToBuf(tag).toString('hex').toUpperCase()] ?? new Buffer()
    const buf = Buffer.alloc(length)
    if (EmvTags.get(tag)?.[1] === 'numeric') {
      const src = val.subarray(Math.max(0, val.length - length))
      buf.set(src, length - src.length)
    } else buf.set(val.subarray(0, length))
    return buf
  }))
}

/**
 * The default Terminal Data from Proxmark3 `emv_defparams.json`, with today's date and a random unpredictable number.
 */
export function emvDefaultTerminalData (): EmvTerminalData {
  const now = new Date()
  const date = Buffer.from(_.map([now.getFullYear() % 100, now.getMonth() + 1, now.getDate()], n => _.padStart(`${n}`, 2, '0')).join(''), 'hex')
  return {
    '9A': date,
    '9C': Buffer.from('00', 'hex'),
    '9F02': Buffer.from('000000000100', 'hex'),
    '5F2A': Buffer.from('0980', 'hex'),
    '9F1A': Buffer.from('7275', 'hex'),
    '9F66': Buffer.from('26000000', 'hex'),
    '9F37': Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(4))),
    '9F6A': Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(4))),
  }
}

function respSw (resp: Buffer): number {
  return resp.length >= 2 ? resp.readUInt16BE(resp.length - 2) : 0
}

function parseRespTemplate (resp: Buffer): EmvTlv | null {
  if (respSw(resp) !== SW_OK) return null
  try {
    return EmvTlv.parse(resp.subarray(0, -2))[0] ?? null
  } catch {
    return null
  }
}

function tlvToFlatJson (tlv: EmvTlv): Record<string, string> {
  return _.omitBy({
    name: tlv.name,
    tag: toSpacedHex(uintToBuf(tlv.tag)),
    length: toSpacedHex(uintToBuf(tlv.value.length)),
    value: toSpacedHex(tlv.value),
  }, _.isNil) as Record<string, string>
}

function tlvToTreeJson (tlv: EmvTlv, appData: Record<string, string>): Record<string, unknown> {
  const appDataName = EmvAppDataName.get(tlv.tag)
  if (!_.isNil(appDataName)) appData[appDataName] = toSpacedHex(tlv.value)
  const json: Record<string, unknown> = {}
  if (!_.isNil(appDataName)) json.appdata = appDataName
  else {
    if (!_.isNil(tlv.name)) json.name = tlv.name
    json.tag = toSpacedHex(uintToBuf(tlv.tag))
    if (_.isNil(tlv.children)) {
      json.length = toSpacedHex(uintToBuf(tlv.value.length))
      json.value = toSpacedHex(tlv.value)
    }
  }
  if (!_.isNil(tlv.children)) json.Childs = _.map(tlv.children, c => tlvToTreeJson(c, appData))
  return json
}

function tlvFromJson (json: any, appData: Record<string, unknown>, name: string): EmvTlv {
  if (!_.isPlainObject(json)) throw new TypeError(`${name} must be an object`)
  let tag: number | undefined
  if (_.isString(json.tag)) tag = hexToBuf(json.tag, `${name}.tag`).readUIntBE(0, hexToBuf(json.tag, `${name}.tag`).length)
  else if (_.isString(json.appdata)) tag = EmvAppDataTag.get(json.appdata)
  if (_.isNil(tag)) throw new TypeError(`${name}.tag is missing`)
  if (_.isString(json.value)) {
    const value = hexToBuf(json.value, `${name}.value`)
    return EmvTlv.parse(Buffer.concat([uintToBuf(tag), EmvTlv.encodeLength(value.length), value]))[0]
  }
  if (_.isArray(json.Childs)) return EmvTlv.fromChildren(tag, _.map(json.Childs, (c, i) => tlvFromJson(c, appData, `${name}.Childs[${i}]`)))
  if (_.isString(json.appdata) && _.isString(appData[json.appdata])) return new EmvTlv(tag, hexToBuf(appData[json.appdata], `ApplicationData.${json.appdata}`))
  throw new TypeError(`${name}.value is missing`)
}

// keep only the directory entry of aid, unchanged if none matches
function ppseOnlyAid (ppse: EmvTlv, aid: Buffer): EmvTlv {
  const entries = ppse.find(0xBF0C)?.children ?? []
  if (!entries.some(e => e.tag === 0x61 && e.find(0x4F)?.value.equals(aid) === true)) return ppse
  const rebuild = (tlv: EmvTlv): EmvTlv => {
    if (_.isNil(tlv.children)) return tlv
    const children = tlv.tag === 0xBF0C ? _.filter(tlv.children, e => e.tag !== 0x61 || e.find(0x4F)?.value.equals(aid) === true) : tlv.children
    return EmvTlv.fromChildren(tlv.tag, _.map(children, rebuild))
  }
  return rebuild(ppse)
}

function respFromTlv (tlv: EmvTlv): Buffer {
  return Buffer.concat([tlv.toBuffer(), Buffer.from('9000', 'hex')])
}

/** An EMV record read by `READ RECORD`. */
export interface EmvRecord {
  /** Short File Identifier. */
  sfi: number
  /** Record number. */
  recordNum: number
  /** Number of records of this AFL entry involved in offline data authentication. */
  offline: number
  /** The record template, usually tag `70`. */
  data: EmvTlv
}

/**
 * One Application read from an EMV card, convertible to and from Proxmark3 `emv scan` JSON.
 * @example
 * ```js
 * const { EmvDump } = window.ChameleonUltraJS
 * const dump = EmvDump.fromJson(JSON.parse(text))
 * console.log(dump.summary)
 * ```
 */
export class EmvDump {
  /** UID of the card. */
  uid: Buffer
  /** ATQA of the card in ChameleonUltra byte order (LSB first). */
  atqa: Buffer
  /** SAK of the card, `1 byte`. */
  sak: Buffer
  /** ATS of the card, including the TL byte and excluding CRC. */
  ats: Buffer
  /** The FCI template `6F` of `SELECT PPSE`. */
  ppse: EmvTlv | null = null
  /** The AID of the Application. */
  aid: Buffer
  /** The FCI template `6F` of `SELECT AID`. */
  fci: EmvTlv | null = null
  /** The response template `77` or `80` of `GET PROCESSING OPTIONS`. */
  gpo: EmvTlv | null = null
  /** The records listed in AFL. */
  records: EmvRecord[] = []
  /** `File.Created` of the source JSON. */
  createdBy: string | null = null

  constructor (init: Pick<EmvDump, 'uid' | 'atqa' | 'sak' | 'ats' | 'aid'> & Partial<EmvDump>) {
    Object.assign(this, init)
    ;[this.uid, this.atqa, this.sak, this.ats, this.aid] = [init.uid, init.atqa, init.sak, init.ats, init.aid]
  }

  /**
   * Build EMV Dumps from the APDUs exchanged with the card, one per `SELECT AID`.
   * @param antiColl - The anti-collision data of the card.
   * @param pairs - The command and response (including SW) of each APDU, in exchange order.
   */
  static fromApduPairs (antiColl: { uid: Buffer, atqa: Buffer, sak: Buffer, ats: Buffer }, pairs: EmvApduPair[]): EmvDump[] {
    const dumps: EmvDump[] = []
    let ppse: EmvTlv | null = null
    let dump: EmvDump | null = null
    for (const { cmd, resp } of pairs) {
      if (cmd.length < 4) continue
      const [cla, ins, p1, p2] = cmd
      const tlv = parseRespTemplate(resp)
      if (cla === 0x00 && ins === 0xA4 && p1 === 0x04) { // SELECT by name
        const name = cmd.subarray(5, 5 + (cmd[4] ?? 0))
        if (name.equals(EMV_PPSE_NAME)) { ppse = tlv; continue }
        if (_.isNil(tlv)) continue
        dump = new EmvDump({ ..._.pick(antiColl, ['uid', 'atqa', 'sak', 'ats']), aid: name, ppse, fci: tlv })
        dumps.push(dump)
      } else if (_.isNil(dump) || _.isNil(tlv)) continue
      else if (cla === 0x80 && ins === 0xA8) dump.gpo = tlv
      else if (cla === 0x00 && ins === 0xB2 && (p2 & 0x07) === 0x04) {
        dump.records.push({ sfi: p2 >>> 3, recordNum: p1, offline: 0, data: tlv })
      }
    }
    for (const d of dumps) {
      const afl = d.afl
      for (const rec of d.records) {
        const entry = _.find(afl, e => e.sfi === rec.sfi && rec.recordNum >= e.start && rec.recordNum <= e.end)
        rec.offline = entry?.offline ?? 0
      }
    }
    return dumps
  }

  /**
   * Parse a Proxmark3 `emv scan` JSON, with or without `-e`, or a ChameleonUltra CLI `emv scan` JSON.
   * @param json - The parsed JSON object.
   */
  static fromJson (json: any): EmvDump {
    if (!_.isPlainObject(json)) throw new TypeError('json must be an object')
    const createdBy = _.isString(json.File?.Created) ? json.File.Created : null
    const card = json.Card?.Contactless
    if (!_.isPlainObject(card)) throw new TypeError('Card.Contactless is missing')
    const appData = _.isPlainObject(json.ApplicationData) ? json.ApplicationData : {}
    const app = json.Application
    if (!_.isPlainObject(app)) throw new TypeError('Application is missing')

    // CU CLI saves ATQA in wire order, PM3 saves it MSB first
    let atqa = hexToBuf(card.ATQA, 'Card.Contactless.ATQA')
    if (atqa.length !== 2) throw new TypeError('Card.Contactless.ATQA must be 2 bytes')
    if (!_.startsWith(createdBy ?? '', 'chameleon emv')) atqa = atqa.toReversed()
    // PM3 saves ATS with CRC
    let ats = hexToBuf(card.ATS ?? '', 'Card.Contactless.ATS')
    if (ats.length >= 3 && ats.length === ats[0] + 2) ats = ats.subarray(0, -2)

    const dump = new EmvDump({
      uid: hexToBuf(card.UID, 'Card.Contactless.UID'),
      atqa,
      sak: hexToBuf(card.SAK, 'Card.Contactless.SAK'),
      ats,
      aid: hexToBuf(app.AID, 'Application.AID'),
      createdBy,
    })
    if (dump.sak.length !== 1) throw new TypeError('Card.Contactless.SAK must be 1 byte')
    if (!_.isNil(json.PPSE?.FCITemplate)) dump.ppse = tlvFromJson(json.PPSE.FCITemplate, appData, 'PPSE.FCITemplate')
    if (!_.isNil(app.FCITemplate)) dump.fci = tlvFromJson(app.FCITemplate, appData, 'Application.FCITemplate')
    if (!_.isNil(app.GPO)) dump.gpo = tlvFromJson(app.GPO, appData, 'Application.GPO')
    dump.records = _.map(app.Records ?? [], (rec, i) => ({
      sfi: hexToBuf(rec.SFI, `Application.Records[${i}].SFI`)[0],
      recordNum: hexToBuf(rec.RecordNum, `Application.Records[${i}].RecordNum`)[0],
      offline: hexToBuf(rec.Offline ?? '00', `Application.Records[${i}].Offline`)[0] ?? 0,
      data: tlvFromJson(rec.Data, appData, `Application.Records[${i}].Data`),
    }))
    return dump
  }

  /**
   * Convert to Proxmark3 `emv scan` JSON.
   * @param opts.extract - `true` for the `emv scan -e` layout (TLV tree, lossy). Default is `false` (lossless).
   */
  toJson (opts: EmvDumpToJsonOpts = {}): Record<string, any> {
    const { extract = false } = opts
    const appData: Record<string, string> = {}
    const tlvToJson = (tlv: EmvTlv): Record<string, unknown> => extract ? tlvToTreeJson(tlv, appData) : tlvToFlatJson(tlv)
    const atsCrc = Buffer.alloc(2)
    atsCrc.writeUInt16LE(crc16a(this.ats))
    const json: Record<string, any> = {
      File: { Created: 'chameleon-ultra.js' },
      Card: {
        Contactless: {
          Communication: 'iso14443-4a',
          UID: toSpacedHex(this.uid),
          ATQA: toSpacedHex(this.atqa.toReversed()),
          SAK: toSpacedHex(this.sak),
          ATS: toSpacedHex(Buffer.concat([this.ats, atsCrc])),
        },
      },
    }
    if (!_.isNil(this.ppse)) json.PPSE = { AID: toSpacedHex(EMV_PPSE_NAME), FCITemplate: tlvToJson(this.ppse) }
    const app: Record<string, any> = json.Application = {}
    const kernelId = this.ppse?.find(0x9F2A)
    if (!_.isNil(kernelId)) app.KernelID = toSpacedHex(kernelId.value)
    app.AID = toSpacedHex(this.aid)
    if (!_.isNil(this.fci)) app.FCITemplate = tlvToJson(this.fci)
    if (!_.isNil(this.gpo)) {
      app.GPO = tlvToJson(this.gpo)
      const { aip, afl } = this.#gpoAipAfl()
      if (!_.isNil(aip)) appData.AIP = toSpacedHex(aip)
      if (!_.isNil(afl)) appData.AFL = toSpacedHex(afl)
    }
    if (this.records.length > 0) {
      app.Records = _.map(this.records, rec => ({
        SFI: toSpacedHex(Buffer.of(rec.sfi)),
        RecordNum: toSpacedHex(Buffer.of(rec.recordNum)),
        Offline: toSpacedHex(Buffer.of(rec.offline)),
        Data: tlvToJson(rec.data),
      }))
    }
    if (_.size(appData) > 0) json.ApplicationData = appData
    return json
  }

  #gpoAipAfl (): { aip?: Buffer, afl?: Buffer } {
    const gpo = this.gpo
    if (_.isNil(gpo)) return {}
    if (gpo.tag === 0x80) return { aip: gpo.value.subarray(0, 2), afl: gpo.value.subarray(2) }
    return { aip: gpo.find(0x82)?.value, afl: gpo.find(0x94)?.value }
  }

  /** The Application File Locator entries from the GPO response. */
  get afl (): Array<{ sfi: number, start: number, end: number, offline: number }> {
    const afl = this.#gpoAipAfl().afl
    if (_.isNil(afl)) return []
    return _.map(afl.chunk(4).filter(c => c.length === 4), c => ({ sfi: c[0] >>> 3, start: c[1], end: c[2], offline: c[3] }))
  }

  /**
   * Find the first object with the tag in FCI, GPO and records, then PPSE.
   * @param tag - The tag number.
   */
  findTag (tag: number): EmvTlv | undefined {
    for (const tlv of [this.fci, this.gpo, ..._.map(this.records, 'data'), this.ppse]) {
      const found = tlv?.find(tag)
      if (!_.isNil(found)) return found
    }
  }

  /** The key fields for humans: AID, application label, PAN, expiry date and cardholder name. */
  get summary (): EmvDumpSummary {
    const ascii = (tag: number): string | null => {
      const val = this.findTag(tag)?.value
      return _.isNil(val) ? null : _.trim(val.toString('ascii'))
    }
    const track2 = this.findTag(0x57)?.value.toString('hex').toUpperCase()
    const [track2Pan, track2Rest] = _.split(track2 ?? '', 'D')
    let pan = this.findTag(0x5A)?.value.toString('hex').toUpperCase().replace(/F+$/, '') ?? null
    if (_.isNil(pan) && !_.isEmpty(track2Pan)) pan = track2Pan
    let expiry: string | null = null
    const expDate = this.findTag(0x5F24)?.value.toString('hex')
    if (!_.isNil(expDate) && expDate.length >= 4) expiry = `20${expDate.slice(0, 2)}-${expDate.slice(2, 4)}`
    else if ((track2Rest?.length ?? 0) >= 4) expiry = `20${track2Rest.slice(0, 2)}-${track2Rest.slice(2, 4)}`
    return {
      aid: this.aid.toString('hex').toUpperCase(),
      label: ascii(0x9F12) ?? ascii(0x50),
      pan,
      expiry,
      cardholderName: ascii(0x5F20),
    }
  }

  /**
   * Build the Static Responses to emulate this Application. Commands are cut to 16 bytes and matched as prefixes.
   */
  toStaticResponses (): EmvStaticResponse[] {
    const items: EmvStaticResponse[] = []
    const select = (name: Buffer): Buffer => Buffer.concat([Buffer.from('00A40400', 'hex'), Buffer.of(name.length), name])
    if (!_.isNil(this.ppse)) items.push({ label: 'SELECT PPSE', cmd: select(EMV_PPSE_NAME), resp: respFromTlv(ppseOnlyAid(this.ppse, this.aid)) })
    if (!_.isNil(this.fci)) items.push({ label: 'SELECT AID', cmd: select(this.aid), resp: respFromTlv(this.fci) })
    if (!_.isNil(this.gpo)) items.push({ label: 'GPO', cmd: Buffer.from('80A80000', 'hex'), resp: respFromTlv(this.gpo) })
    for (const rec of this.records) {
      items.push({
        label: `READ RECORD SFI=${rec.sfi} REC=${rec.recordNum}`,
        cmd: Buffer.of(0x00, 0xB2, rec.recordNum, (rec.sfi << 3) | 0x04),
        resp: respFromTlv(rec.data),
      })
    }
    for (const item of items) item.cmd = item.cmd.subarray(0, 16)
    return items
  }
}
