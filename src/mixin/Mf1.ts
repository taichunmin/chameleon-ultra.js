import { Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import { bufIsLenOrFail, bufUnpackToClass, toUpperHex } from '../helper'
import {
  BYTES_PER_MF1_KEY,
  Cmd,
  type DarksideStatus,
  DeviceMode,
  Mf1AtqaSakDefaultMap,
  type Mf1EmuWriteMode,
  Mf1KeyType,
  type Mf1PrngType,
  type Mf1VblockOperator,
  TagType,
  UltraResCode,
  isMf1EmuWriteMode,
  isMf1KeyType,
  isMf1PrngType,
  isMf1VblockOperator,
  isTagType,
} from '../enums'
import {
  type Mf1AcquireStaticEncryptedNestedRes,
  type Mf1DumpFromPm3JsonResp,
  type Mf1DumpToPm3JsonResp,
  type Mf1KnownBlockKey,
  type PartialRecord,
} from '../types'
import { type ChameleonUltra } from '../ChameleonUltra'
import { READ_DEFAULT_TIMEOUT, calcUltraMaxItemSize } from './Core'

function isMf1BlockNo (block: any): boolean {
  return _.isInteger(block) && block >= 0 && block <= 0xFF
}

function validateMf1BlockKey (block: any, keyType: any, key: any, prefix: string = ''): void {
  if (!isMf1BlockNo(block)) throw new TypeError(`${prefix}block should be a integer`)
  if (!isMf1KeyType(keyType)) throw new TypeError(`${prefix}keyType should be a Mf1KeyType`)
  bufIsLenOrFail(key, BYTES_PER_MF1_KEY, `${prefix}key`)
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

/** @hidden */
export class Mf1Mixin {
  /**
   * Test whether it is mifare classic tag.
   * @returns `true` if tag is mifare classic tag, otherwise return `false`.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdMf1IsSupport()) // true
   * })(vm.ultra)
   * ```
   */
  async cmdMf1IsSupport (this: ChameleonUltra): Promise<boolean> {
    try {
      await this.assureDeviceMode(DeviceMode.READER)
      const cmd = Cmd.MF1_DETECT_SUPPORT // cmd = 2001
      const readResp = await this.$createReadRespFn({ cmd })
      await this.$sendCmd({ cmd })
      await readResp()
      return true
    } catch (err) {
      if (err.status === UltraResCode.HF_ERR_STAT) return false
      throw err
    }
  }

  /**
   * Check the nt level of mifare protocol.
   * @returns The nt level of mifare protocol.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Mf1PrngType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   console.log(Mf1PrngType[await ultra.cmdMf1TestPrngType()]) // 'WEAK'
   * })(vm.ultra)
   * ```
   */
  async cmdMf1TestPrngType (this: ChameleonUltra): Promise<Mf1PrngType> {
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.MF1_DETECT_PRNG // cmd = 2002
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0]
  }

  /**
   * Use a known key to do the mifare static nested attack.
   * @param known - The known `block`, `keyType` and `key`.
   * @param target - The info of target key to be attack.
   * @param target.block - The block of target key.
   * @param target.keyType - The key type of target key.
   * @returns The result of mifare static nested attack.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer, Mf1KeyType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const key = Buffer.from('FFFFFFFFFFFF', 'hex')
   *   const res1 = await ultra.cmdMf1AcquireStaticNested({
   *     block: 0,
   *     keyType: Mf1KeyType.KEY_A,
   *     key
   *   }, {
   *     block: 4,
   *     keyType: Mf1KeyType.KEY_A
   *   })
   *   const res = {
   *     uid: res1.uid.toString('hex'),
   *     atks: _.map(res1.atks, item => ({ nt1: item.nt1.toString('hex'), nt2: item.nt2.toString('hex') })),
   *   }
   *   console.log(res)
   *   // {
   *   //   uid: 'b908a16d',
   *   //   atks: [
   *   //     { nt1: '01200145', nt2: '81901975' },
   *   //     { nt1: '01200145', nt2: 'cdd400f3' },
   *   //   ],
   *   // }
   * })(vm.ultra)
   * ```
   */
  async cmdMf1AcquireStaticNested (
    this: ChameleonUltra,
    known: Mf1KnownBlockKey,
    target: { block: number, keyType: Mf1KeyType },
  ): Promise<{ uid: Buffer, atks: Array<{ nt1: Buffer, nt2: Buffer }> }> {
    validateMf1BlockKey(known.block, known.keyType, known.key, 'known.')
    if (!isMf1BlockNo(target.block)) throw new TypeError('Invalid target.block')
    if (!isMf1KeyType(target.keyType)) throw new TypeError('Invalid target.keyType')
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.MF1_STATIC_NESTED_ACQUIRE // cmd = 2003
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!BB6sBB', known.keyType, known.block, known.key, target.keyType, target.block) })
    return Mf1AcquireStaticNestedRes.fromCmd2003((await readResp()).data)
  }

  /**
   * Acquire the data from mifare darkside attack.
   * @param block - The target block.
   * @param keyType - The target key type.
   * @param isFirst - `true` if this is the first attack.
   * @param syncMax - The max sync count of darkside attack.
   * @returns The data from mifare darkside attack.
   * @group Mifare Classic
   * @see [THE DARK SIDE OF SECURITY BY OBSCURITY and Cloning MiFare Classic Rail and Building Passes, Anywhere, Anytime](https://eprint.iacr.org/2009/137)
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Mf1KeyType, DarksideStatus } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const res1 = await ultra.cmdMf1AcquireDarkside(0, Mf1KeyType.KEY_A, true)
   *   console.log(res1)
   *   const res2 = {
   *     status: `${DarksideStatus[res1.status]} (${res1.status})`,
   *     ...(res1.status !== DarksideStatus.OK ? {} : {
   *       ar: res1.ar.toString('hex'),
   *       ks: res1.ks.toString('hex'),
   *       nr: res1.nr.toString('hex'),
   *       nt: res1.nt.toString('hex'),
   *       par: res1.par.toString('hex'),
   *       uid: res1.uid.toString('hex'),
   *     }),
   *   }
   *   console.log(res2)
   *   // {
   *   //   "ar": "00000000",
   *   //   "ks": "0c0508080f04050a",
   *   //   "nr": "00000000",
   *   //   "nt": "b346fc3d",
   *   //   "par": "0000000000000000",
   *   //   "status": "OK (0)",
   *   //   "uid": "d3efed0c"
   *   // }
   * })(vm.ultra)
   * ```
   *
   * If you want to use darkside attack to recover the key, you can use the following example code:
   *
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer, DarksideStatus, Mf1KeyType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const block = 0
   *   const keyType = Mf1KeyType.KEY_A
   *   const key = await Crypto1.darkside(
   *     async attempt => {
   *       const acquired = await ultra.cmdMf1AcquireDarkside(block, keyType, attempt === 0)
   *       console.log(_.mapValues(acquired, buf => Buffer.isBuffer(buf) ? buf.toString('hex') : buf))
   *       if (acquired.status === DarksideStatus.LUCKY_AUTH_OK) throw new Error('LUCKY_AUTH_OK')
   *       if (acquired.status !== DarksideStatus.OK) throw new Error('card is not vulnerable to Darkside attack')
   *       return acquired
   *     },
   *     async key => {
   *       return await ultra.cmdMf1CheckBlockKey({ block, keyType, key })
   *     },
   *   )
   *   console.log(`key founded: ${key.toString('hex')}`)
   * })(vm.ultra)
   * ```
   */
  async cmdMf1AcquireDarkside (
    this: ChameleonUltra,
    block: number,
    keyType: Mf1KeyType,
    isFirst: boolean | number,
    syncMax: number = 30,
  ): Promise<{
    status: DarksideStatus
    uid?: Buffer
    nt?: Buffer
    par?: Buffer
    ks?: Buffer
    nr?: Buffer
    ar?: Buffer
  }> {
    if (!_.isSafeInteger(block)) throw new TypeError('Invalid block')
    if (!isMf1KeyType(keyType)) throw new TypeError('Invalid keyType')
    if (_.isNil(isFirst)) throw new TypeError('Invalid isFirst')
    if (!_.isSafeInteger(syncMax)) throw new TypeError('Invalid syncMax')
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.MF1_DARKSIDE_ACQUIRE // cmd = 2004
    const readResp = await this.$createReadRespFn({ cmd, timeout: syncMax * 1e4 })
    await this.$sendCmd({ cmd, data: Buffer.pack('!BB?B', keyType, block, isFirst, syncMax) })
    return Mf1DarksideRes.fromCmd2004((await readResp()).data)
  }

  /**
   * Dectect the nt distance of mifare protocol.
   * @param known - The info of known key.
   * @param known.block - The block of known key.
   * @param known.key - The known key.
   * @param known.keyType - The key type of known key.
   * @returns The nt distance of mifare protocol.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer, Mf1KeyType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const key = Buffer.from('FFFFFFFFFFFF', 'hex')
   *   const res1 = await ultra.cmdMf1TestNtDistance({ block: 0, keyType: Mf1KeyType.KEY_A, key })
   *   const res2 = await ultra.cmdMf1AcquireNested(
   *     { block: 0, keyType: Mf1KeyType.KEY_A, key },
   *     { block: 4, keyType: Mf1KeyType.KEY_A },
   *   )
   *   const res = {
   *     uid: res1.uid.toString('hex'),
   *     dist: res1.dist.toString('hex'),
   *     atks: _.map(res2, item => ({
   *       nt1: item.nt1.toString('hex'),
   *       nt2: item.nt2.toString('hex'),
   *       par: item.par,
   *     }))
   *   }
   *   console.log(res)
   *   // {
   *   //   uid: '877209e1',
   *   //   dist: '00000080',
   *   //   atks: [
   *   //     { nt1: '35141fcb', nt2: '40430522', par: 7 },
   *   //     { nt1: 'cff2b3ef', nt2: '825ba8ea', par: 5 },
   *   //   ]
   *   // }
   * })(vm.ultra)
   * ```
   */
  async cmdMf1TestNtDistance (this: ChameleonUltra, known: {
    block: number
    key: Buffer
    keyType: Mf1KeyType
  }): Promise<{ uid: Buffer, dist: Buffer }> {
    validateMf1BlockKey(known.block, known.keyType, known.key, 'known.')
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.MF1_DETECT_NT_DIST // cmd = 2005
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!BB6s', known.keyType, known.block, known.key) })
    return Mf1NtDistanceRes.fromCmd2005((await readResp()).data)
  }

  /**
   * Use a known key to do the mifare nested attack.
   * @param known - The known `block`, `keyType` and `key`.
   * @param target - The info of target key to be attack.
   * @param target.block - The block of target key.
   * @param target.keyType - The key type of target key.
   * @returns The result of mifare nested attack.
   * - nt1: Unblocked explicitly random number
   * - nt2: Random number of nested verification encryption
   * - par: The 3 parity bit of nested verification encryption
   * @group Mifare Classic
   * @see [Wirelessly Pickpocketing a Mifare Classic Card](http://proxmark.org/files/Documents/13.56%20MHz%20-%20MIFARE%20Classic/Wirelessly.Pickpocketing.a.Mifare.Classic.Card-IEEE.2009.pdf)
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer, Mf1KeyType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const key = Buffer.from('FFFFFFFFFFFF', 'hex')
   *   const res1 = await ultra.cmdMf1TestNtDistance({ block: 0, keyType: Mf1KeyType.KEY_A, key })
   *   const res2 = await ultra.cmdMf1AcquireNested(
   *     { block: 0, keyType: Mf1KeyType.KEY_A, key },
   *     { block: 4, keyType: Mf1KeyType.KEY_A },
   *   )
   *   const res = {
   *     uid: res1.uid.toString('hex'),
   *     dist: res1.dist.toString('hex'),
   *     atks: res2,
   *   }
   *   console.log(res)
   *   // {
   *   //   uid: '877209e1',
   *   //   dist: '00000080',
   *   //   atks: [
   *   //     { nt1: 0x35141FCB, nt2: 0x40430522, par: 7 },
   *   //     { nt1: 0xCFF2B3EF, nt2: 0x825BA8EA, par: 5 },
   *   //   ]
   *   // }
   * })(vm.ultra)
   * ```
   */
  async cmdMf1AcquireNested (
    this: ChameleonUltra,
    known: Mf1KnownBlockKey,
    target: { block: number, keyType: Mf1KeyType },
  ): Promise<Array<{ nt1: number, nt2: number, par: number }>> {
    validateMf1BlockKey(known.block, known.keyType, known.key, 'known.')
    if (!_.isSafeInteger(target.block)) throw new TypeError('Invalid target.block')
    if (!isMf1KeyType(target.keyType)) throw new TypeError('Invalid target.keyType')
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.MF1_NESTED_ACQUIRE // cmd = 2006
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!BB6sBB', known.keyType, known.block, known.key, target.keyType, target.block) })
    return Mf1NestedRes.fromCmd2006((await readResp()).data)
  }

  /**
   * Check if the key is valid for specified block and key type.
   * @param known - The known `block`, `keyType` and `key`.
   * @returns `true` if the key is valid for specified block and key type.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer, Mf1KeyType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const key = Buffer.from('FFFFFFFFFFFF', 'hex')
   *   console.log(await ultra.cmdMf1CheckBlockKey({
   *     block: 0,
   *     keyType: Mf1KeyType.KEY_A,
   *     key,
   *   })) // true
   * })(vm.ultra)
   * ```
   */
  async cmdMf1CheckBlockKey (this: ChameleonUltra, known: Mf1KnownBlockKey): Promise<boolean> {
    const { block, keyType, key } = known
    try {
      validateMf1BlockKey(block, keyType, key)
      await this.assureDeviceMode(DeviceMode.READER)
      const cmd = Cmd.MF1_AUTH_ONE_KEY_BLOCK // cmd = 2007
      const readResp = await this.$createReadRespFn({ cmd })
      await this.$sendCmd({ cmd, data: Buffer.pack('!BB6s', keyType, block, key) })
      await readResp()
      return true
    } catch (err) {
      if (err.status === UltraResCode.MF_ERR_AUTH) return false
      throw err
    }
  }

  /**
   * Read block data from a mifare tag.
   * @param known - The known `block`, `keyType` and `key`.
   * @returns The block data read from a mifare tag.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer, Mf1KeyType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const key = Buffer.from('FFFFFFFFFFFF', 'hex')
   *   const block1 = await ultra.cmdMf1ReadBlock({
   *     block: 1,
   *     keyType: Mf1KeyType.KEY_A,
   *     key,
   *   })
   *   console.log(block1.toString('hex')) // '00000000000000000000000000000000'
   * })(vm.ultra)
   * ```
   */
  async cmdMf1ReadBlock (this: ChameleonUltra, known: Mf1KnownBlockKey): Promise<Buffer> {
    const { block, keyType, key } = known
    validateMf1BlockKey(block, keyType, key)
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.MF1_READ_ONE_BLOCK // cmd = 2008
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!BB6s', keyType, block, key) })
    return (await readResp()).data
  }

  /**
   * Write data to a mifare tag.
   * @param opts - The block to be written and the key info of the block.
   * @param opts.block - The block to be written.
   * @param opts.keyType - The key type of the block.
   * @param opts.key - The key of the block.
   * @param opts.data - The block data to be written.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer, Mf1KeyType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const key = Buffer.from('FFFFFFFFFFFF', 'hex')
   *   const block1 = Buffer.from('00000000000000000000000000000000', 'hex')
   *   await ultra.cmdMf1WriteBlock({
   *     block: 1,
   *     keyType: Mf1KeyType.KEY_A,
   *     key,
   *     data: block1,
   *   })
   * })(vm.ultra)
   * ```
   */
  async cmdMf1WriteBlock (this: ChameleonUltra, opts: {
    block: number
    keyType: Mf1KeyType
    key: Buffer
    data: Buffer
  }): Promise<void> {
    const { block, keyType, key, data } = opts
    validateMf1BlockKey(block, keyType, key)
    bufIsLenOrFail(data, 16, 'data')
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.MF1_WRITE_ONE_BLOCK // cmd = 2009
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!BB6s16s', keyType, block, key, data) })
    await readResp()
  }

  /**
   * MIFARE Classic manipulate value block
   *
   * - Decrement: decrement value by `X` (`0` ~ `2147483647`) from src to dst
   * - Increment: increment value by `X` (`0` ~ `2147483647`) from src to dst
   * - Restore: copy value from src to dst (Restore and Transfer)
   *
   * @param src - The source `block`, `keyType` and `key`.
   * @param operator - The operator of value block.
   * @param operand - The operand of value block.
   * @param dst - The destination `block`, `keyType` and `key`.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer, Mf1KeyType, Mf1VblockOperator } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const key = Buffer.from('FFFFFFFFFFFF', 'hex')
   *   const src = { block: 4, keyType: Mf1KeyType.KEY_A, key }
   *   await ultra.mf1VblockSetValue(src, { value: 2 })
   *   console.log(await ultra.mf1VblockGetValue(src))
   *   await ultra.cmdMf1VblockManipulate(
   *     { block: 4, keyType: Mf1KeyType.KEY_A, key },
   *     Mf1VblockOperator.DECREMENT, 1,
   *     { block: 4, keyType: Mf1KeyType.KEY_A, key },
   *   )
   *   console.log(await ultra.mf1VblockGetValue(src))
   * })(vm.ultra)
   * ```
   */
  async cmdMf1VblockManipulate (
    this: ChameleonUltra,
    src: Mf1KnownBlockKey,
    operator: Mf1VblockOperator,
    operand: number,
    dst: Mf1KnownBlockKey,
  ): Promise<void> {
    validateMf1BlockKey(src.block, src.keyType, src.key, 'src.')
    validateMf1BlockKey(dst.block, dst.keyType, dst.key, 'dst.')
    if (!isMf1VblockOperator(operator)) throw new TypeError('Invalid operator')
    if (!_.isSafeInteger(operand)) throw new TypeError('Invalid operand')
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.MF1_MANIPULATE_VALUE_BLOCK // cmd = 2011
    const data = Buffer.pack('!BB6sBiBB6s', src.keyType, src.block, src.key, operator, operand, dst.keyType, dst.block, dst.key)
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data })
    await readResp()
  }

  /**
   * Get value from `opts` block (MIFARE Classic value block)
   * @returns The value and address of `opts` block.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer, Mf1KeyType, Mf1VblockOperator } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const key = Buffer.from('FFFFFFFFFFFF', 'hex')
   *   const src = { block: 4, keyType: Mf1KeyType.KEY_A, key }
   *   await ultra.mf1VblockSetValue(src, { value: 2 })
   *   console.log(await ultra.mf1VblockGetValue(src))
   * })(vm.ultra)
   * ```
   */
  async mf1VblockGetValue (this: ChameleonUltra, known: Mf1KnownBlockKey): Promise<{ value: number, adr: number }> {
    const blkDt = await this.cmdMf1ReadBlock(known)
    const [val1, val2, val3] = _.times(3, i => blkDt.readInt32LE(i * 4))
    if (val1 !== val3 || val1 + val2 !== -1) throw new Error(`Invalid value of value block: ${blkDt.toString('hex')}`)
    const [adr1, adr2, adr3, adr4] = blkDt.subarray(12, 16) as unknown as number[]
    if (adr1 !== adr3 || adr2 !== adr4 || adr1 + adr2 !== 0xFF) throw new Error(`Invalid address of value block: ${blkDt.toString('hex')}`)
    return { adr: adr1, value: val1 }
  }

  /**
   * Set value X (-2147483647 ~ 2147483647) to `dst` block (MIFARE Classic value block)
   * @param dst - The destination `block`, `keyType` and `key`.
   * @param val - The value and address to be set.
   * @param val.value - The value to be set. Default is `0`.
   * @param val.adr - The address to be set. Default is `dst.block`.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer, Mf1KeyType, Mf1VblockOperator } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const key = Buffer.from('FFFFFFFFFFFF', 'hex')
   *   const src = { block: 4, keyType: Mf1KeyType.KEY_A, key }
   *   await ultra.mf1VblockSetValue(src, { value: 2 })
   *   console.log(await ultra.mf1VblockGetValue(src))
   * })(vm.ultra)
   * ```
   */
  async mf1VblockSetValue (
    this: ChameleonUltra,
    dst: Mf1KnownBlockKey,
    val: { adr?: number, value?: number },
  ): Promise<void> {
    const blkDt = new Buffer(16)
    const { value: val1 = 0, adr: adr1 = dst.block } = val
    if (!_.isSafeInteger(val1)) throw new TypeError('Invalid val.value')
    const [val2, adr2] = [-val1 - 1, 0xFF - adr1]
    blkDt.writeInt32LE(val1, 0).writeInt32LE(val2, 4).writeInt32LE(val1, 8)
    blkDt[12] = blkDt[14] = adr1
    blkDt[13] = blkDt[15] = adr2
    await this.cmdMf1WriteBlock({ ...dst, data: blkDt })
  }

  /**
   * Given a list of keys, check which is the correct key A and key B of the sectors. If you want to check more than 83 keys, you can use `mf1CheckKeysOfSectors()`.
   * @param opts.keys - The keys to be checked. Maximum length is `83`.
   * @param opts.mask - The mask of sectors. 80 bits, 2 bits/sector, the first bit is key A, the second bit is key B, `0b1` represent to skip checking the key.
   * @returns
   * - `found`: 80 bits, 2 bits/sector, the first bit is key A, the second bit is key B, `0b1` represent key is found.
   * - `sectorKeys`: 80 keys, 2 keys/sector, the first key is key A, the second key is key B. `null` represent key is not found.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const mask = Buffer.from('00000000FFFFFFFFFFFF', 'hex')
   *   const keys = Buffer.from('FFFFFFFFFFFF\n000000000000\nA0A1A2A3A4A5\nD3F7D3F7D3F7', 'hex').chunk(6)
   *   const tsStart = Date.now()
   *   const result = await ultra.cmdMf1CheckKeysOfSectors({ keys, mask })
   *   console.log(`Time: ${Date.now() - tsStart}ms`)
   *   const replacer = function (k, v) { return Buffer.isBuffer(this[k]) ? this[k].toString('hex') : v }
   *   console.log(JSON.stringify(result, replacer, 2))
   * })(vm.ultra)
   * // {
   * //   "found": "ffffffff000000000000",
   * //   "sectorKeys": [
   * //     "ffffffffffff", "ffffffffffff", "ffffffffffff", "ffffffffffff",
   * //     "ffffffffffff", "ffffffffffff", "ffffffffffff", "ffffffffffff",
   * //     "ffffffffffff", "ffffffffffff", "ffffffffffff", "ffffffffffff",
   * //     "ffffffffffff", "ffffffffffff", "ffffffffffff", "ffffffffffff",
   * //     "ffffffffffff", "ffffffffffff", "ffffffffffff", "ffffffffffff",
   * //     "ffffffffffff", "ffffffffffff", "ffffffffffff", "ffffffffffff",
   * //     "ffffffffffff", "ffffffffffff", "ffffffffffff", "ffffffffffff",
   * //     "ffffffffffff", "ffffffffffff", "ffffffffffff", "ffffffffffff",
   * //     null, null, null, null,
   * //     null, null, null, null,
   * //     null, null, null, null,
   * //     null, null, null, null,
   * //     null, null, null, null,
   * //     null, null, null, null,
   * //     null, null, null, null,
   * //     null, null, null, null,
   * //     null, null, null, null,
   * //     null, null, null, null,
   * //     null, null, null, null,
   * //     null, null, null, null,
   * //   ]
   * // }
   * ```
   */
  async cmdMf1CheckKeysOfSectors (this: ChameleonUltra, opts: { keys: Buffer[], mask: Buffer }): Promise<null | {
    found: Buffer
    sectorKeys: Array<Buffer | null>
  }> {
    opts.keys = Mf1Mixin.mf1UniqueKeys(opts.keys)
    const { keys, mask } = opts
    bufIsLenOrFail(mask, 10, 'mask')
    if (keys.length < 1 || keys.length > calcUltraMaxItemSize(BYTES_PER_MF1_KEY, 10)) throw new TypeError(`Invalid keys.length = ${keys.length}`)

    let bitsCnt = 80
    for (let b of mask) while (b > 0) [bitsCnt, b] = [bitsCnt - (b & 0b1), b >>> 1]
    if (bitsCnt < 1) return null

    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.MF1_CHECK_KEYS_OF_SECTORS // cmd = 2012
    const data = Buffer.concat([mask, ...keys])
    const timeout = READ_DEFAULT_TIMEOUT + bitsCnt * (keys.length + 1) * 100
    const readResp = await this.$createReadRespFn({ cmd, timeout })
    await this.$sendCmd({ cmd, data })
    return Mf1CheckKeysOfSectorsRes.fromCmd2012((await readResp()).data)
  }

  /**
   * Use a known key to do the mifare hardnested attack.
   * @param known - The known `block`, `keyType` and `key`.
   * @param target - The info of target key to be attack.
   * @param target.block - The block of target key.
   * @param target.keyType - The key type of target key.
   * @param target.slow - Is it a low-speed acquisition mode? Low-speed acquisition is suitable for some non-standard cards.
   * @returns The result of mifare hardnested attack.
   * - nt: tag nonce of nested authentication
   * - ntEnc: encrypted tag nonce of nested authentication
   * - par: The 8 parity bit of nested authentication
   * @group Mifare Classic
   * @see [Ciphertext-only Cryptanalysis on Hardened Mifare Classic Cards](http://proxmark.org/files/Documents/13.56%20MHz%20-%20MIFARE%20Classic/Ciphertext_only_cryptanalysis_on_hardened_mfc_cards_Carlos_Meijer.pdf)
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer, Mf1KeyType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const antiColl = _.first(await ultra.cmdHf14aScan())
   *   const key = Buffer.from('FFFFFFFFFFFF', 'hex')
   *   const res = await ultra.cmdMf1AcquireHardNested(
   *     { block: 0, keyType: Mf1KeyType.KEY_A, key },
   *     { block: 4, keyType: Mf1KeyType.KEY_A },
   *   )
   *   console.log(res)
   *   // [
   *   //   { nt: 0xCE178123, ntEnc: 0x37ADDC14, par: 0xB8 },
   *   //   { nt: 0xD9380BBF, ntEnc: 0x0080795A, par: 0xF3 },
   *   //   // ...
   *   // ]
   * })(vm.ultra)
   * ```
   */
  async cmdMf1AcquireHardNested (
    this: ChameleonUltra,
    known: Mf1KnownBlockKey,
    target: { block: number, keyType: Mf1KeyType, slow?: boolean },
  ): Promise<Array<{ nt: number, ntEnc: number, par: number }>> {
    validateMf1BlockKey(known.block, known.keyType, known.key, 'known.')
    if (!_.isSafeInteger(target.block)) throw new TypeError('Invalid target.block')
    if (!isMf1KeyType(target.keyType)) throw new TypeError('Invalid target.keyType')
    target.slow = Boolean(target.slow ?? false)
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.MF1_HARDNESTED_ACQUIRE // cmd = 2013
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!BBB6sBB', target.slow, known.keyType, known.block, known.key, target.keyType, target.block) })
    return Mf1AcquireHardNestedRes.fromCmd2013((await readResp()).data)
  }

  /**
   * Execute nested attack against FUDAN static encrypted nonce cards (FM11RF08/FM11RF08S).
   * @param opts.key - FUDAN backdoor key, currently known: `A396EFA4E24F` (default), `A31667A8CEC1`, `518B3354E760`.
   * @param opts.startSector - The first sector (inclusive) to acquire nonces from. Default: `0`.
   * @param opts.maxSectors - The end sector (exclusive) to stop at; the firmware iterates `startSector <= sector < maxSectors`, so this is an exclusive upper bound, not a count. Default: `16` (all sectors of a 1K card).
   * @group Mifare Classic
   * @see [MIFARE Classic: exposing the static encrypted nonce variant](https://eprint.iacr.org/2024/1275)
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const { default: Crypto1 } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/Crypto1/+esm')
   *   // acquire the key A and key B static encrypted nonces of sector 0; the backdoor key
   *   // differs per card, so try each known key until one authenticates
   *   const backdoorKeys = ['A396EFA4E24F', 'A31667A8CEC1', '518B3354E760']
   *   let res
   *   for (const key of backdoorKeys) {
   *     try {
   *       res = await ultra.cmdMf1AcquireStaticEncryptedNested({ key: Buffer.from(key, 'hex'), startSector: 0, maxSectors: 1 })
   *       console.log(`backdoor key = ${key}`)
   *       break
   *     } catch (err) {
   *       console.log(`backdoor key ${key} failed: ${err.message}`)
   *     }
   *   }
   *   if (res == null) throw new Error('not a FUDAN FM11RF08/FM11RF08S card, or unknown backdoor key')
   *   console.log(`uid = ${res.uid.toString(16).padStart(8, '0')}`)
   *   // cross-filter the two nonces to recover the sector's key A and key B candidates
   *   const [keysA, keysB] = Crypto1.staticEncryptedNested2x1Nt({ uid: res.uid, atks: res.atks })
   *   console.log(`key A candidates = ${JSON.stringify(keysA.map(k => k.toString('hex')))}`)
   *   console.log(`key B candidates = ${JSON.stringify(keysB.map(k => k.toString('hex')))}`)
   * })(vm.ultra)
   * ```
   */
  async cmdMf1AcquireStaticEncryptedNested (this: ChameleonUltra, opts: {
    key?: Buffer
    startSector?: number
    maxSectors?: number
  }): Promise<Mf1AcquireStaticEncryptedNestedRes> {
    const { key = Buffer.from('A396EFA4E24F', 'hex'), startSector = 0, maxSectors = 16 } = opts
    bufIsLenOrFail(key, BYTES_PER_MF1_KEY, 'key')
    const data = Buffer.pack('!6sBB', key, maxSectors, startSector)
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.MF1_ENC_NESTED_ACQUIRE // cmd = 2014
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data })
    return Mf1AcquireStaticEncryptedNestedDecoder.fromCmd2014(startSector, (await readResp()).data)
  }

  /**
   * Probe whether a card is vulnerable to the FM11RF08S static encrypted nonce attack of
   * {@link ChameleonUltra#cmdMf1AcquireStaticEncryptedNested}, which only works when the tag
   * nonce is truly *static*. Tries the known backdoor keys until one authenticates, then
   * acquires the same sector `rounds` times and checks the nonces are identical across reads.
   * @param opts.keys - Candidate backdoor keys to try, in order. Default: the three currently known keys.
   * @param opts.startSector - The first sector (inclusive) to probe. Default: `0`.
   * @param opts.maxSectors - The end sector (exclusive) to probe. Default: `startSector + 1` (one sector).
   * @param opts.rounds - How many acquisitions to compare (minimum 2). Default: `3`.
   * @returns `supported: true` with the working `key` and the first acquisition `res` (feed it straight into {@link https://taichunmin.idv.tw/chameleon-ultra.js/classes/Crypto1.Crypto1.html#staticencryptednested2x1nt | Crypto1.staticEncryptedNested2x1Nt}); `supported: false` with `key` when a backdoor key worked but the nonce is not static; `supported: false` without `key` when none authenticated.
   * @throws Re-throws any acquisition error other than a backdoor auth failure (`MF_ERR_AUTH`), so a timeout or disconnect is not mistaken for an unsupported card.
   * @group Mifare Classic
   * @see [MIFARE Classic: exposing the static encrypted nonce variant](https://eprint.iacr.org/2024/1275)
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { default: Crypto1 } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/Crypto1/+esm')
   *   const { supported, key, res } = await ultra.mf1IsStaticEncryptedNestedSupported()
   *   console.log(`supported = ${supported}, backdoor key = ${key?.toString('hex') ?? 'none'}`)
   *   if (supported) {
   *     const [keysA, keysB] = Crypto1.staticEncryptedNested2x1Nt({ uid: res.uid, atks: res.atks })
   *     console.log(`key A candidates = ${keysA.length}, key B candidates = ${keysB.length}`)
   *   }
   * })(vm.ultra)
   * ```
   */
  async mf1IsStaticEncryptedNestedSupported (this: ChameleonUltra, opts: {
    keys?: Buffer[]
    startSector?: number
    maxSectors?: number
    rounds?: number
  } = {}): Promise<{ supported: boolean, key?: Buffer, res?: Mf1AcquireStaticEncryptedNestedRes }> {
    opts.keys ??= ['A396EFA4E24F', 'A31667A8CEC1', '518B3354E760'].map(hex => Buffer.from(hex, 'hex'))
    const {
      keys,
      startSector = 0,
      maxSectors = startSector + 1,
      rounds = 3,
    } = opts
    if (keys.length < 1) throw new TypeError('opts.keys must not be empty')
    for (const key of keys) bufIsLenOrFail(key, BYTES_PER_MF1_KEY, 'keys')
    if (maxSectors <= startSector) throw new TypeError('opts.maxSectors must be greater than opts.startSector')
    const expectedAtks = (maxSectors - startSector) * 2
    const acquire = async (key: Buffer): Promise<Mf1AcquireStaticEncryptedNestedRes> =>
      await this.cmdMf1AcquireStaticEncryptedNested({ key, startSector, maxSectors })
    // null unless every requested sector is present; keyed by uid so a card swap breaks it
    const sigOf = (res: Mf1AcquireStaticEncryptedNestedRes): string | null => res.atks.length !== expectedAtks
      ? null
      : `${res.uid}#${_.map(res.atks, a => `${a.sector}:${a.keyType}:${a.ntFirstHalf}:${a.ntEnc}:${a.par}`).join('|')}`

    // first acquisition finds the backdoor key and is round 1; non-auth errors propagate
    let key: Buffer | undefined
    let res: Mf1AcquireStaticEncryptedNestedRes | undefined
    for (const candidate of keys) {
      try {
        res = await acquire(candidate)
        key = candidate
        break
      } catch (err) {
        if (err.status === UltraResCode.MF_ERR_AUTH) continue
        throw err
      }
    }
    if (key == null || res == null) return { supported: false }

    const sig = sigOf(res)
    if (sig == null) return { supported: false, key }
    for (let i = 1; i < Math.max(2, rounds); i++) {
      if (sigOf(await acquire(key)) !== sig) return { supported: false, key }
    }
    return { supported: true, key, res }
  }

  /**
   * Check keys for specified block and key type.
   * @param opts.block - The block number to check.
   * @param opts.keyType - The key type to check.
   * @param opts.keys - The keys to check.
   * @returns The found key.
   * @group Mifare Classic
   * @example
   * ```
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer, Mf1KeyType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const keys = Buffer.from('A0A1A2A3A4A5\nD3F7D3F7D3F7\nFFFFFFFFFFFF', 'hex').chunk(6)
   *   const tsStart = Date.now()
   *   const key = await ultra.cmdMf1CheckKeysOfBlock({ block: 3, keyType: Mf1KeyType.KEY_A, keys })
   *   console.log(`elapsed time: ${Date.now() - tsStart}ms, found key: ${key.toString('hex')}`)
   * })(vm.ultra)
   * ```
   */
  async cmdMf1CheckKeysOfBlock (this: ChameleonUltra, opts: {
    block: number
    keyType: Mf1KeyType
    keys: Buffer[]
  }): Promise<Buffer> {
    opts.keys = Mf1Mixin.mf1UniqueKeys(opts.keys)
    const { block, keyType, keys } = opts
    if (!isMf1BlockNo(block)) throw new TypeError('opts.block should be a integer')
    if (!isMf1KeyType(keyType)) throw new TypeError('opts.keyType should be a Mf1KeyType')
    if (keys.length < 1 || keys.length > calcUltraMaxItemSize(BYTES_PER_MF1_KEY, 3)) throw new TypeError('Invalid opts.keys.length')
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.MF1_CHECK_KEYS_ON_BLOCK // cmd = 2015
    const readResp = await this.$createReadRespFn({ cmd })
    const data = Buffer.concat([Buffer.pack('!BBB', block, keyType, keys.length), ...keys])
    await this.$sendCmd({ cmd, data })
    return (await readResp())?.data.subarray(1)
  }

  /**
   * Set the mifare block data of actived slot.
   * @param offset - The start block of actived slot.
   * @param data - The data to be set. the length of data should be multiples of 16.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdMf1EmuWriteBlock(1, Buffer.alloc(16))
   * })(vm.ultra)
   * ```
   */
  async cmdMf1EmuWriteBlock (this: ChameleonUltra, offset: number, data: Buffer): Promise<void> {
    if (!_.isSafeInteger(offset)) throw new TypeError('Invalid offset')
    if (!Buffer.isBuffer(data) || data.length % 16 !== 0) throw new TypeError('data must be a Buffer with length be multiples of 16')
    const cmd = Cmd.MF1_WRITE_EMU_BLOCK_DATA // cmd = 4000
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack(`!B${data.length}s`, offset, data) })
    await readResp()
  }

  /**
   * Enable or disable the mifare MFKey32 detection and clear the data of detections.
   * @param enable - `true` to enable the detection, `false` to disable the detection.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdMf1SetDetectionEnable(true)
   * })(vm.ultra)
   * ```
   */
  async cmdMf1SetDetectionEnable (this: ChameleonUltra, enable: boolean | number): Promise<void> {
    if (_.isNil(enable)) throw new TypeError('enable is required')
    const cmd = Cmd.MF1_SET_DETECTION_ENABLE // cmd = 4004
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!?', enable) })
    await readResp()
  }

  /**
   * Get the count of mifare MFKey32 detections.
   * @returns The count of mifare MFKey32 detections.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdMf1GetDetectionCount()) // 0
   * })(vm.ultra)
   * ```
   */
  async cmdMf1GetDetectionCount (this: ChameleonUltra): Promise<number> {
    const cmd = Cmd.MF1_GET_DETECTION_COUNT // cmd = 4005
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data.readUInt32BE()
  }

  /**
   * Get the data of mifare MFKey32 detections.
   * @param offset - The start log of detections to be get.
   * @returns The mifare MFKey32 detections.
   * @group Mifare Classic
   * @see
   * 1. [Dismantling MIFARE Classic](http://proxmark.org/files/Documents/13.56%20MHz%20-%20MIFARE%20Classic/Dismantling.MIFARE.Classic-ESORICS.2008.pdf)
   * 2. [Recovering MIFARE Classic keys](https://docs.flipper.net/nfc/mfkey32)
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const logs = await ultra.cmdMf1GetDetectionLogs(0)
   *   console.log(logs)
   *   /**
   *    * {
   *    *   "block": 2,
   *    *   "isKeyB": 1,
   *    *   "isNested": 0,
   *    *   "uid": Buffer.from('65535d33', 'hex'),
   *    *   "nt": Buffer.from('cb7b9ed9', 'hex'),
   *    *   "nr": Buffer.from('5a8ffec6', 'hex'),
   *    *   "ar": Buffer.from('5c7c6f89', 'hex'),
   *    * }
   *    *\/
   * })(vm.ultra)
   * ```
   */
  async cmdMf1GetDetectionLogs (this: ChameleonUltra, offset: number = 0): Promise<Array<{
    block: number
    isKeyB: boolean
    isNested: boolean
    uid: Buffer
    nt: Buffer
    nr: Buffer
    ar: Buffer
  }>> {
    if (!_.isSafeInteger(offset)) throw new TypeError('Invalid offset')
    const cmd = Cmd.MF1_GET_DETECTION_LOG // cmd = 4006
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!I', offset) })
    return Mf1DetectionLog.fromCmd4006((await readResp()).data)
  }

  /**
   * Get the feature of mifare MFKey32 detections is enabled or not.
   * @returns `true` if the feature of mifare MFKey32 detections is enabled, otherwise return `false`.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdMf1GetDetectionEnable()) // false
   * })(vm.ultra)
   * ```
   */
  async cmdMf1GetDetectionEnable (this: ChameleonUltra): Promise<boolean> {
    const cmd = Cmd.MF1_GET_DETECTION_ENABLE // cmd = 4007
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0] === 1
  }

  /**
   * Get the mifare block data of actived slot.
   * @param offset - The start block of actived slot.
   * @param length - The count of blocks to be get.
   * @returns The mifare block data of actived slot.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const data = await ultra.cmdMf1EmuReadBlock(1)
   *   console.log(data.toString('hex')) // '00000000000000000000000000000000'
   * })(vm.ultra)
   * ```
   */
  async cmdMf1EmuReadBlock (this: ChameleonUltra, offset: number = 0, length: number = 1): Promise<Buffer> {
    const cmd = Cmd.MF1_READ_EMU_BLOCK_DATA // cmd = 4008
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!BB', offset, length) })
    return (await readResp()).data
  }

  /**
   * Get the mifare settings of actived slot.
   * @returns The mifare settings of actived slot.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const mf1Settings = await ultra.cmdMf1GetEmuSettings()
   *   console.log(JSON.stringify(mf1Settings))
   *   /*
   *   {
   *     "detection": false,
   *     "gen1a": false,
   *     "gen2": false,
   *     "antiColl": false,
   *     "write": 0
   *   }
   *   *\/
   * })(vm.ultra)
   * ```
   */
  async cmdMf1GetEmuSettings (this: ChameleonUltra): Promise<{
    detection: boolean
    gen1a: boolean
    gen2: boolean
    antiColl: boolean
    write: Mf1EmuWriteMode
  }> {
    const cmd = Cmd.MF1_GET_EMULATOR_CONFIG // cmd = 4009
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return Mf1EmuSettings.fromCmd4009((await readResp()).data)
  }

  /**
   * Set the mifare gen1a mode of actived slot.
   * @returns The mifare gen1a mode of actived slot.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdMf1GetGen1aMode()) // false
   * })(vm.ultra)
   * ```
   */
  async cmdMf1GetGen1aMode (this: ChameleonUltra): Promise<boolean> {
    const cmd = Cmd.MF1_GET_GEN1A_MODE // cmd = 4010
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0] === 1
  }

  /**
   * Set the mifare gen1a mode of actived slot.
   * @param enable - `true` to enable the gen1a mode, `false` to disable the gen1a mode.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdMf1SetGen1aMode(false)
   * })(vm.ultra)
   * ```
   */
  async cmdMf1SetGen1aMode (this: ChameleonUltra, enable: boolean | number): Promise<void> {
    if (_.isNil(enable)) throw new TypeError('enable is required')
    const cmd = Cmd.MF1_SET_GEN1A_MODE // cmd = 4011
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!?', enable) })
    await readResp()
  }

  /**
   * Get the mifare gen2 mode of actived slot.
   * @returns The mifare gen2 mode of actived slot.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdMf1GetGen2Mode()) // false
   * })(vm.ultra)
   * ```
   */
  async cmdMf1GetGen2Mode (this: ChameleonUltra): Promise<boolean> {
    const cmd = Cmd.MF1_GET_GEN2_MODE // cmd = 4012
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0] === 1
  }

  /**
   * Set the mifare gen2 mode of actived slot.
   * @param enable - `true` to enable the gen2 mode, `false` to disable the gen2 mode.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdMf1SetGen2Mode(false)
   * })(vm.ultra)
   * ```
   */
  async cmdMf1SetGen2Mode (this: ChameleonUltra, enable: boolean | number): Promise<void> {
    if (_.isNil(enable)) throw new TypeError('enable is required')
    const cmd = Cmd.MF1_SET_GEN2_MODE // cmd = 4013
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!?', enable) })
    await readResp()
  }

  /**
   * Get the mode of actived slot that using anti-collision data from block 0 for 4 byte UID tags or not.
   * @returns The mode of actived slot that using anti-collision data from block 0 for 4 byte UID tags or not.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdMf1GetAntiCollMode()) // false
   * })(vm.ultra)
   * ```
   */
  async cmdMf1GetAntiCollMode (this: ChameleonUltra): Promise<boolean> {
    const cmd = Cmd.MF1_GET_BLOCK_ANTI_COLL_MODE // cmd = 4014
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0] === 1
  }

  /**
   * Set the mode of actived slot that using anti-collision data from block 0 for 4 byte UID tags or not.
   * @param enable - `true` to enable the mode, `false` to disable the mode.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdMf1SetAntiCollMode(false)
   * })(vm.ultra)
   * ```
   */
  async cmdMf1SetAntiCollMode (this: ChameleonUltra, enable: boolean | number): Promise<void> {
    if (_.isNil(enable)) throw new TypeError('enable is required')
    const cmd = Cmd.MF1_SET_BLOCK_ANTI_COLL_MODE // cmd = 4015
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!?', enable) })
    await readResp()
  }

  /**
   * Get the mifare write mode of actived slot.
   * @returns The mifare write mode of actived slot.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Mf1EmuWriteMode } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   console.log(Mf1EmuWriteMode[await ultra.cmdMf1GetWriteMode()]) // NORMAL
   * })(vm.ultra)
   * ```
   */
  async cmdMf1GetWriteMode (this: ChameleonUltra): Promise<Mf1EmuWriteMode> {
    const cmd = Cmd.MF1_GET_WRITE_MODE // cmd = 4016
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0]
  }

  /**
   * Set the mifare write mode of actived slot.
   * @param mode - The mifare write mode of actived slot.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Mf1EmuWriteMode } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdMf1SetWriteMode(Mf1EmuWriteMode.NORMAL)
   * })(vm.ultra)
   * ```
   */
  async cmdMf1SetWriteMode (this: ChameleonUltra, mode: Mf1EmuWriteMode): Promise<void> {
    if (!isMf1EmuWriteMode(mode)) throw new TypeError('Invalid mode')
    const cmd = Cmd.MF1_SET_WRITE_MODE // cmd = 4017
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!B', mode) })
    await readResp()
  }

  /**
   * Set whether the mifare classic emulator of actived slot resets its state when the reader field is lost.
   * @param enable - `true` to reset the emulator state on field off, `false` to keep it.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdMf1SetFieldOffDoReset(false)
   * })(vm.ultra)
   * ```
   */
  async cmdMf1SetFieldOffDoReset (this: ChameleonUltra, enable: boolean | number): Promise<void> {
    if (_.isNil(enable)) throw new TypeError('enable is required')
    const cmd = Cmd.MF1_SET_FIELD_OFF_DO_RESET // cmd = 4038
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!?', enable) })
    await readResp()
  }

  /**
   * Get whether the mifare classic emulator of actived slot resets its state when the reader field is lost.
   * @returns `true` if the emulator state is reset on field off.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdMf1GetFieldOffDoReset()) // false
   * })(vm.ultra)
   * ```
   */
  async cmdMf1GetFieldOffDoReset (this: ChameleonUltra): Promise<boolean> {
    const cmd = Cmd.MF1_GET_FIELD_OFF_DO_RESET // cmd = 4039
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0] === 1
  }

  /**
   * Get the PRNG type used by the mifare classic emulator of actived slot to generate auth nonces.
   * @returns The PRNG type of actived slot.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Mf1PrngType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   console.log(Mf1PrngType[await ultra.cmdMf1GetPrngType()]) // WEAK
   * })(vm.ultra)
   * ```
   */
  async cmdMf1GetPrngType (this: ChameleonUltra): Promise<Mf1PrngType> {
    const cmd = Cmd.MF1_GET_PRNG_TYPE // cmd = 4040
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0]
  }

  /**
   * Set the PRNG type used by the mifare classic emulator of actived slot to generate auth nonces.
   * @param prngType - The PRNG type of actived slot.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Mf1PrngType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdMf1SetPrngType(Mf1PrngType.WEAK)
   * })(vm.ultra)
   * ```
   */
  async cmdMf1SetPrngType (this: ChameleonUltra, prngType: Mf1PrngType): Promise<void> {
    if (!isMf1PrngType(prngType)) throw new TypeError('Invalid prngType')
    const cmd = Cmd.MF1_SET_PRNG_TYPE // cmd = 4041
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!B', prngType) })
    await readResp()
  }

  /**
   * Send Mifare Classic HALT command and close RF field.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.mf1Halt()
   * })(vm.ultra)
   * ```
   */
  async mf1Halt (this: ChameleonUltra): Promise<void> {
    await this.cmdHf14aRaw({ appendCrc: true, data: Buffer.pack('!H', 0x5000), waitResponse: false }) // HALT + close RF field
  }

  /**
   * Magic auth helper function for mifare gen1a tag.
   * @param cb - The callback function to be executed after auth.
   * @returns The result of callback function.
   * @group Mifare Classic
   */
  async _mf1Gen1aAuth<T extends (...args: any) => any> (this: ChameleonUltra, cb: T): Promise<Awaited<ReturnType<T>>> {
    try {
      if (_.isNil(cb)) throw new TypeError('cb is required')
      await this.mf1Halt()
      const resp1 = await this.cmdHf14aRaw({ data: Buffer.pack('!B', 0x40), dataBitLength: 7, keepRfField: true }) // 0x40 (7)
        .catch(err => { throw new Error(`Gen1a auth failed 1: ${err.message}`, { cause: err }) })
      if (resp1[0] !== 0x0A) throw new Error('Gen1a auth failed 1')
      const resp2 = await this.cmdHf14aRaw({ data: Buffer.pack('!B', 0x43), keepRfField: true }) // 0x43
        .catch(err => { throw new Error(`Gen1a auth failed 2: ${err.message}`, { cause: err }) })
      if (resp2[0] !== 0x0A) throw new Error('Gen1a auth failed 2')
      return await cb()
    } finally {
      if (this.isConnected()) await this.mf1Halt()
    }
  }

  /**
   * Read blocks from Mifare Classic Gen1a.
   * @param offset - The start block of Mifare Classic Gen1a.
   * @param length - The amount of blocks to read.
   * @returns The blocks data.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const card = await ultra.mf1Gen1aReadBlocks(0, 64)
   *   console.log(_.map(card.chunk(16), chunk => chunk.toString('hex')).join('\n'))
   * })(vm.ultra)
   * ```
   */
  async mf1Gen1aReadBlocks (this: ChameleonUltra, offset: number, length: number = 1): Promise<Buffer> {
    if (!_.isSafeInteger(offset)) throw new TypeError('Invalid offset')
    if (!_.isSafeInteger(length)) throw new TypeError('Invalid length')
    return await this._mf1Gen1aAuth(async () => {
      const buf = new Buffer(length * 16)
      for (let i = 0; i < length; i++) {
        buf.set(await this.cmdHf14aRaw({
          appendCrc: true,
          checkResponseCrc: true,
          data: Buffer.pack('!BB', 0x30, offset + i),
          keepRfField: true,
        }), i * 16)
      }
      return buf
    })
  }

  /**
   * Write blocks to Mifare Classic Gen1a.
   * @param offset - The start block of Mifare Classic Gen1a.
   * @param data - The blocks data to write.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.mf1Gen1aWriteBlocks(1, new Buffer(16))
   * })(vm.ultra)
   * ```
   */
  async mf1Gen1aWriteBlocks (this: ChameleonUltra, offset: number, data: Buffer): Promise<void> {
    if (!_.isSafeInteger(offset)) throw new TypeError('Invalid offset')
    if (!Buffer.isBuffer(data) || data.length % 16 !== 0) throw new TypeError('data must be a Buffer with length be multiples of 16')
    await this._mf1Gen1aAuth(async () => {
      const blocks = data.chunk(16)
      for (let i = 0; i < blocks.length; i++) {
        const resp1 = await this.cmdHf14aRaw({ appendCrc: true, data: Buffer.pack('!BB', 0xA0, offset + i), keepRfField: true })
        if (resp1[0] !== 0x0A) throw new Error('Gen1a write failed 1')
        const resp2 = await this.cmdHf14aRaw({ appendCrc: true, data: blocks[i], keepRfField: true })
        if (resp2[0] !== 0x0A) throw new Error('Gen1a write failed 2')
      }
    })
  }

  /**
   * Get the blockNo of sector trailer.
   * @param sector - The sector number.
   * @returns The blockNo of sector trailer.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { ChameleonUltra } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   console.log(ChameleonUltra.mf1TrailerBlockNoOfSector(0)) // 3
   * })()
   * ```
   */
  static mf1TrailerBlockNoOfSector (sector: number): number {
    return sector < 32 ? sector * 4 + 3 : sector * 16 - 369
  }

  /**
   * Given a list of keys, check which is the correct key A and key B of the sector.
   * @param sector - The sector number to be checked.
   * @param keys - The keys dictionary.
   * @returns The Key A and Key B of the sector.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const keys = Buffer.from('FFFFFFFFFFFF\n000000000000\nA0A1A2A3A4A5\nD3F7D3F7D3F7', 'hex').chunk(6)
   *   const sectorKey = await ultra.mf1CheckSectorKeys(0, keys)
   *   console.log(_.mapValues(sectorKey, key => key.toString('hex')))
   *   // { "96": "ffffffffffff", "97": "ffffffffffff" }
   * })(vm.ultra)
   * ```
   */
  async mf1CheckSectorKeys (this: ChameleonUltra, sector: number, keys: Buffer[]): Promise<PartialRecord<Mf1KeyType, Buffer>> {
    if (!_.isSafeInteger(sector)) throw new TypeError('Invalid sector')
    const mask = Buffer.alloc(10, 0xFF)
    mask[sector >>> 2] ^= 3 << (6 - sector % 4 * 2)
    const [ka, kb] = (await this.mf1CheckKeysOfSectors({ keys, mask })).slice(sector * 2).slice(0, 2)
    return _.omitBy({
      [Mf1KeyType.KEY_A]: ka,
      [Mf1KeyType.KEY_B]: kb,
    }, _.isNil)
  }

  /**
   * Mifare Classic check keys of sectors.
   * @param opts.chunkSize - `keys` will be chunked by this size.
   * @param opts.keys - The keys to be checked.
   * @param opts.mask - The mask of sectors. 80 bits, 2 bits/sector, the first bit is key A, the second bit is key B, 0b1 represent to skip checking the key.
   * @param opts.maxSectors - The max sectors to be check.
   * @param opts.onChunkKeys - The callback function to be invoked before checking every chunk of keys.
   * @group Mifare Classic
   * @returns
   */
  async mf1CheckKeysOfSectors (this: ChameleonUltra, opts: {
    chunkSize?: number
    keys: Buffer[]
    mask?: Buffer
    maxSectors?: number
    onChunkKeys?: (opts: { keys: Buffer[], mask: Buffer }) => Promise<unknown>
  }): Promise<Array<Buffer | null>> {
    let { chunkSize = 20, keys, mask = new Buffer(10), maxSectors = 40, onChunkKeys } = opts
    keys = Mf1Mixin.mf1UniqueKeys(keys)
    if (keys.length === 0) throw new TypeError('Invalid keys')
    if (!Buffer.isBuffer(mask)) mask = new Buffer(10)
    else if (mask.length !== 10) {
      const buf = new Buffer(10)
      buf.copy(mask, 0, 0, 10)
      mask = buf
    }
    // console.log({ chunkSize, keys, mask, maxSectors })
    for (let i = maxSectors ?? 40; i < 40; i++) mask[i >>> 2] |= 3 << (6 - i % 4 * 2)

    const foundKeys: Array<Buffer | null> = new Array(maxSectors * 2).fill(null)
    for (const chunkKeys of _.chunk(keys, chunkSize)) {
      await onChunkKeys?.({ keys: chunkKeys, mask })
      const tmp = await this.cmdMf1CheckKeysOfSectors({ keys: chunkKeys, mask })
      if (_.isNil(tmp)) break // all founded
      mask.or(tmp.found)
      for (let i = 0; i < maxSectors * 2; i++) {
        if (_.isNil(tmp.sectorKeys[i])) continue
        foundKeys[i] = tmp.sectorKeys[i]
      }
    }
    return foundKeys
  }

  /**
   * Read a block data of Mifare Classic by given keys.
   * @param block - The block number to be read.
   * @param keys - The keys dictionary.
   * @returns The block data read from a mifare tag. An error is thrown if the block cannot be read.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const keys = Buffer.from('FFFFFFFFFFFF\n000000000000\nA0A1A2A3A4A5\nD3F7D3F7D3F7', 'hex').chunk(6)
   *   const data = await ultra.mf1ReadBlockByKeys(0, keys)
   *   console.log(data.toString('hex'))
   * })(vm.ultra)
   * ```
   */
  async mf1ReadBlockByKeys (this: ChameleonUltra, block: number, keys: Buffer[]): Promise<Buffer> {
    const sector = Math.trunc(block / 4)
    const sectorKey = await this.mf1CheckSectorKeys(sector, keys)
    if (_.isEmpty(sectorKey)) throw new Error('No valid key')
    for (const keyType of [Mf1KeyType.KEY_B, Mf1KeyType.KEY_A]) {
      const key = sectorKey[keyType]
      if (_.isNil(key)) continue
      try {
        return await this.cmdMf1ReadBlock({ block, keyType, key })
      } catch (err) {
        if (!this.isConnected()) throw err
        this.$emitDebug('mf1', `Failed to read block ${block} with ${Mf1KeyType[keyType]} = ${toUpperHex(key)}`)
      }
    }
    throw new Error(`Failed to read block ${block}`)
  }

  /**
   * Read a sector data of Mifare Classic by given keys.
   * @param sector - The sector number to be read.
   * @param keys - The keys dictionary.
   * @returns The sector data and the read status of each block.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer, Mf1KeyType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const keys = Buffer.from('FFFFFFFFFFFF\n000000000000\nA0A1A2A3A4A5\nD3F7D3F7D3F7', 'hex').chunk(6)
   *   const { data, success } = await ultra.mf1ReadSectorByKeys(0, keys)
   *   console.log({ data: data.toString('hex'), success })
   *   // { "data": "...", "success": [true, true, true, true] }
   * })(vm.ultra)
   * ```
   */
  async mf1ReadSectorByKeys (this: ChameleonUltra, sector: number, keys: Buffer[]): Promise<{ data: Buffer, success: boolean[] }> {
    const sectorKey = await this.mf1CheckSectorKeys(sector, keys)
    if (_.isEmpty(sectorKey)) throw new Error('No valid key')
    const [secBlks, secBlkStart, secBytes] = sector < 32 ? [4, sector * 4, 64] : [16, sector * 16 - 384, 256]
    const data = new Buffer(secBytes)
    const success = _.times(secBlks, () => false)
    for (let i = 0; i < secBlks; i++) {
      for (const keyType of [Mf1KeyType.KEY_B, Mf1KeyType.KEY_A]) {
        const key = sectorKey[keyType]
        if (_.isNil(key)) continue
        try {
          data.set(await this.cmdMf1ReadBlock({ block: secBlkStart + i, keyType, key }), i * 16)
          success[i] = true
          break
        } catch (err) {
          if (!this.isConnected()) throw err
          this.$emitDebug('mf1', `Failed to read block ${sector * 4 + i} with ${Mf1KeyType[keyType]} = ${toUpperHex(key)}`)
        }
      }
    }
    if (!_.isNil(sectorKey[Mf1KeyType.KEY_A])) data.subarray(-16).set(sectorKey[Mf1KeyType.KEY_A])
    if (!_.isNil(sectorKey[Mf1KeyType.KEY_B])) data.subarray(-6).set(sectorKey[Mf1KeyType.KEY_B])
    return { data, success }
  }

  /**
   * Write a block data to Mifare Classic by given keys.
   * @param block - The block number to be written.
   * @param keys - The keys dictionary.
   * @param data - Block data
   * @returns An error is thrown if the block cannot be write.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const keys = Buffer.from('FFFFFFFFFFFF\n000000000000\nA0A1A2A3A4A5\nD3F7D3F7D3F7', 'hex').chunk(6)
   *   const data = Buffer.from('00000000000000000000000000000000', 'hex')
   *   await ultra.mf1WriteBlockByKeys(1, keys, data)
   * })(vm.ultra)
   * ```
   */
  async mf1WriteBlockByKeys (this: ChameleonUltra, block: number, keys: Buffer[], data: Buffer): Promise<void> {
    bufIsLenOrFail(data, 16, 'data')
    if (block % 4 === 3 && !Mf1Mixin.mf1IsValidAcl(data)) throw new TypeError('Invalid ACL bytes of data')
    const sector = Math.trunc(block / 4)
    const sectorKey = await this.mf1CheckSectorKeys(sector, keys)
    if (_.isEmpty(sectorKey)) throw new Error('No valid key')
    for (const keyType of [Mf1KeyType.KEY_B, Mf1KeyType.KEY_A]) {
      const key = sectorKey[keyType]
      if (_.isNil(key)) continue
      try {
        await this.cmdMf1WriteBlock({ block, keyType, key, data })
        return
      } catch (err) {
        if (!this.isConnected()) throw err
        this.$emitDebug('mf1', `Failed to write block ${block} with ${Mf1KeyType[keyType]} = ${toUpperHex(key)}`)
      }
    }
    throw new Error(`Failed to write block ${block}`)
  }

  /**
   * Write a sector data to Mifare Classic by given keys.
   * @param sector - The sector number to be written.
   * @param keys - The key dictionary.
   * @param data - Sector data
   * @returns the write status of each block.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const keys = Buffer.from('FFFFFFFFFFFF\n000000000000\nA0A1A2A3A4A5\nD3F7D3F7D3F7', 'hex').chunk(6)
   *   const data = Buffer.concat([
   *     Buffer.from('00000000000000000000000000000000', 'hex'),
   *     Buffer.from('00000000000000000000000000000000', 'hex'),
   *     Buffer.from('00000000000000000000000000000000', 'hex'),
   *     Buffer.from('ffffffffffffff078069ffffffffffff', 'hex'),
   *   ])
   *   const { success } = await ultra.mf1WriteSectorByKeys(1, keys, data)
   *   console.log(success)
   *   // [true, true, true, true]
   * })(vm.ultra)
   * ```
   */
  async mf1WriteSectorByKeys (this: ChameleonUltra, sector: number, keys: Buffer[], data: Buffer): Promise<{ success: boolean[] }> {
    bufIsLenOrFail(data, 64, 'data')
    if (!Mf1Mixin.mf1IsValidAcl(data)) throw new TypeError('Invalid ACL bytes of data')
    const sectorKey = await this.mf1CheckSectorKeys(sector, keys)
    if (_.isEmpty(sectorKey)) throw new Error('No valid key')
    const success = _.times(4, () => false)
    for (let i = 0; i < 4; i++) {
      for (const keyType of [Mf1KeyType.KEY_B, Mf1KeyType.KEY_A]) {
        const key = sectorKey[keyType]
        if (_.isNil(key)) continue
        try {
          await this.cmdMf1WriteBlock({ block: sector * 4 + i, keyType, key, data: data.subarray(i * 16).subarray(0, 16) })
          success[i] = true
          break
        } catch (err) {
          if (!this.isConnected()) throw err
          this.$emitDebug('mf1', `Failed to write block ${sector * 4 + i} with ${Mf1KeyType[keyType]} = ${toUpperHex(key)}`)
        }
      }
    }
    return { success }
  }

  /**
   * Check acl bytes of ACL, block or sector.
   * @param data - Data of ACL, block or sector.
   * @returns `true` if the acl bytes is valid, `false` otherwise.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { Buffer, ChameleonUltra } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   console.log(ChameleonUltra.mf1IsValidAcl(Buffer.from('ff078069', 'hex'))) // true
   * })()
   * ```
   */
  static mf1IsValidAcl (data: Buffer): boolean {
    bufIsLenOrFail(data, [3, 4, 16, 64], 'data')
    if (data.length === 16) data = data.subarray(6)
    else if (data.length === 64) data = data.subarray(54)

    const acl: number[] = []
    for (let i = 0; i < 3; i++) acl.push((data[i] & 0xF0) >>> 4, data[i] & 0x0F)
    return _.every([[1, 2], [0, 5], [3, 4]], ([a, b]: [number, number]) => (acl[a] ^ acl[b]) === 0xF)
  }

  /**
   * Remove duplicated and invalid Mifare Classic keys.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { Buffer, ChameleonUltra } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   let keys = Buffer.from('FFFFFFFFFFFF\nFFFFFFFFFFFF\nA0A1A2A3A4A5\nD3F7D3F7D3F7', 'hex').chunk(6)
   *   console.log(`keys.length = ${keys.length}`)
   *   keys = ChameleonUltra.mf1UniqueKeys(keys)
   *   console.log(`keys.length = ${keys.length}`)
   * })()
   * ```
   */
  static mf1UniqueKeys (keys: Buffer[]): Buffer[] {
    return _.uniqWith(_.filter(keys, key => Buffer.isBuffer(key) && key.length === BYTES_PER_MF1_KEY), Buffer.equals)
  }

  /**
   * Generate block 0 (manufacturer block) for magic mifare classic tag.
   * @param opts.tagType - The tag type of the mifare classic tag. Default to `MIFARE_1024`.
   * @param opts.atqa - The ATQA of the tag.
   * @param opts.buf - If provided, the data will be written to this buffer.
   * @param opts.sak - The SAK of the tag.
   * @param opts.uid - The UID of the tag.
   * @group Mifare Classic
   * @example
   * 4 bytes UID example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { Buffer, ChameleonUltra } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const block0 = ChameleonUltra.mf1GenMagicBlock0({
   *     uid: Buffer.from('deadbeef', 'hex'),
   *     atqa: Buffer.from('0004', 'hex').reverse(),
   *     sak: Buffer.of(0x08),
   *   })
   *   console.log(block0.toString('hex')) // deadbeef220804000000000000000000
   * })()
   * ```
   * @example
   * 7 bytes UID example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { Buffer, ChameleonUltra } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const block0 = ChameleonUltra.mf1GenMagicBlock0({
   *     uid: Buffer.from('04FE5572AA4880', 'hex'),
   *   })
   *   console.log(block0.toString('hex')) // 04FE5572AA4880884400C82000000000
   * })()
   * ```
   */
  static mf1GenMagicBlock0 (opts: {
    atqa?: Buffer
    buf?: Buffer
    sak?: Buffer
    uid: Buffer
    tagType?: TagType
  }): Buffer {
    opts.tagType ??= TagType.MIFARE_1024
    if (!isTagType(opts.tagType)) throw new TypeError('Invalid tagType')
    const buf = opts.buf ?? new Buffer(16)
    if (!Buffer.isBuffer(buf) || buf.length < 16) throw new TypeError('Invalid buf')
    bufIsLenOrFail(opts.uid, [4, 7, 10], 'uid')
    if (!_.isNil(opts.sak)) bufIsLenOrFail(opts.sak, 1, 'sak')
    if (!_.isNil(opts.atqa)) bufIsLenOrFail(opts.atqa, 2, 'atqa')

    const atqaSak: [number[], number[]] | undefined = _.get(Mf1AtqaSakDefaultMap, [opts.uid.length, opts.tagType])
    if (_.isNil(atqaSak)) throw new Error('Unable to generate magic block 0 for the given opts')

    opts.atqa ??= Buffer.from(atqaSak[0])
    opts.sak ??= Buffer.from(atqaSak[1])
    if (opts.uid.length === 4) {
      buf.pack('!4sBB2s', opts.uid, opts.uid.xor(), opts.sak[0], opts.atqa)
    } else if (opts.uid.length === 7) {
      opts.sak[0] |= 0x80
      buf.pack('!7sB2s6s', opts.uid, opts.sak[0], opts.atqa, Buffer.from('C82000000000', 'hex'))
    }
    return buf
  }

  /**
   * Generate empty dump for magic mifare classic tag.
   * @param opts.atqa - The ATQA of the tag.
   * @param opts.buf - If provided, the data will be written to this buffer.
   * @param opts.sak - The SAK of the tag.
   * @param opts.tagType - The tag type of the mifare classic tag.
   * @param opts.uid - The UID of the tag.
   * @group Mifare Classic
   * @returns The empty dump for magic mifare classic tag.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { Buffer, ChameleonUltra, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const dump = ChameleonUltra.mf1GenEmptyDump({
   *     uid: Buffer.from('deadbeef', 'hex'),
   *     atqa: Buffer.from('0004', 'hex').reverse(),
   *     sak: Buffer.of(0x08),
   *     tagType: TagType.MIFARE_1024,
   *   })
   *   console.log(dump.chunk(16).map(blk => blk.toString('hex')).join('\n'))
   * })()
   * ```
   */
  static mf1GenEmptyDump (opts: {
    atqa?: Buffer
    buf?: Buffer
    sak?: Buffer
    tagType?: TagType
    uid?: Buffer
  } = {}): Buffer {
    opts.tagType ??= TagType.MIFARE_1024
    opts.uid ??= Buffer.of(0xDE, 0xAD, 0xBE, 0xEF)
    const blkAcl = Buffer.from('FFFFFFFFFFFFFF078069FFFFFFFFFFFF', 'hex')

    switch (opts.tagType) {
      case TagType.MIFARE_1024:
        opts.buf ??= new Buffer(1024)
        bufIsLenOrFail(opts.buf, 1024, 'buf')
        Mf1Mixin.mf1GenMagicBlock0(opts as any)
        for (let i = 0; i < 16; i++) opts.buf.set(blkAcl, i * 64 + 48) // block 4n+3
        return opts.buf

      case TagType.MIFARE_2048:
        opts.buf ??= new Buffer(2048)
        bufIsLenOrFail(opts.buf, 2048, 'buf')
        Mf1Mixin.mf1GenMagicBlock0(opts as any)
        for (let i = 0; i < 32; i++) opts.buf.set(blkAcl, i * 64 + 48) // block 4n+3
        return opts.buf

      case TagType.MIFARE_4096:
        opts.buf ??= new Buffer(4096)
        bufIsLenOrFail(opts.buf, 4096, 'buf')
        Mf1Mixin.mf1GenMagicBlock0(opts as any)
        for (let i = 0; i < 32; i++) opts.buf.set(blkAcl, i * 64 + 48) // block 4n+3
        for (let i = 32; i < 40; i++) opts.buf.set(blkAcl, i * 256 - 5904) // block 16n+15
        return opts.buf

      default:
        throw new Error(`opts.tagType is not supported: ${TagType[opts.tagType] ?? opts.tagType}`)
    }
  }

  /**
   * Convert dump to [Proxmark3](https://github.com/RfidResearchGroup/proxmark3) compatible JSON Object for exporting Mifare Classic.
   * @param opts.atqa - The ATQA of the tag.
   * @param opts.ats - The ATS of the tag.
   * @param opts.body - The body of the tag.
   * @param opts.sak - The SAK of the tag.
   * @param opts.uid - The UID of the tag.
   * @returns The JSON Object for exporting Mifare Classic.
   * @group Mifare Classic
   * @see [loadFileJSONex | RfidResearchGroup/proxmark3](https://github.com/RfidResearchGroup/proxmark3/blob/c3a7a11ae78558f1cc187570f40e023dd24f8fb6/client/src/fileutils.c#L1444)
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { Buffer, ChameleonUltra, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const dump = ChameleonUltra.mf1GenEmptyDump({ tagType: TagType.MIFARE_1024 })
   *   const json = ChameleonUltra.mf1DumpToPm3Json({
   *     atqa: Buffer.from('0004', 'hex').reverse(),
   *     body: dump,
   *     sak: Buffer.of(0x08),
   *     uid: Buffer.from('deadbeef', 'hex'),
   *   })
   *   console.log(json)
   * })()
   * ```
   */
  static mf1DumpToPm3Json (opts: {
    atqa: Buffer
    ats?: Buffer
    body: Buffer
    sak: Buffer
    sig?: Buffer
    uid: Buffer
  }): Mf1DumpToPm3JsonResp {
    const { body } = opts
    if (!Buffer.isBuffer(body)) throw new TypeError('body must be a Buffer')
    if (body.length % 16 !== 0) throw new Error('Invalid body length')
    bufIsLenOrFail(opts.atqa, 2, 'atqa')
    bufIsLenOrFail(opts.sak, 1, 'sak')
    const blocks = _.fromPairs(_.map(body.chunk(16), (block, blockNo) => [blockNo, toUpperHex(block)]))
    return {
      Created: 'chameleon-ultra.js',
      FileType: 'mfc v3',
      blocks,
      Card: {
        UID: toUpperHex(opts.uid),
        ATQA: toUpperHex(opts.atqa),
        SAK: toUpperHex(opts.sak),
        ATS: toUpperHex(opts.ats ?? new Buffer()),
        SIGNATURE: toUpperHex(opts.sig ?? new Buffer()),
      },
    }
  }

  /**
   * Convert [Proxmark3](https://github.com/RfidResearchGroup/proxmark3) compatible JSON Object to dump for importing Mifare Classic.
   * @param pm3Json - [Proxmark3](https://github.com/RfidResearchGroup/proxmark3) compatible JSON Object. If a string, `Uint8Array`, `Buffer` is provided, it will be parsed using `JSON.parse`.
   * @returns The tag data imported from Proxmark3 JSON Object.
   * @group Mifare Classic
   * @see [loadFileJSONex | RfidResearchGroup/proxmark3](https://github.com/RfidResearchGroup/proxmark3/blob/c3a7a11ae78558f1cc187570f40e023dd24f8fb6/client/src/fileutils.c#L1444)
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { Buffer, ChameleonUltra, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const dump = ChameleonUltra.mf1GenEmptyDump({ tagType: TagType.MIFARE_1024 })
   *   const json = ChameleonUltra.mf1DumpToPm3Json({
   *     atqa: Buffer.from('0004', 'hex').reverse(),
   *     body: dump,
   *     sak: Buffer.of(0x08),
   *     uid: Buffer.from('deadbeef', 'hex'),
   *   })
   *   const resp = ChameleonUltra.mf1DumpFromPm3Json(json)
   *   console.log(resp)
   * })()
   * ```
   */
  static mf1DumpFromPm3Json (pm3Json: Buffer | Uint8Array | string | Mf1DumpToPm3JsonResp): Mf1DumpFromPm3JsonResp {
    if (ArrayBuffer.isView(pm3Json)) pm3Json = Buffer.fromView(pm3Json)
    if (Buffer.isBuffer(pm3Json)) pm3Json = pm3Json.toString('utf8')
    if (_.isString(pm3Json)) pm3Json = JSON.parse(pm3Json)
    if (!_.isObject(pm3Json)) throw new TypeError('invalid type of pm3Json')
    const json: Record<'FileType' | 'blocks' | 'Card', any> = pm3Json as any
    if (!_.includes(['mfcard', 'mfc v2', 'mfc v3'], json.FileType)) throw new Error(`Unsupported FileType: ${json.FileType}`)

    json.blocks ??= {}
    const maxBlkNo = _.max(_.map(json.blocks, (v, k) => _.toInteger(k))) ?? 0
    const tagType = maxBlkNo < 64 ? TagType.MIFARE_1024 : (maxBlkNo < 128 ? TagType.MIFARE_2048 : TagType.MIFARE_4096)
    const body = new Buffer(tagType === TagType.MIFARE_1024 ? 1024 : (tagType === TagType.MIFARE_2048 ? 2048 : 4096))
    for (const [blkNo, blkHex] of _.entries<string>(json.blocks)) {
      const blk = Buffer.from(blkHex.replaceAll('-', '0'), 'hex')
      if (blk.length !== 16) continue
      body.set(blk, _.toInteger(blkNo) * 16)
    }
    return {
      atqa: Buffer.from(json.Card?.ATQA ?? '', 'hex'),
      uid: Buffer.from(json.Card?.UID ?? '', 'hex'),
      sak: Buffer.from(json.Card?.SAK ?? '', 'hex'),
      ats: Buffer.from(json.Card?.ATS ?? '', 'hex'),
      sig: Buffer.from(json.Card?.SIGNATURE ?? '', 'hex'),
      tagType,
      body,
    }
  }

  /**
   * Convert dump to [Proxmark3](https://github.com/RfidResearchGroup/proxmark3) compatible EML string for exporting Mifare Classic.
   * @param opts.body - The body of the tag.
   * @returns The EML string for exporting Mifare Classic.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { Buffer, ChameleonUltra, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const dump = ChameleonUltra.mf1GenEmptyDump({ tagType: TagType.MIFARE_1024 })
   *   const eml = ChameleonUltra.mf1DumpToEml({ body: dump })
   *   console.log(eml)
   * })()
   * ```
   */
  static mf1DumpToEml (opts: { body: Buffer }): string {
    const { body } = opts
    if (!Buffer.isBuffer(body)) throw new TypeError('body must be a Buffer')
    if (body.length % 16 !== 0) throw new Error('Invalid body length')
    return body.chunk(16).map(toUpperHex).join('\n')
  }

  /**
   * Convert [Proxmark3](https://github.com/RfidResearchGroup/proxmark3) compatible EML string to dump for importing Mifare Classic.
   * @param eml - The EML string of the Mifare Classic.
   * @returns The dump data imported from EML.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { Buffer, ChameleonUltra, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const dump = ChameleonUltra.mf1GenEmptyDump({ tagType: TagType.MIFARE_1024 })
   *   const eml = ChameleonUltra.mf1DumpToEml({ body: dump })
   *   const buf = ChameleonUltra.mf1DumpFromEml(eml)
   *   console.log(buf)
   * })()
   * ```
   */
  static mf1DumpFromEml (eml: Buffer | Uint8Array | string): Buffer {
    if (ArrayBuffer.isView(eml)) eml = Buffer.fromView(eml)
    if (Buffer.isBuffer(eml)) eml = eml.toString('utf8')
    if (!_.isString(eml)) throw new TypeError('invalid type of eml')

    const buf1 = Buffer.from(eml.replaceAll('-', '0'), 'hex').subarray(0, 4096)
    const buf2 = new Buffer(buf1.length <= 1024 ? 1024 : (buf1.length <= 2048 ? 2048 : 4096))
    buf2.set(buf1)
    return buf1
  }

  /**
   * Convert dump to [MifareClassicTool](https://play.google.com/store/apps/details?id=de.syss.MifareClassicTool) compatible MCT string for exporting Mifare Classic.
   * @param opts.body - The body of the tag.
   * @returns The MCT string for exporting Mifare Classic.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { Buffer, ChameleonUltra, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const dump = ChameleonUltra.mf1GenEmptyDump({ tagType: TagType.MIFARE_1024 })
   *   const mct = ChameleonUltra.mf1DumpToMct({ body: dump })
   *   console.log(mct)
   * })()
   * ```
   */
  static mf1DumpToMct (opts: { body: Buffer }): string {
    const { body } = opts
    if (!Buffer.isBuffer(body)) throw new TypeError('body must be a Buffer')
    if (body.length % 16 !== 0) throw new Error('Invalid body length')
    const blks = body.chunk(16)
    const rows: string[] = []
    for (let i = 0; i < blks.length; i++) {
      // sector no
      if ((i < 128 ? i % 4 : i % 16) === 0) rows.push(`+Sector: ${i < 128 ? (i / 4) : (i / 16 + 24)}`)
      rows.push(toUpperHex(blks[i]))
    }
    return rows.join('\n')
  }

  /**
   * Convert [MifareClassicTool](https://play.google.com/store/apps/details?id=de.syss.MifareClassicTool) compatible MCT string to dump for importing Mifare Classic.
   * @param mct - The MCT string of the Mifare Classic.
   * @returns The dump data imported from MCT.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { Buffer, ChameleonUltra, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const dump = ChameleonUltra.mf1GenEmptyDump({ tagType: TagType.MIFARE_1024 })
   *   const mct = ChameleonUltra.mf1DumpToMct({ body: dump })
   *   const buf = ChameleonUltra.mf1DumpFromMct(mct)
   *   console.log(buf)
   * })()
   * ```
   */
  static mf1DumpFromMct (mct: Buffer | Uint8Array | string): Buffer {
    if (ArrayBuffer.isView(mct)) mct = Buffer.fromView(mct)
    if (Buffer.isBuffer(mct)) mct = mct.toString('utf8')
    if (!_.isString(mct)) throw new TypeError('invalid type of mct')
    const buf = new Buffer(4096)
    let [maxBlkNo, blkNo] = [0, 0]
    for (const row of mct.split(/(\r?\n)+/)) {
      if (/^[+]Sector: \d+$/.test(row)) {
        const secNo = _.parseInt(row.slice(9))
        blkNo = secNo < 32 ? secNo * 4 : (secNo - 24) * 16
      } else if (/^[0-9a-fA-F-]{32}$/.test(row)) { // hex
        if (blkNo >= 256) throw new Error(`Invalid block number: ${blkNo}`)
        const blockbuf = Buffer.from(row.replaceAll('-', '0'), 'hex')
        if (blockbuf.length !== 16) throw new Error(`Invalid block size: ${blockbuf.length} bytes`)
        buf.set(blockbuf, blkNo * 16)
        if (blkNo > maxBlkNo) maxBlkNo = blkNo
        blkNo++
      }
    }
    return buf.subarray(0, maxBlkNo < 64 ? 1024 : (maxBlkNo < 128 ? 2048 : 4096))
  }

  /**
   * Convert Mifare Keys `.dic` string to keys.
   * @param dict - Mifare Keys `.dic` string
   * @returns The keys imported from Mifare Keys `.dic` string.
   * @group Mifare Classic
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { ChameleonUltra } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const dict = '#test\r\nFFFFFFFFFFFF\r\n\r\n'
   *   const keys = ChameleonUltra.mf1KeysFromDict(dict)
   *   console.log(keys.map(key => key.toString('hex').toUpperCase()))
   *   // ['FFFFFFFFFFFF']
   * })()
   * ```
   */
  static mf1KeysFromDict (dict: string): Buffer[] {
    if (!_.isString(dict)) throw new TypeError('dict must be a string')
    dict = dict.replaceAll(/(\r?\n)+/g, '\n').replaceAll(/#[^\n]*\n?/msg, '')
    return Mf1Mixin.mf1UniqueKeys(Buffer.from(dict, 'hex').chunk(BYTES_PER_MF1_KEY))
  }
}
