import { Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import { type Class } from 'type-fest'

import {
  HidProxFormat,
  HidProxFormatLimit,
  Mf1KeyType,
  type AnimationMode,
  type BatteryCondition,
  type ButtonAction,
  type DarksideStatus,
  type Hf14aBccMode,
  type Hf14aCascadeLevelMode,
  type Hf14aRatsMode,
  type Mf1EmuWriteMode,
  type MfuEmuWriteMode,
  type TagType,
} from './enums'
import { type EmvApduPair, type Em4x05Tag, type HidProxTag, type IdteckTag, type IoProxTag, type JablotronTag, type Mf1AcquireStaticEncryptedNestedRes, type OptionalHidProxTag, type PacTag, type PyramidTag } from './types'

function bufUnpackToClass <T> (buf: Buffer, format: string, Type: Class<T>): T {
  return new Type(...buf.unpack<ConstructorParameters<typeof Type>>(format))
}

export function bufIsLenOrFail (buf: Buffer, len: number | number[], name: string): void {
  if (!_.isArray(len)) {
    if (Buffer.isBuffer(buf) && buf.length === len) return
    throw new TypeError(`${name} must be a Buffer with length of ${len}.`)
  } else {
    if (Buffer.isBuffer(buf) && _.includes(len, buf.length)) return
    throw new TypeError(`${name} must be a Buffer with length of ${_.join(len, ' or ')}.`)
  }
}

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

export class BatteryInfo {
  voltage: number
  level: number

  constructor (voltage: number, level: number) {
    ;[this.voltage, this.level] = [voltage, level]
  }

  static fromCmd1025 (buf: Buffer): BatteryInfo {
    bufIsLenOrFail(buf, 3, 'buf')
    return bufUnpackToClass(buf, '!HB', BatteryInfo)
  }
}

export class BatteryInfoEx {
  voltage: number
  level: number
  condition: BatteryCondition

  constructor (voltage: number, level: number, condition: BatteryCondition) {
    ;[this.voltage, this.level, this.condition] = [voltage, level, condition]
  }

  static fromCmd1043 (buf: Buffer): BatteryInfoEx {
    bufIsLenOrFail(buf, 4, 'buf')
    return bufUnpackToClass(buf, '!HBB', BatteryInfoEx)
  }
}

export class DeviceSettings {
  version: number // version of setting
  animation: AnimationMode
  buttonPressAction: ButtonAction[]
  buttonLongPressAction: ButtonAction[]
  blePairingMode: boolean
  blePairingKey: string

  constructor (
    version: number,
    animation: AnimationMode,
    btnPressA: ButtonAction,
    btnPressB: ButtonAction,
    btnLongPressA: ButtonAction,
    btnLongPressB: ButtonAction,
    blePairingMode: boolean,
    blePairingKey: Buffer | string,
  ) {
    this.version = version
    this.animation = animation
    this.buttonPressAction = [btnPressA, btnPressB]
    this.buttonLongPressAction = [btnLongPressA, btnLongPressB]
    this.blePairingMode = Boolean(blePairingMode)
    this.blePairingKey = blePairingKey.toString()
  }

  static fromCmd1034 (buf: Buffer): DeviceSettings {
    bufIsLenOrFail(buf, 13, 'buf')
    return bufUnpackToClass(buf, '!6B?6s', DeviceSettings)
  }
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

export class Mf1AcquireStaticNestedRes {
  uid: Buffer
  atks: Array<{ nt1: Buffer, nt2: Buffer }>

  constructor (uid: Buffer, atks: Array<{ nt1: Buffer, nt2: Buffer }>) {
    ;[this.uid, this.atks] = [uid, atks]
  }

  static fromCmd2003 (buf: Buffer): Mf1AcquireStaticNestedRes {
    if (!Buffer.isBuffer(buf)) throw new TypeError('buf must be a Buffer')
    return new Mf1AcquireStaticNestedRes(
      buf.subarray(0, 4), // uid
      _.map(buf.subarray(4).chunk(8), chunk => ({
        nt1: chunk.subarray(0, 4),
        nt2: chunk.subarray(4, 8),
      })), // atks
    )
  }
}

export class Mf1DarksideRes {
  status: DarksideStatus
  uid?: Buffer
  nt?: Buffer
  par?: Buffer
  ks?: Buffer
  nr?: Buffer
  ar?: Buffer

  constructor (
    status: DarksideStatus,
    uid?: Buffer,
    nt?: Buffer,
    par?: Buffer,
    ks?: Buffer,
    nr?: Buffer,
    ar?: Buffer,
  ) {
    this.status = status
    this.uid = uid
    this.nt = nt
    this.par = par
    this.ks = ks
    this.nr = nr
    this.ar = ar
  }

  static fromCmd2004 (buf: Buffer): Mf1DarksideRes {
    if (!Buffer.isBuffer(buf) || !_.includes([1, 33], buf.length)) throw new TypeError('buf must be a 1 or 33 bytes Buffer.')
    return bufUnpackToClass(buf, buf.length === 1 ? '!B' : '!B4s4s8s8s4s4s', Mf1DarksideRes)
  }
}

export class Mf1NtDistanceRes {
  uid: Buffer
  dist: Buffer

  constructor (uid: Buffer, dist: Buffer) {
    ;[this.uid, this.dist] = [uid, dist]
  }

  static fromCmd2005 (buf: Buffer): Mf1NtDistanceRes {
    bufIsLenOrFail(buf, 8, 'buf')
    return bufUnpackToClass(buf, '!4s4s', Mf1NtDistanceRes)
  }
}

/** Answer the random number parameters required for Nested attack */
export class Mf1NestedRes {
  nt1: number // Unblocked explicitly random number
  nt2: number // Random number of nested verification encryption
  par: number // The 3 parity bit of nested verification encryption

  constructor (nt1: number, nt2: number, par: number) {
    ;[this.nt1, this.nt2, this.par] = [nt1, nt2, par]
  }

  static fromCmd2006 (buf: Buffer): Mf1NestedRes[] {
    if (!Buffer.isBuffer(buf)) throw new TypeError('buf must be a Buffer.')
    return _.map(buf.chunk(9), chunk => bufUnpackToClass(chunk, '!IIB', Mf1NestedRes))
  }
}

export class Mf1CheckKeysOfSectorsRes {
  found: Buffer
  sectorKeys: Array<Buffer | null>

  constructor (found: Buffer, sectorKeys: Buffer[]) {
    this.found = found
    this.sectorKeys = _.times(80, i => found.readBitMSB(i) === 1 ? sectorKeys[i] : null)
  }

  static fromCmd2012 (buf: Buffer): Mf1CheckKeysOfSectorsRes {
    bufIsLenOrFail(buf, 490, 'buf')
    return new Mf1CheckKeysOfSectorsRes(
      buf.subarray(0, 10), // found
      buf.subarray(10).chunk(6), // sectorKeys
    )
  }
}

export class Mf1DetectionLog {
  block: number
  isKeyB: boolean
  isNested: boolean
  uid: Buffer
  nt: Buffer
  nr: Buffer
  ar: Buffer

  constructor (
    block: number,
    flags: Buffer,
    uid: Buffer,
    nt: Buffer,
    nr: Buffer,
    ar: Buffer,
  ) {
    this.block = block
    this.isKeyB = flags.readBitLSB(0) === 1
    this.isNested = flags.readBitLSB(1) === 1
    this.uid = uid
    this.nt = nt
    this.nr = nr
    this.ar = ar
  }

  static fromBuffer (buf: Buffer): Mf1DetectionLog {
    bufIsLenOrFail(buf, 18, 'buf')
    return bufUnpackToClass(buf, '!Bs4s4s4s4s', Mf1DetectionLog)
  }

  static fromCmd4006 (buf: Buffer): Mf1DetectionLog[] {
    if (!Buffer.isBuffer(buf)) throw new TypeError('buf must be a Buffer.')
    return _.map(buf.chunk(18), Mf1DetectionLog.fromBuffer)
  }
}

export class Mf1EmuSettings {
  detection: boolean
  gen1a: boolean
  gen2: boolean
  antiColl: boolean
  write: Mf1EmuWriteMode

  constructor (detection: boolean, gen1a: boolean, gen2: boolean, antiColl: boolean, write: Mf1EmuWriteMode) {
    this.detection = detection
    this.gen1a = gen1a
    this.gen2 = gen2
    this.antiColl = antiColl
    this.write = write
  }

  static fromCmd4009 (buf: Buffer): Mf1EmuSettings {
    bufIsLenOrFail(buf, 5, 'buf')
    return bufUnpackToClass(buf, '!4?B', Mf1EmuSettings)
  }
}

/** Answer the random number parameters required for Hard Nested attack */
export class Mf1AcquireHardNestedRes {
  nt: number // tag nonce of nested authentication
  ntEnc: number // encrypted tag nonce of nested authentication
  par: number // The 8 parity bit of nested authentication

  constructor (nt: number, ntEnc: number, par: number) {
    ;[this.nt, this.ntEnc, this.par] = [nt, ntEnc, par]
  }

  static fromCmd2013 (buf: Buffer): Mf1AcquireHardNestedRes[] {
    if (!Buffer.isBuffer(buf)) throw new TypeError('buf must be a Buffer.')
    return _.map(buf.chunk(9), chunk => bufUnpackToClass(chunk, '!IIB', Mf1AcquireHardNestedRes))
  }
}

function readByteAtBit (buf: Buffer, bitOffset: number): number {
  return (buf.readUInt16BE(bitOffset >>> 3) >>> (8 - (bitOffset & 7))) & 0xFF
}

function writeByteAtBit (buf: Buffer, bitOffset: number, val: number): void {
  const [offset, shift] = [bitOffset >>> 3, 8 - (bitOffset & 7)]
  buf.writeUInt16BE((buf.readUInt16BE(offset) & ~(0xFF << shift)) | ((val & 0xFF) << shift), offset)
}

/** Helpers of HID Prox tag. */
export class LfHidProx implements HidProxTag {
  format: HidProxFormat
  fc: number
  cn: number
  il: number
  oem: number

  constructor (format: HidProxFormat, fc: number, cn1: number, cn2: number, il: number, oem: number) {
    ;[this.format, this.fc, this.cn, this.il, this.oem] = [format, fc, cn1 * 0x100000000 + cn2, il, oem]
  }

  static fromCmd3002 (buf: Buffer): LfHidProx {
    // scan returns 16 bytes, get emu returns 13 bytes
    if (!Buffer.isBuffer(buf) || buf.length < 13) throw new TypeError('buf must be a Buffer with length of at least 13.')
    return bufUnpackToClass(buf.subarray(0, 13), '!BIBIBH', LfHidProx)
  }

  static validOrFail (tag: OptionalHidProxTag): HidProxTag {
    if (Buffer.isBuffer(tag) || !_.isObject(tag)) throw new TypeError('tag must be an object.')
    const filled = _.defaults({ ...tag }, { format: HidProxFormat.H10301, fc: 0, il: 0, oem: 0 })
    for (const k of ['format', 'fc', 'cn', 'il', 'oem'] as const) {
      if (!_.isSafeInteger(filled[k])) throw new TypeError(`${k} of tag must be an integer.`)
    }

    const fmtlimit = HidProxFormatLimit.get(filled.format) ?? [0xFFFFFFFF, 0xFFFFFFFFFF, 0xFF, 0xFFFF] // sizes of payload
    if (filled.fc < 0 || filled.fc > fmtlimit[0]) throw new RangeError(`Facility must between 0 and ${fmtlimit[0]}`)
    if (filled.cn < 0 || filled.cn > fmtlimit[1]) throw new RangeError(`Card Number must between 0 and ${fmtlimit[1]}`)
    if (filled.il < 0 || filled.il > fmtlimit[2]) throw new RangeError(`Issue Level must between 0 and ${fmtlimit[2]}`)
    if (filled.oem < 0 || filled.oem > fmtlimit[3]) throw new RangeError(`OEM must between 0 and ${fmtlimit[3]}`)
    return filled
  }

  /**
   * Encode HID Prox tag to the payload of cmd.
   * @param tag - The HID Prox tag.
   * @returns The 13 bytes payload.
   * @throws TypeError if `tag` is not an object, or a field is not an integer.
   * @throws RangeError if a field exceeds the limit of the format.
   */
  static toBuf (tag: OptionalHidProxTag): Buffer {
    const { format, fc, cn, il, oem } = LfHidProx.validOrFail(tag)
    return Buffer.pack('!BIBIBH', format, fc, Math.trunc(cn / 0x100000000), cn & 0xFFFFFFFF, il, oem)
  }
}

/** Helpers of ioProx tag. */
export class LfIoProx implements IoProxTag {
  ver: number
  fc: number
  cn: number
  raw: Buffer

  constructor (ver: number, fc: number, cn: number, raw: Buffer) {
    ;[this.ver, this.fc, this.cn, this.raw] = [ver, fc, cn, raw]
  }

  static fromCmd3010 (buf: Buffer): LfIoProx {
    bufIsLenOrFail(buf, 16, 'buf')
    return bufUnpackToClass(buf.subarray(0, 12), '!BBH8s', LfIoProx)
  }

  /**
   * Decode the 8 bytes Raw Frame to ioProx Fields.
   * @param raw - The 8 bytes Raw Frame.
   * @returns The ioProx Fields.
   */
  static fromRaw (raw: Buffer): Omit<IoProxTag, 'raw'> {
    bufIsLenOrFail(raw, 8, 'raw')
    return { ver: readByteAtBit(raw, 27), fc: readByteAtBit(raw, 18), cn: (readByteAtBit(raw, 36) << 8) | readByteAtBit(raw, 45) }
  }

  /**
   * Encode ioProx Fields to the 8 bytes Raw Frame. Port of `ioprox_encode_params_to_data` in firmware: 7 bytes in 8+1 bit framing.
   * @param tag - The ioProx Fields.
   * @returns The 8 bytes Raw Frame.
   */
  static toRaw ({ ver, fc, cn }: Omit<IoProxTag, 'raw'>): Buffer {
    const bytes = [0x00, 0xF0, fc, ver, cn >>> 8, cn & 0xFF]
    bytes.push((0xFF - (_.sum(bytes.slice(1)) & 0xFF)) & 0xFF)
    const raw = Buffer.alloc(8)
    for (let i = 0; i < 7; i++) {
      writeByteAtBit(raw, i * 9, bytes[i])
      if (i > 0) raw.writeBitMSB(1, i * 9 + 8) // separator, 0 after SOF
    }
    raw.writeBitMSB(1, 63)
    return raw
  }

  /**
   * Encode ioProx tag to the payload of cmd.
   * @param tag - The 8 bytes Raw Frame (kept as is), or the ioProx Fields (`raw` is ignored).
   * @returns The 16 bytes payload.
   */
  static toBuf (tag: Buffer | Omit<IoProxTag, 'raw'>): Buffer {
    let fields: Omit<IoProxTag, 'raw'>
    let raw: Buffer
    if (Buffer.isBuffer(tag)) {
      raw = tag
      fields = LfIoProx.fromRaw(raw)
    } else {
      const { ver, fc, cn } = (tag ?? {}) as Partial<IoProxTag>
      if (!_.isSafeInteger(ver) || !_.isSafeInteger(fc) || !_.isSafeInteger(cn)) throw new TypeError('tag must be a Buffer or { ver, fc, cn }.')
      fields = { ver, fc, cn } as Omit<IoProxTag, 'raw'>
      if (fields.ver < 0 || fields.ver > 0xFF) throw new RangeError('Version must between 0 and 255')
      if (fields.fc < 0 || fields.fc > 0xFF) throw new RangeError('Facility must between 0 and 255')
      if (fields.cn < 0 || fields.cn > 0xFFFF) throw new RangeError('Card Number must between 0 and 65535')
      raw = LfIoProx.toRaw(fields)
    }
    return Buffer.concat([Buffer.pack('!BBH', fields.ver, fields.fc, fields.cn), raw, Buffer.alloc(4)])
  }
}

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

/** Helpers of Jablotron tag. */
export class LfJablotron {
  /**
   * Decode the 5 bytes Tag ID of Jablotron tag. Nibbles above 9 are not rejected, same as Proxmark3 `getJablontronCardId`.
   * @param id - The 5 bytes Tag ID of Jablotron tag.
   * @returns The Tag ID and the card number.
   */
  static fromId (id: Buffer): JablotronTag {
    bufIsLenOrFail(id, 5, 'id')
    let cn = 0
    for (const b of id) cn = cn * 100 + (b >>> 4) * 10 + (b & 0xF)
    return { id, cn }
  }

  /**
   * Assert that the Tag ID of Jablotron is valid.
   * @param id - The 5 bytes Tag ID (first byte `0x00` ~ `0x7F`).
   */
  static idOrFail (id: Buffer): void {
    bufIsLenOrFail(id, 5, 'id')
    if (id[0] > 0x7F) throw new RangeError('The first bit of id must be 0') // required by the firmware decoder
  }
}

/** Helpers of IDTECK tag. */
export class LfIdteck {
  static readonly #PREAMBLE = 0x4944544B

  static #checksum (lo3: number): number {
    return ((lo3 >>> 16) + (lo3 >>> 8) + lo3) & 0xFF
  }

  /**
   * Decode the 8 bytes Raw Frame of IDTECK tag.
   * @param raw - The 8 bytes Raw Frame.
   * @returns The Raw Frame and the card number, `cn` is omitted if the preamble or checksum is invalid.
   */
  static fromRaw (raw: Buffer): IdteckTag {
    bufIsLenOrFail(raw, 8, 'raw')
    const payload = raw.readUInt32BE(4)
    const lo3 = payload & 0xFFFFFF
    if (raw.readUInt32BE(0) !== LfIdteck.#PREAMBLE || (payload >>> 24) !== LfIdteck.#checksum(lo3)) return { raw }
    const cn = ((lo3 >>> 16) & 0xFF) | (((lo3 >>> 8) & 0xFF) << 8) | ((lo3 & 0xFF) << 16)
    return { raw, cn }
  }

  /**
   * Encode IDTECK tag to the 8 bytes Raw Frame.
   * @param tag - The 8 bytes Raw Frame (returned as is), or `{ cn }` with 24 bits card number.
   * @returns The 8 bytes Raw Frame.
   */
  static toRaw (tag: Buffer | Required<Omit<IdteckTag, 'raw'>>): Buffer {
    if (Buffer.isBuffer(tag)) {
      bufIsLenOrFail(tag, 8, 'tag')
      return tag
    }
    const cn = (tag as Partial<IdteckTag>)?.cn as number
    if (!_.isSafeInteger(cn)) throw new TypeError('tag must be a Buffer or { cn }.')
    if (cn < 0 || cn > 0xFFFFFF) throw new RangeError('Card Number must between 0 and 16777215')
    const reversed = ((cn & 0xFF) << 16) | (((cn >>> 8) & 0xFF) << 8) | ((cn >>> 16) & 0xFF)
    return Buffer.pack('!II', LfIdteck.#PREAMBLE, ((LfIdteck.#checksum(reversed) << 24) | reversed) >>> 0)
  }
}

/** Helpers of Farpointe/Pyramid tag. */
export class LfPyramid {
  /** Port of `pyramid_decode` in the official Python CLI (mirrors Proxmark `demodPyramid`). */
  static fromRaw (raw: Buffer): PyramidTag {
    bufIsLenOrFail(raw, 16, 'raw')
    const bits = Buffer.alloc(14) // strip odd parity: 15 groups of 7 data bits
    for (let i = 0; i < 15; i++) writeByteAtBit(bits, i * 7, raw[i + 1] & 0xFE)
    const readU16AtBit = (bitOffset: number): number => (readByteAtBit(bits, bitOffset) << 8) | readByteAtBit(bits, bitOffset + 8)
    const firstByte = bits.findIndex(b => b > 0)
    const len = 97 - (firstByte < 0 ? 105 : firstByte * 8 + Math.clz32(bits[firstByte]) - 24) // 105 bits - leading zeros - 8
    if (len === 26) return { raw, len, fc: readByteAtBit(bits, 73), cn: readU16AtBit(81) }
    if (len === 45) return { raw, len: 42, fc: readU16AtBit(53) >>> 6, cn: readU16AtBit(63) * 0x10000 + readU16AtBit(79) }
    return { raw, len, cn: readU16AtBit(81) }
  }
}

/** Helpers of EM4x05/EM4x69 tag. */
export class LfEm4x05 implements Em4x05Tag {
  config: number
  uid: number
  uidHi: number
  isEm4x69: boolean

  constructor (config: number, uid: number, uidHi: number, isEm4x69: boolean) {
    ;[this.config, this.uid, this.uidHi, this.isEm4x69] = [config, uid, uidHi, isEm4x69]
  }

  static fromCmd3030 (buf: Buffer): LfEm4x05 {
    // the official CLI expects a trailing uid_block, which firmware does not send yet
    if (!Buffer.isBuffer(buf) || buf.length < 13) throw new TypeError('buf must be a Buffer with length of at least 13.')
    return bufUnpackToClass(buf.subarray(0, 13), '!III?', LfEm4x05)
  }
}

export class Mf1AcquireStaticEncryptedNestedDecoder implements Mf1AcquireStaticEncryptedNestedRes {
  uid: number
  atks: Mf1AcquireStaticEncryptedNestedRes['atks']

  constructor (uid: number, atks: Mf1AcquireStaticEncryptedNestedRes['atks']) {
    ;[this.uid, this.atks] = [uid, atks]
  }

  static fromCmd2014 (startSector: number, buf: Buffer): Mf1AcquireStaticEncryptedNestedDecoder {
    if (!Buffer.isBuffer(buf)) throw new TypeError('buf must be a Buffer')
    return new Mf1AcquireStaticEncryptedNestedDecoder(
      buf.readUint32BE(0), // uid
      // 14 bytes/sector: key A then key B, each `nt_first_half[2] | par[1] | nt_enc[4]`
      _.flatMap(buf.subarray(4).chunk(14), (chunk, i) => [
        { // key A
          sector: startSector + i,
          keyType: Mf1KeyType.KEY_A,
          ntFirstHalf: chunk.readUint16BE(0),
          ntEnc: chunk.readUint32BE(3),
          par: chunk[2],
        },
        { // key B
          sector: startSector + i,
          keyType: Mf1KeyType.KEY_B,
          ntFirstHalf: chunk.readUint16BE(7),
          ntEnc: chunk.readUint32BE(10),
          par: chunk[9],
        },
      ]),
    )
  }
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
