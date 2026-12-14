import { Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import { beforeEach, describe, expect, test } from 'vitest'
import { ChameleonUltra } from '../ChameleonUltra'
import { type MfuCfg, type MfuDumpFinding, type MfuTagTypeWithCfgPages, type MfuTdesCfg, type MfuWritePlan } from '../types'
import {
  MfuCcByTagType,
  MfuDefaultUid,
  MfuDeliveryPagesByTagType,
  MfuDumpFindingCode,
  MfuDumpFormat,
  MfuDumpFormatsByFileExt,
  MfuDynLockPagesPerBitByTagType,
  MfuEmuWriteMode,
  MfuFirstCfgPageByTagType,
  MfuFlipperNameByTagType,
  MfuMaxPage,
  MfuMirrorMode,
  MfuTagFeatureByTagType,
  MfuTagTypeByFlipperName,
  MfuVerByTagType,
  MfuVerToNxpMfuType,
  NxpMfuType,
  TagType,
  isMfuEmuTagType,
} from '../enums'
import BufferMockAdapter from '../plugin/BufferMockAdapter'

describe('ChameleonUltra with BufferMockAdapter', () => {
  let ultra: ChameleonUltra
  let adapter: BufferMockAdapter

  beforeEach(async () => {
    ultra = new ChameleonUltra()
    adapter = new BufferMockAdapter()
    ultra.readDefaultTimeout = 100 // 100ms
    await ultra.use(adapter)
  })

  test('#mfuReadPages()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07da 0000 0010 0f 040dc445420d2981e7480000e1100600 c7', 'hex'))

    // act
    const actual = await ultra.mfuReadPages({ start: 0 })

    // assert
    expect(actual).toEqual(Buffer.from('040dc445420d2981e7480000e1100600', 'hex'))
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07da 0000 0007 18 7403e800103000 61', 'hex'),
    ])
  })

  test('#mfuWritePage()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07da 0000 0001 1e 0a f6', 'hex'))

    // act
    await ultra.mfuWritePage({ start: 9, data: Buffer.from('00000000', 'hex') })

    // assert
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07da 0000 000b 14 7003e80030a20900000000 ca', 'hex'),
    ])
  })

  test.each([
    { name: 'NAK', frame: '11ef 07da 0000 0001 1e 00 00', msg: 'received NAK 0x00' },
    { name: 'an empty resp', frame: '11ef 07da 0000 0000 1f 00', msg: 'unexpected resp' },
  ])('#mfuWritePage() should throw on $name', async ({ frame, msg }) => {
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from(frame, 'hex'))

    await expect(ultra.mfuWritePage({ start: 9, data: Buffer.from('00000000', 'hex') })).rejects.toThrow(msg)
  })

  describe('#mfuReadDump()', () => {
    const resp = (status: number, data = ''): Buffer => {
      const body = Buffer.from(data, 'hex')
      const head = Buffer.pack('!HHH', 2010, status, body.length)
      const lrc = (buf: Buffer): number => -_.sum([...buf]) & 0xFF
      return Buffer.concat([Buffer.from('11ef', 'hex'), head, Buffer.of(lrc(head)), body, Buffer.of(lrc(body))])
    }
    const pages = '00112233445566778899aabbccddeeff'
    const okPages = (n: number, len: number): boolean[] => _.times(len, i => i < n)
    const sentPages = (): number[] => adapter.recv.slice(1).map((buf: Buffer) => buf[15])

    beforeEach(() => {
      adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    })

    test('should retry RF errors and count them per read', async () => {
      adapter.send.push(resp(1), resp(0, pages), resp(5), resp(0, pages))
      const { data, success } = await ultra.mfuReadDump({ end: 8, maxRetry: 1 })
      expect(data.toString('hex')).toEqual(pages + pages)
      expect(success).toEqual(okPages(8, 8))
      expect(sentPages()).toEqual([0, 0, 4, 4])
    })

    test.each([
      { maxRetry: undefined, attempts: 4 },
      { maxRetry: 1, attempts: 2 },
      { maxRetry: 0, attempts: 1 },
    ])('should skip a page after maxRetry = $maxRetry', async ({ maxRetry, attempts }) => {
      adapter.send.push(resp(0, pages), ..._.times(attempts, () => resp(2)), resp(0, pages))
      const { data, success } = await ultra.mfuReadDump({ end: 8, maxRetry })
      expect(data.toString('hex')).toEqual(pages + '00000000' + pages.slice(0, 24))
      expect(success).toEqual([true, true, true, true, false, true, true, true])
      expect(sentPages()).toEqual([0, ..._.times(attempts, () => 4), 5])
    })

    test('should stop at the end page when READ answers past it', async () => {
      adapter.send.push(resp(0, pages))
      const { data, success } = await ultra.mfuReadDump({ start: 2, end: 4 })
      expect(data.toString('hex')).toEqual(pages.slice(0, 16))
      expect(success).toEqual([true, true])
    })

    test('should count maxRetry per page', async () => {
      adapter.send.push(resp(2), resp(0, pages), resp(2), resp(0, pages))
      const { data, success } = await ultra.mfuReadDump({ end: 8, maxRetry: 1 })
      expect(data.toString('hex')).toEqual(pages + pages)
      expect(success).toEqual(okPages(8, 8))
      expect(sentPages()).toEqual([0, 0, 4, 4])
    })

    test('should stop after the device is lost', async () => {
      adapter.send.push(resp(0, pages), resp(2))
      ultra.emitter.on('error', () => { adapter.port!.isOpen = () => false })
      const { data, success } = await ultra.mfuReadDump({ end: 12 })
      expect(data.subarray(0, 16).toString('hex')).toEqual(pages)
      expect(success).toEqual(okPages(4, 12))
      expect(sentPages()).toEqual([0, 4])
    })

    test('should skip a page the tag refuses without retrying it', async () => {
      adapter.send.push(resp(0, pages), resp(0), resp(0), resp(0, pages))
      const { data, success } = await ultra.mfuReadDump({ end: 10 })
      expect(data.toString('hex')).toEqual(pages + '0'.repeat(16) + pages)
      expect(success).toEqual([true, true, true, true, false, false, true, true, true, true])
      expect(sentPages()).toEqual([0, 4, 5, 6])
    })

    test.each(['04', '00'])('should stop at a key refused with NAK %s', async nak => {
      adapter.send.push(resp(0, nak))
      const { data, success } = await ultra.mfuReadDump({ end: 8, key: Buffer.from('11223344', 'hex') })
      expect(data.length).toEqual(32)
      expect(success).toEqual(okPages(0, 8))
      expect(adapter.recv.length).toEqual(2)
    })

    test.each([
      { opts: { start: -1 }, msg: 'Invalid start' },
      { opts: { start: 0x100 }, msg: 'Invalid start' },
      { opts: { start: 1.5 }, msg: 'Invalid start' },
      { opts: { start: 8, end: 4 }, msg: 'Invalid end' },
      { opts: { end: 0x101 }, msg: 'Invalid end' },
      { opts: { end: NaN }, msg: 'Invalid end' },
    ])('should throw on $opts', async ({ opts, msg }) => {
      await expect(ultra.mfuReadDump(opts)).rejects.toThrow(msg)
    })

    test('should read nothing when start equals end', async () => {
      expect(await ultra.mfuReadDump({ start: 4, end: 4 })).toEqual({ data: new Buffer(0), success: [] })
    })

    test.each([-1, 1.5, NaN])('should throw on maxRetry = %s', async maxRetry => {
      await expect(ultra.mfuReadDump({ maxRetry })).rejects.toThrow('Invalid maxRetry')
    })
  })

  test('#cmdMfuSetEmuCounter() should default to the first counter', async () => {
    adapter.send.push(Buffer.from('11ef 0fbc 0068 0000 cd 00', 'hex'))

    await ultra.cmdMfuSetEmuCounter({ counter: 1 })

    expect(adapter.recv).toEqual([Buffer.from('11ef 0fbc 0000 0004 31 00000001 ff', 'hex')])
  })

  test('#cmdMfuGetEmuDetectionCount()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fc2 0068 0004 c3 00000002 fe', 'hex'))

    // act
    const actual = await ultra.cmdMfuGetEmuDetectionCount()

    // assert
    expect(actual).toEqual(2)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fc2 0000 0000 2f 00', 'hex')])
  })

  test('#cmdMfuGetEmuDetectionEnable()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fc4 0068 0001 c4 01 ff', 'hex'))

    // act
    const actual = await ultra.cmdMfuGetEmuDetectionEnable()

    // assert
    expect(actual).toEqual(true)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fc4 0000 0000 2d 00', 'hex')])
  })

  test('#cmdMfuGetEmuDetectionLogs()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fc3 0068 0008 be aa55aa5512345678 ee', 'hex'))

    // act
    const actual = await ultra.cmdMfuGetEmuDetectionLogs(0)

    // assert
    expect(actual).toEqual([Buffer.from('aa55aa55', 'hex'), Buffer.from('12345678', 'hex')])
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fc3 0000 0004 2a 00000000 00', 'hex')])
  })

  test('#cmdMfuGetEmuMagicMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fb3 0068 0001 d5 01 ff', 'hex'))

    // act
    const actual = await ultra.cmdMfuGetEmuMagicMode()

    // assert
    expect(actual).toEqual(true)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fb3 0000 0000 3e 00', 'hex')])
  })

  test('#cmdMfuGetEmuPageSize() emits a debug message when the device reports 36 pages', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fbe 0068 0001 ca 24 dc', 'hex'))
    const debugs: string[] = []
    ultra.emitter.on('debug', (namespace: string, formatter: string) => { debugs.push(`${namespace}: ${formatter}`) })

    // act
    const actual = await ultra.cmdMfuGetEmuPageSize()

    // assert
    expect(actual).toEqual(36)
    const mfuDebugs = debugs.filter(msg => msg.startsWith('mfu:'))
    expect(mfuDebugs).toHaveLength(1)
    expect(mfuDebugs[0]).toMatch(/36 pages/) // names the count that is the known issue
    expect(mfuDebugs[0]).toMatch(/issues\/252/) // points at the issue rather than describing it
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fbe 0000 0000 33 00', 'hex')])
  })

  test('#cmdMfuGetEmuPageSize() emits no debug message for any other page count', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fbe 0068 0001 ca 30 d0', 'hex'))
    const debugs: string[] = []
    ultra.emitter.on('debug', (namespace: string, formatter: string) => { debugs.push(`${namespace}: ${formatter}`) })

    // act
    const actual = await ultra.cmdMfuGetEmuPageSize()

    // assert
    expect(actual).toEqual(48)
    expect(debugs.filter(msg => msg.startsWith('mfu:'))).toHaveLength(0)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fbe 0000 0000 33 00', 'hex')])
  })

  test('#cmdMfuGetEmuWriteMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fbf 0068 0001 c9 00 00', 'hex'))

    // act
    const actual = await ultra.cmdMfuGetEmuWriteMode()

    // assert
    expect(actual).toEqual(MfuEmuWriteMode.NORMAL)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fbf 0000 0000 32 00', 'hex')])
  })

  test('#cmdMfuSetEmuDetectionEnable()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fc1 0068 0000 c8 00', 'hex'))

    // act
    await ultra.cmdMfuSetEmuDetectionEnable(true)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fc1 0000 0001 2f 01 ff', 'hex')])
  })

  test('#cmdMfuSetEmuMagicMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fb4 0068 0000 d5 00', 'hex'))

    // act
    await ultra.cmdMfuSetEmuMagicMode(false)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fb4 0000 0001 3c 00 00', 'hex')])
  })

  test('#cmdMfuSetEmuWriteMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fc0 0068 0000 c9 00', 'hex'))

    // act
    await ultra.cmdMfuSetEmuWriteMode(MfuEmuWriteMode.NORMAL)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fc0 0000 0001 30 00 00', 'hex')])
  })

  test('#mfuReadTearing() returns the valid flag as the tag answered it', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07da 0000 0003 1c bd903f 74', 'hex')) // 0xBD, and the crc16a of it

    // act
    const actual = await ultra.mfuReadTearing({ addr: 2 })

    // assert: the byte itself, not a decoded boolean — 0xBD is the counter saying it saw no tearing event
    expect(actual).toEqual(0xBD)
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07da 0000 0007 18 7003e800103e02 55', 'hex'),
    ])
  })

  test('#mfuReadEmuDump() zero-pads up to the physical page count', async () => {
    // arrange: an Ultralight-C slot on firmware whose emulator holds only 36 of its 48 pages
    const pages36 = _.range(36).map(i => _.padStart(i.toString(16), 2, '0').repeat(4)).join('')
    adapter.send.push(Buffer.from('11ef 03fa 0068 0001 9a 00 00', 'hex')) // active slot = SLOT_1
    adapter.send.push(Buffer.from('11ef 03fb 0068 0020 7a 0450000000000000000000000000000000000000000000000000000000000000 ac', 'hex')) // slot 1 hf = MF0_ICU2
    adapter.send.push(Buffer.from('11ef 0fbe 0068 0001 ca 24 dc', 'hex')) // emulator page count = 36
    adapter.send.push(Buffer.from(`11ef 0fb5 0068 0090 44 ${pages36} 28`, 'hex'))

    // act
    const actual = await ultra.mfuReadEmuDump()

    // assert
    expect(actual.length).toEqual(192) // 48 physical pages, not the 36 the emulator holds
    expect(actual.subarray(0, 144)).toEqual(Buffer.from(pages36, 'hex'))
    expect(actual.subarray(144)).toEqual(new Buffer(48)) // the shortfall, zero-padded
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03fa 0000 0000 03 00', 'hex'),
      Buffer.from('11ef 03fb 0000 0000 02 00', 'hex'),
      Buffer.from('11ef 0fbe 0000 0000 33 00', 'hex'),
      Buffer.from('11ef 0fb5 0000 0002 3a 0024 dc', 'hex'), // read 36 pages from page 0
    ])
  })

  test('#mfuReadEmuDump() pads nothing once the device reports the full page count', async () => {
    // arrange: the same slot on firmware whose emulator holds all 48 pages
    const pages48 = _.range(48).map(i => _.padStart(i.toString(16), 2, '0').repeat(4)).join('')
    adapter.send.push(Buffer.from('11ef 03fa 0068 0001 9a 00 00', 'hex')) // active slot = SLOT_1
    adapter.send.push(Buffer.from('11ef 03fb 0068 0020 7a 0450000000000000000000000000000000000000000000000000000000000000 ac', 'hex')) // slot 1 hf = MF0_ICU2
    adapter.send.push(Buffer.from('11ef 0fbe 0068 0001 ca 30 d0', 'hex')) // emulator page count = 48
    adapter.send.push(Buffer.from(`11ef 0fb5 0068 00c0 14 ${pages48} 60`, 'hex'))

    // act
    const actual = await ultra.mfuReadEmuDump()

    // assert
    expect(actual).toEqual(Buffer.from(pages48, 'hex'))
    expect(adapter.recv[3]).toEqual(Buffer.from('11ef 0fb5 0000 0002 3a 0030 d0', 'hex')) // read 48 pages from page 0
  })

  test('#mfuWriteEmuDump() truncates a product-sized dump to what the emulator holds', async () => {
    // arrange: hand a full 48-page Ultralight-C dump to an emulator that holds only 36 of them
    const pages48 = _.range(48).map(i => _.padStart(i.toString(16), 2, '0').repeat(4)).join('')
    adapter.send.push(Buffer.from('11ef 0fbe 0068 0001 ca 24 dc', 'hex')) // emulator page count = 36
    adapter.send.push(Buffer.from('11ef 0fb6 0068 0000 d3 00', 'hex'))

    // act
    await ultra.mfuWriteEmuDump(Buffer.from(pages48, 'hex'))

    // assert: the 12 pages the emulator cannot hold, including the 3DES key, are dropped
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 0fbe 0000 0000 33 00', 'hex'),
      Buffer.from(`11ef 0fb6 0000 0092 a9 0024${pages48.slice(0, 36 * 8)} 04`, 'hex'),
    ])
  })
})

test.each([
  { uid: '046895FA5C6480', expected: '04689571fa5c648042480000' }, // the device's own factory reset UID
  { uid: '04010203040506', expected: '0401028f0304050604480000' },
  { uid: '00000000000000', expected: '000000880000000000480000' },
  { uid: 'FFFFFFFFFFFFFF', expected: 'ffffff77ffffffff00480000' },
])('.mfuGenUidPages({ uid: $uid })', ({ uid, expected }) => {
  const actual = ChameleonUltra.mfuGenUidPages({ uid: Buffer.from(uid, 'hex') })
  expect(actual.toString('hex')).toEqual(expected)
})

test('.mfuGenUidPages() recomputes both check bytes instead of trusting the buffer', () => {
  // arrange: a buffer already holding stale check bytes, as an imported dump would
  const body = new Buffer(12).fill(0xAA)

  // act
  ChameleonUltra.mfuGenUidPages({ body, uid: Buffer.from('046895FA5C6480', 'hex') })

  // assert: only the bytes the UID derives are written, so the rest of page 2 is the caller's —
  // the internal byte belongs to the tag, and a lock bit cannot be cleared on a real tag
  expect(body.toString('hex')).toEqual('04689571fa5c648042aaaaaa')
})

test('.mfuGenUidPages() writes the factory internal byte only when it allocates the buffer itself', () => {
  const uid = Buffer.from('046895FA5C6480', 'hex')

  // with no body to keep, the pages come out as a tag leaves the factory
  expect(ChameleonUltra.mfuGenUidPages({ uid })[9]).toEqual(0x48)

  // a body is the caller's, so a zeroed internal byte stays zeroed rather than being filled in
  const body = new Buffer(12)
  ChameleonUltra.mfuGenUidPages({ body, uid })
  expect(body.toString('hex')).toEqual('04689571fa5c648042000000')
})

const MFU_BLANK_DUMPS = [
  { name: 'MF0_ICU1', tagType: TagType.MF0_ICU1, length: 64, head: '04689571fa5c648042480000000000000000000000000000', cfg: '', zeroedEndPage: 0x10 },
  { name: 'MF0_ICU2', tagType: TagType.MF0_ICU2, length: 192, head: '04689571fa5c648042480000000000000000000000000000', cfg: '', zeroedEndPage: 0x2A },
  { name: 'MF0_UL11', tagType: TagType.MF0_UL11, length: 80, head: '04689571fa5c648042480000000000000000000000000000', cfg: '000000ff00050000ffffffff00000000', zeroedEndPage: 0x10 },
  { name: 'MF0_UL21', tagType: TagType.MF0_UL21, length: 164, head: '04689571fa5c648042480000000000000000000000000000', cfg: '000000ff00050000ffffffff00000000', zeroedEndPage: 0x25 },
  { name: 'NTAG_210', tagType: TagType.NTAG_210, length: 80, head: '04689571fa5c648042480000e11006000300fe0000000000', cfg: '000000ff00000000ffffffff00000000', zeroedEndPage: 0x10 },
  { name: 'NTAG_212', tagType: TagType.NTAG_212, length: 164, head: '04689571fa5c648042480000e11010000103900a340300fe', cfg: '000000ff00000000ffffffff00000000', zeroedEndPage: 0x25 },
  { name: 'NTAG_213', tagType: TagType.NTAG_213, length: 180, head: '04689571fa5c648042480000e11012000103a00c340300fe', cfg: '040000ff00000000ffffffff00000000', zeroedEndPage: 0x29 },
  { name: 'NTAG_215', tagType: TagType.NTAG_215, length: 540, head: '04689571fa5c648042480000e1103e000300fe0000000000', cfg: '040000ff00000000ffffffff00000000', zeroedEndPage: 0x83 },
  { name: 'NTAG_216', tagType: TagType.NTAG_216, length: 924, head: '04689571fa5c648042480000e1106d000300fe0000000000', cfg: '040000ff00000000ffffffff00000000', zeroedEndPage: 0xE3 },
]

test.each(MFU_BLANK_DUMPS)('.mfuGenBlankDump({ tagType: TagType.$name })', ({ tagType, length, head, cfg, zeroedEndPage }) => {
  // act
  const actual = ChameleonUltra.mfuGenBlankDump({ tagType })

  // assert
  expect(actual.length).toEqual(length) // physical page count × 4
  expect(actual.length).toEqual((MfuMaxPage.get(tagType) ?? 0) * 4)
  expect(actual.subarray(0, 24).toString('hex')).toEqual(head) // UID pages, then pages 3 to 5 at delivery
  const cfgOffset = (MfuFirstCfgPageByTagType.get(tagType) ?? 0) * 4
  expect(actual.subarray(cfgOffset, cfgOffset + cfg.length / 2).toString('hex')).toEqual(cfg)
  // everything between the delivery pages and the first page this type puts something in is empty
  expect(actual.subarray(24, zeroedEndPage * 4).toString('hex')).toEqual('00'.repeat(zeroedEndPage * 4 - 24))
})

test.each([
  // the worked example of the MF0ICU2 datasheet §7.5.7
  { key: '000102030405060708090a0b0c0d0e0f', expected: '07060504030201000f0e0d0c0b0a0908' },
  // the factory key, whose stored order reads "BREAKMEIFYOUCAN!"
  { key: '425245414b4d454946594f5543414e21', expected: '49454d4b41455242214e4143554f5946' },
])('.mfuTdesKeySwapEndianness($key)', ({ key, expected }) => {
  const bufKey = Buffer.from(key, 'hex')
  const actual1 = ChameleonUltra.mfuTdesKeySwapEndianness(bufKey)
  const actual2 = ChameleonUltra.mfuTdesKeySwapEndianness(actual1)

  expect(actual1.toString('hex')).toEqual(expected)
  expect(actual2.toString('hex')).toEqual(key)
})

test('.mfuTdesKeySwapEndianness() rejects a key that is not 16 bytes', () => {
  expect(() => ChameleonUltra.mfuTdesKeySwapEndianness(Buffer.from('FFFFFFFF', 'hex'))).toThrow('key must be a Buffer with length of 16.')
})

test('.mfuGenBlankDump({ tagType: TagType.MF0_ICU2 }) matches the delivery state of MF0ICU2 §7.5.10 byte for byte', () => {
  // act
  const actual = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_ICU2 })

  // assert: Table 13, page by page. Pages 0x04 to 0x27 are "not defined" at delivery, so blank
  expect(actual.chunk(4).map(page => page.toString('hex'))).toEqual([
    '04689571', 'fa5c6480', '42480000', '00000000', // SN, check bytes, internal, lock bytes, OTP
    ..._.times(0x24, () => '00000000'), // 0x04 to 0x27, the user memory
    '00000000', '00000000', // 0x28 additional lock bytes, 0x29 counter
    '30000000', '00000000', // 0x2A AUTH0, 0x2B AUTH1
    '42524541', '4b4d4549', '46594f55', '43414e21', // 0x2C to 0x2F, the 3DES key, "BREAKMEIFYOUCAN!"
  ])
})

test.each([
  { name: 'MF0_ICU1', tagType: TagType.MF0_ICU1, cc: 'e1100600' },
  { name: 'MF0_ICU2', tagType: TagType.MF0_ICU2, cc: 'e1101200' },
  { name: 'MF0_UL11', tagType: TagType.MF0_UL11, cc: 'e1100600' },
  { name: 'MF0_UL21', tagType: TagType.MF0_UL21, cc: 'e1101000' },
])('.mfuGenBlankDump() leaves page 3 blank for TagType.$name unless a cc is passed', ({ tagType, cc }) => {
  // the MIFARE Ultralight family ships page 3 as a blank OTP area, so that is the default
  expect(ChameleonUltra.mfuGenBlankDump({ tagType }).subarray(12, 16).toString('hex')).toEqual('00000000')

  // and NDEF-formatting one is opting in to the container the table publishes
  const actual = ChameleonUltra.mfuGenBlankDump({ cc: MfuCcByTagType.get(tagType), tagType })
  expect(actual.subarray(12, 16).toString('hex')).toEqual(cc)
})

test('.mfuGenBlankDump() accepts a cc overriding the delivery state of an NTAG', () => {
  const actual = ChameleonUltra.mfuGenBlankDump({ cc: Buffer.from('E1103E00', 'hex'), tagType: TagType.NTAG_213 })
  expect(actual.subarray(12, 16).toString('hex')).toEqual('e1103e00')
})

test('.mfuGenBlankDump() rejects a cc that is not 4 bytes', () => {
  expect(() => ChameleonUltra.mfuGenBlankDump({ cc: Buffer.from('E11012', 'hex') })).toThrow('cc must be a Buffer with length of 4.')
})

test('.mfuGenBlankDump() writes the factory 3DES key into the Ultralight C key pages', () => {
  // act
  const actual = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_ICU2 })

  // assert: pages 0x28 to 0x2B are the additional lock bytes, the counter, AUTH0 and AUTH1
  expect(actual.subarray(0x28 * 4, 0x2C * 4).toString('hex')).toEqual('00000000000000003000000000000000')
  // the literal delivery state of MF0ICU2 Table 13, which reads "BREAKMEIFYOUCAN!" in ASCII
  expect(actual.subarray(0x2C * 4).toString('hex')).toEqual('425245414b4d454946594f5543414e21')
})

test('.mfuGenBlankDump() accepts an overriding 3DES key', () => {
  // act: the memory content of the MF0ICU2 datasheet's own key programming example
  const actual = ChameleonUltra.mfuGenBlankDump({
    key: Buffer.from('07060504030201000f0e0d0c0b0a0908', 'hex'),
    tagType: TagType.MF0_ICU2,
  })

  // assert: it is laid into the key pages as given, without any reordering
  expect(actual.subarray(0x2C * 4).toString('hex')).toEqual('07060504030201000f0e0d0c0b0a0908')
})

test.each<{ name: string, tagType: MfuTagTypeWithCfgPages, cfgPage: number }>([
  { name: 'MF0_UL11', tagType: TagType.MF0_UL11, cfgPage: 0x10 },
  { name: 'NTAG_213', tagType: TagType.NTAG_213, cfgPage: 0x29 },
])('.mfuGenBlankDump() accepts an overriding key and pack for TagType.$name', ({ tagType, cfgPage }) => {
  // act
  const actual = ChameleonUltra.mfuGenBlankDump({
    key: Buffer.from('12345678', 'hex'),
    pack: Buffer.from('ABCD', 'hex'),
    tagType,
  })

  // assert: the PWD page holds the key, the PACK page the acknowledge, its two RFUI bytes still zero
  expect(actual.subarray((cfgPage + 2) * 4, (cfgPage + 4) * 4).toString('hex')).toEqual('12345678abcd0000')
})

test.each([
  { name: 'a 16 bytes key for a tag type whose key page is 4 bytes', opts: { key: Buffer.from('000102030405060708090A0B0C0D0E0F', 'hex'), tagType: TagType.NTAG_213 }, expected: 'key must be a Buffer with length of 4.' },
  { name: 'a 4 bytes key for Ultralight C', opts: { key: Buffer.from('FFFFFFFF', 'hex'), tagType: TagType.MF0_ICU2 }, expected: 'key must be a Buffer with length of 16.' },
  { name: 'a pack for Ultralight C', opts: { pack: Buffer.from('0000', 'hex'), tagType: TagType.MF0_ICU2 }, expected: 'MF0_ICU2 has no PACK page' },
  { name: 'a key for the original Ultralight', opts: { key: Buffer.from('FFFFFFFF', 'hex'), tagType: TagType.MF0_ICU1 }, expected: 'MF0_ICU1 has no key' },
  { name: 'a pack for the original Ultralight', opts: { pack: Buffer.from('0000', 'hex'), tagType: TagType.MF0_ICU1 }, expected: 'MF0_ICU1 has no PACK page' },
  { name: 'a pack that is not 2 bytes', opts: { pack: Buffer.from('000000', 'hex'), tagType: TagType.NTAG_213 }, expected: 'pack must be a Buffer with length of 2.' },
])('.mfuGenBlankDump() rejects $name', ({ opts, expected }) => {
  expect(() => ChameleonUltra.mfuGenBlankDump(opts)).toThrow(expected)
})

test('.mfuGenBlankDump() regenerates the pages it owns and keeps the rest of the buffer', () => {
  // arrange
  const body = new Buffer(180).fill(0xAA)

  // act
  const actual = ChameleonUltra.mfuGenBlankDump({ body, tagType: TagType.NTAG_213 })

  // assert: written in place
  expect(actual).toBe(body)
  // the pages it generates come out exactly as they would in a fresh dump, stale bytes and all
  const fresh = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
  for (const [start, end] of [[0, 0x02 * 4 + 1], [0x03 * 4, 0x06 * 4], [0x29 * 4, 0x2D * 4]]) {
    expect(body.subarray(start, end).toString('hex')).toEqual(fresh.subarray(start, end).toString('hex'))
  }
  // the rest of page 2 is the caller's for the same reason the dynamic lock bytes are: the internal byte
  // belongs to the tag, and a lock bit cannot be cleared on a real tag
  expect(body.subarray(0x02 * 4 + 1, 0x03 * 4).toString('hex')).toEqual('aaaaaa')
  // user memory and the dynamic lock bytes are the caller's, so they survive untouched
  expect(body.subarray(0x06 * 4, 0x29 * 4).toString('hex')).toEqual('aa'.repeat((0x29 - 0x06) * 4))
})

test('.mf1GenEmptyDump() still produces what its replacement does', () => {
  const opts = { tagType: TagType.MIFARE_1024, uid: Buffer.from('deadbeef', 'hex') }
  expect(ChameleonUltra.mf1GenEmptyDump(opts).toString('hex')).toEqual(ChameleonUltra.mf1GenBlankDump(opts).toString('hex'))
})

test('.mfuGenBlankDump() rejects a tag type it cannot emulate', () => {
  expect(() => ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MIFARE_1024 })).toThrow('Invalid tagType')
})

test.each([
  { dict: '#test\r\nFFFFFFFF\r\n\r\n', expected: ['FFFFFFFF'] },
  { dict: '# comment\nFFFFFFFF\nffffffff\n00000000\n', expected: ['FFFFFFFF', '00000000'] }, // duplicates removed
  { dict: '\n\n# only comments\n', expected: [] },
  { dict: 'FFFFFFFF00000000', expected: ['FFFFFFFF', '00000000'] },
])('.mfuKeysFromDict($dict)', ({ dict, expected }) => {
  const actual = ChameleonUltra.mfuKeysFromDict(dict)
  expect(actual.map(key => key.toString('hex').toUpperCase())).toEqual(expected)
})

// derived from the type guard rather than hand-listed, so a tag type added there but not to the tables fails the test below
const MFU_EMU_TAG_TYPES = _.filter(Object.values(TagType), isMfuEmuTagType)

test('MfuDeliveryPagesByTagType covers exactly the NDEF-initialised tag types, and agrees with MfuCcByTagType', () => {
  const expected = [TagType.NTAG_210, TagType.NTAG_212, TagType.NTAG_213, TagType.NTAG_215, TagType.NTAG_216]
  expect(_.sortBy([...MfuDeliveryPagesByTagType.keys()])).toEqual(_.sortBy(expected))

  for (const [tagType, pages] of MfuDeliveryPagesByTagType) {
    expect(pages.length).toEqual(12) // pages 3 to 5
    // its first page IS the capability container, so the two tables must never drift apart
    expect(pages.subarray(0, 4).toString('hex')).toEqual(MfuCcByTagType.get(tagType)?.toString('hex'))
  }
})

test('the mifare ultralight tables cover every emulable tag type', () => {
  expect(MFU_EMU_TAG_TYPES).toHaveLength(9)
  const expected = _.sortBy(MFU_EMU_TAG_TYPES)
  for (const table of [MfuCcByTagType, MfuFirstCfgPageByTagType, MfuTagFeatureByTagType]) {
    expect(_.sortBy([...table.keys()])).toEqual(expected)
  }
  // the two original ultralight types have no GET_VERSION at all, so they are absent by design
  expect(_.sortBy([...MfuVerByTagType.keys()])).toEqual(_.sortBy(_.without(MFU_EMU_TAG_TYPES, TagType.MF0_ICU1, TagType.MF0_ICU2)))
})

test.each([
  { name: 'MF0_UL11', tagType: TagType.MF0_UL11, version: '0004030101000B03', nxp: NxpMfuType.UL_EV1_48, counterAddrs: [0, 1, 2] },
  { name: 'MF0_UL21', tagType: TagType.MF0_UL21, version: '0004030101000E03', nxp: NxpMfuType.UL_EV1_128, counterAddrs: [0, 1, 2] },
  { name: 'NTAG_210', tagType: TagType.NTAG_210, version: '0004040101000B03', nxp: NxpMfuType.NTAG_210, counterAddrs: [] },
  { name: 'NTAG_212', tagType: TagType.NTAG_212, version: '0004040101000E03', nxp: NxpMfuType.NTAG_212, counterAddrs: [] },
  { name: 'NTAG_213', tagType: TagType.NTAG_213, version: '0004040201000F03', nxp: NxpMfuType.NTAG_213, counterAddrs: [2] },
  { name: 'NTAG_215', tagType: TagType.NTAG_215, version: '0004040201001103', nxp: NxpMfuType.NTAG_215, counterAddrs: [2] },
  { name: 'NTAG_216', tagType: TagType.NTAG_216, version: '0004040201001303', nxp: NxpMfuType.NTAG_216, counterAddrs: [2] },
])('MfuVerByTagType and MfuTagFeatureByTagType of TagType.$name', ({ tagType, version, nxp, counterAddrs }) => {
  expect(MfuVerByTagType.get(tagType)?.toString('hex').toUpperCase()).toEqual(version)
  // the same bytes must identify the same product back through the detection table, which keys on the first 7
  expect(MfuVerToNxpMfuType.get(version.slice(0, 14))).toEqual(nxp)
  expect(MfuTagFeatureByTagType.get(tagType)).toEqual({ counterAddrs, hasSignature: true, hasVersion: true })
})

test('MfuDynLockPagesPerBitByTagType covers exactly the tag types whose user memory runs past the static lock bytes', () => {
  // the static lock bytes reach page 0x0F, so a type whose configuration pages start there has nothing left to cover
  const expected = _.filter(MFU_EMU_TAG_TYPES, tagType => (MfuFirstCfgPageByTagType.get(tagType) ?? 0) > 0x10)
  expect(_.sortBy([...MfuDynLockPagesPerBitByTagType.keys()])).toEqual(_.sortBy(expected))
})

test.each([
  { name: 'MF0_ICU1', tagType: TagType.MF0_ICU1 },
  { name: 'MF0_ICU2', tagType: TagType.MF0_ICU2 },
])('TagType.$name has no version, signature, counter or configuration page', ({ tagType }) => {
  expect(MfuTagFeatureByTagType.get(tagType)).toEqual({ counterAddrs: [], hasSignature: false, hasVersion: false })
  expect(MfuFirstCfgPageByTagType.get(tagType)).toEqual(0)
})

const emlOfPages = (pages: number): string => _.times(pages, () => 'AABBCCDD').join('\n')

test('.mfuDumpToEml() writes one page per line', () => {
  const body = Buffer.from('0102030405060708', 'hex')
  expect(ChameleonUltra.mfuDumpToEml({ body })).toEqual('01020304\n05060708')
})

test('.mfuDumpToEml() rejects a body that is not whole pages', () => {
  expect(() => ChameleonUltra.mfuDumpToEml({ body: new Buffer(10) })).toThrow('body')
})

// derived from the type guard rather than hand-listed, so a tag type added there is covered here too
test('.mfuDumpToEml() and .mfuDumpFromEml() round-trip every emulable tag type', () => {
  for (const tagType of MFU_EMU_TAG_TYPES) {
    // arrange
    const body = ChameleonUltra.mfuGenBlankDump({ tagType })

    // act
    const actual = ChameleonUltra.mfuDumpFromEml(ChameleonUltra.mfuDumpToEml({ body }))

    // assert: named so a failure says which tag type broke
    expect({ name: TagType[tagType], hex: actual.body.toString('hex') }).toEqual({ name: TagType[tagType], hex: body.toString('hex') })
    expect(actual.pagesRead).toEqual(body.length / 4)
    expect(actual.possibleTagTypes).toContain(tagType)
  }
})

test.each([
  { pages: 16, expected: [TagType.MF0_ICU1] },
  { pages: 20, expected: [TagType.MF0_UL11, TagType.NTAG_210] },
  { pages: 41, expected: [TagType.MF0_UL21, TagType.NTAG_212] },
  { pages: 45, expected: [TagType.NTAG_213] },
  { pages: 48, expected: [TagType.MF0_ICU2] },
  { pages: 135, expected: [TagType.NTAG_215] },
  { pages: 231, expected: [TagType.NTAG_216] },
])('.mfuDumpFromEml() resolves a $pages page file to $expected.length candidate(s)', ({ pages, expected }) => {
  const actual = ChameleonUltra.mfuDumpFromEml(emlOfPages(pages))
  expect(_.sortBy(actual.possibleTagTypes)).toEqual(_.sortBy(expected))
  // a page count two products share resolves to neither: the file simply does not say which it is
  expect(actual.tagType).toEqual(expected.length === 1 ? expected[0] : undefined)
  expect(actual.pagesRead).toEqual(pages)
})

test('.mfuDumpFromEml() keeps a page count no product has as a partial dump', () => {
  const actual = ChameleonUltra.mfuDumpFromEml(emlOfPages(30))
  expect(actual.possibleTagTypes).toEqual([])
  expect(actual.tagType).toBeUndefined()
  expect(actual.pagesRead).toEqual(30)
  expect(actual.body.length).toEqual(120)
})

test('.mfuDumpFromEml() ignores blank lines', () => {
  const actual = ChameleonUltra.mfuDumpFromEml('AABBCCDD\n\n   \nAABBCCDD\n')
  expect(actual.pagesRead).toEqual(2)
  expect(actual.body.toString('hex')).toEqual('aabbccddaabbccdd')
})

test.each([
  { name: 'a line that is not hex', eml: 'AABBCCDD\nnothex!!\n' },
  { name: 'a line shorter than a page', eml: 'AABBCCDD\nAABBCC\n' },
  { name: 'a line longer than a page', eml: 'AABBCCDD\nAABBCCDDEE\n' },
])('.mfuDumpFromEml() rejects $name, naming the line', ({ eml }) => {
  expect(() => ChameleonUltra.mfuDumpFromEml(eml)).toThrow('line 2')
})

test('.mfuDumpFromEml() accepts the same input types as the other importers', () => {
  const eml = emlOfPages(16)
  const expected = ChameleonUltra.mfuDumpFromEml(eml).body.toString('hex')
  expect(ChameleonUltra.mfuDumpFromEml(Buffer.from(eml, 'utf8')).body.toString('hex')).toEqual(expected)
  expect(ChameleonUltra.mfuDumpFromEml(new TextEncoder().encode(eml)).body.toString('hex')).toEqual(expected)
})

test('.mfuDumpFromEml() strips a comment from the end of a page line', () => {
  const actual = ChameleonUltra.mfuDumpFromEml('AABBCCDD # page 0\nAABBCCDD\n')
  expect(actual.pagesRead).toEqual(2)
})

test('.mfuDumpToEml() writes the version and signature as the comments the CLI writes', () => {
  // arrange
  const body = Buffer.from('0102030405060708', 'hex')
  const version = Buffer.from('0004040201000f03', 'hex')
  const signature = new Buffer(32).fill(0xAB)

  // act
  const actual = ChameleonUltra.mfuDumpToEml({ body, signature, version })

  // assert: `esave` writes the version first, then the signature, then the pages
  expect(actual).toEqual([
    '# Version: 0004040201000F03',
    `# Signature: ${'AB'.repeat(32)}`,
    '01020304',
    '05060708',
  ].join('\n'))
})

test.each([
  { expected: '01020304', name: 'neither', opts: {} },
  { expected: '# Version: 0004040201000F03\n01020304', name: 'the version alone', opts: { version: Buffer.from('0004040201000f03', 'hex') } },
  { expected: `# Signature: ${'00'.repeat(32)}\n01020304`, name: 'a signature of zeros', opts: { signature: new Buffer(32) } },
])('.mfuDumpToEml() writes $name when that is what it was given', ({ expected, opts }) => {
  // a field nobody named is left out entirely, so a reader can tell it apart from one written as zeros
  expect(ChameleonUltra.mfuDumpToEml({ body: Buffer.from('01020304', 'hex'), ...opts })).toEqual(expected)
})

test.each([
  { field: 'signature', opts: { signature: new Buffer(31) } },
  { field: 'version', opts: { version: new Buffer(7) } },
])('.mfuDumpToEml() rejects a $field of the wrong length', ({ field, opts }) => {
  expect(() => ChameleonUltra.mfuDumpToEml({ body: Buffer.from('01020304', 'hex'), ...opts })).toThrow(field)
})

test('.mfuDumpToEml() and .mfuDumpFromEml() round-trip the version and signature', () => {
  // arrange
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
  const version = Buffer.from('0004040201000f03', 'hex')
  const signature = new Buffer(32).fill(0xAB)

  // act
  const actual = ChameleonUltra.mfuDumpFromEml(ChameleonUltra.mfuDumpToEml({ body, signature, version }))

  // assert
  expect(actual.body.toString('hex')).toEqual(body.toString('hex'))
  expect(actual.tagType).toEqual(TagType.NTAG_213)
  expect(actual.version?.toString('hex')).toEqual(version.toString('hex'))
  expect(actual.signature?.toString('hex')).toEqual(signature.toString('hex'))
})

test('.mfuDumpFromEml() reads the version and signature the CLI wrote', () => {
  // arrange: `hf mfu esave` writes both as lowercase hex, above the pages
  const eml = [
    '# Version: 0004040201000f03',
    `# Signature: ${'ab'.repeat(32)}`,
    ...Array(45).fill('AABBCCDD'),
  ].join('\n')

  // act
  const actual = ChameleonUltra.mfuDumpFromEml(eml)

  // assert
  expect(actual.pagesRead).toEqual(45)
  expect(actual.tagType).toEqual(TagType.NTAG_213)
  expect(actual.version?.toString('hex')).toEqual('0004040201000f03')
  expect(actual.signature?.toString('hex')).toEqual('ab'.repeat(32))
})

test('.mfuDumpFromEml() tells a field the file left out from one it wrote as zeros', () => {
  const actual = ChameleonUltra.mfuDumpFromEml(`# Signature: ${'00'.repeat(32)}\nAABBCCDD\n`)
  expect(actual.version).toBeUndefined()
  expect(actual.signature?.toString('hex')).toEqual('00'.repeat(32))
})

test('.mfuDumpFromEml() leaves both undefined for a file with no comments at all', () => {
  const actual = ChameleonUltra.mfuDumpFromEml(emlOfPages(16))
  expect(actual.version).toBeUndefined()
  expect(actual.signature).toBeUndefined()
})

test.each([
  { eml: '# a note nobody has to read\nAABBCCDD\n', name: 'prose' },
  { eml: '# UID: 04C8CB2A5B7E3480\nAABBCCDD\n', name: 'a field this format does not carry' },
])('.mfuDumpFromEml() ignores a comment that is $name', ({ eml }) => {
  const actual = ChameleonUltra.mfuDumpFromEml(eml)
  expect(actual.version).toBeUndefined()
  expect(actual.signature).toBeUndefined()
})

test('.mfuDumpFromEml() reads a field written as spaced hex', () => {
  // only a value that could not be the field at all is refused, as the Flipper Zero codec reads its own spaced hex
  const actual = ChameleonUltra.mfuDumpFromEml('# Version: 00 04 04 02 01 00 0F 03\nAABBCCDD\n')
  expect(actual.version?.toString('hex')).toEqual('0004040201000f03')
})

test.each([
  { eml: 'AABBCCDD\n# Version: 0004040201\n', field: 'version', name: 'a version that is not 8 bytes' },
  { eml: `AABBCCDD\n# Signature: ${'ab'.repeat(31)}\n`, field: 'signature', name: 'a signature that is not 32 bytes' },
  { eml: 'AABBCCDD\n# Version: nothexnothexnot!\n', field: 'version', name: 'a version that is not hex' },
  { eml: 'AABBCCDD\n# Version: 1.0 of some tool\n', field: 'version', name: 'a version that is prose' },
])('.mfuDumpFromEml() rejects $name, naming the line', ({ eml, field }) => {
  expect(() => ChameleonUltra.mfuDumpFromEml(eml)).toThrow('line 2')
  expect(() => ChameleonUltra.mfuDumpFromEml(eml)).toThrow(field)
})

test('.mfuDumpFromFile() still reads a hex text file as hex text when only a field comment is malformed', () => {
  // the format is what the pages say, so a bad comment must reach the caller as its own error rather than
  // demote the file to page data with nothing in front of it — which would shift nothing but lose the reason
  const eml = `# Version: 0004040201\n${_.times(45, () => 'AABBCCDD').join('\n')}`
  expect(() => ChameleonUltra.mfuDumpFromFile(eml)).toThrow('Invalid version at line 1')
})

test('.mfuDumpFromEml() keeps the first of a field the file wrote twice', () => {
  // reading forwards is what a loader walking the file would do, and is how the Flipper Zero reader here resolves it too
  const actual = ChameleonUltra.mfuDumpFromEml('# Version: 0004040201000f03\n# Version: 0004040102000b03\nAABBCCDD\n')
  expect(actual.version?.toString('hex')).toEqual('0004040201000f03')
})

const MFU_PM3_BIN_PREFIX_LEN = 56

/** A proxmark3 binary file of `pages` pages, with the page field written by hand so the codec's own off-by-one cannot hide one in the fixture. */
const pm3BinOfPages = (pages: number, maxPage: number = pages - 1): Buffer => {
  const bin = new Buffer(MFU_PM3_BIN_PREFIX_LEN + pages * 4)
  bin[11] = maxPage
  return bin
}

test('.mfuDumpToPm3Bin() writes the max page index, not the page count', () => {
  const bin = ChameleonUltra.mfuDumpToPm3Bin({ body: ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 }) })
  expect(bin.length).toEqual(MFU_PM3_BIN_PREFIX_LEN + 45 * 4)
  expect(bin[11]).toEqual(44) // 45 pages, so the last page index is 44
})

test('.mfuDumpFromPm3Bin() reads the page field as one more than it stores', () => {
  // arrange: the page field says 44, so 45 pages follow — a count would make this a 44 page file
  const bin = pm3BinOfPages(45)

  // act
  const actual = ChameleonUltra.mfuDumpFromPm3Bin(bin)

  // assert
  expect(actual.pagesRead).toEqual(45)
  expect(actual.body.length).toEqual(180)
  expect(actual.tagType).toEqual(TagType.NTAG_213)
})

test('.mfuDumpFromPm3Bin() rejects a page field holding the page count', () => {
  // a file whose page field is the count rather than the max index is the mistake this format invites
  expect(() => ChameleonUltra.mfuDumpFromPm3Bin(pm3BinOfPages(45, 45))).toThrow('45 pages follow')
})

test('.mfuDumpToPm3Bin() writes the prefix proxmark3 lays out', () => {
  // arrange
  const body = Buffer.from('00112233', 'hex')
  const counters = [
    { counter: 0x030201, tearing: 0xBD },
    { counter: 0, tearing: 0 },
    { counter: 0xFFFFFF, tearing: 0xBD },
  ]

  // act
  const bin = ChameleonUltra.mfuDumpToPm3Bin({
    body,
    counters,
    signature: Buffer.from('ab'.repeat(32), 'hex'),
    version: Buffer.from('0004040201000f03', 'hex'),
  })

  // assert: the counters are 3 bytes little-endian, each followed by its tearing flag
  expect(bin.toString('hex')).toEqual([
    '0004040201000f03', // version
    '000000', // tbo and tbo1, which proxmark3 only ever writes as zero
    '00', // the max page index of a one page dump
    'ab'.repeat(32), // signature
    '010203bd', '00000000', 'ffffffbd', // the three counters and their tearing flags
    '00112233', // the pages
  ].join(''))
})

test('.mfuDumpToPm3Bin() and .mfuDumpFromPm3Bin() round-trip every emulable tag type', () => {
  for (const tagType of MFU_EMU_TAG_TYPES) {
    // arrange
    const body = ChameleonUltra.mfuGenBlankDump({ tagType })

    // act
    const actual = ChameleonUltra.mfuDumpFromPm3Bin(ChameleonUltra.mfuDumpToPm3Bin({ body }))

    // assert: named so a failure says which tag type broke
    expect({ name: TagType[tagType], hex: actual.body.toString('hex') }).toEqual({ name: TagType[tagType], hex: body.toString('hex') })
    expect(actual.pagesRead).toEqual(body.length / 4)
    expect(actual.possibleTagTypes).toContain(tagType)
  }
})

test('.mfuDumpToPm3Bin() and .mfuDumpFromPm3Bin() round-trip the prefix metadata', () => {
  // arrange
  const opts = {
    body: ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 }),
    counters: [
      { counter: 0x000001, tearing: 0xBD },
      { counter: 0x00FF00, tearing: 0x00 },
      { counter: 0xFEDCBA, tearing: 0xBD },
    ],
    signature: Buffer.from('ab'.repeat(32), 'hex'),
    version: MfuVerByTagType.get(TagType.NTAG_213) as Buffer,
  }

  // act
  const actual = ChameleonUltra.mfuDumpFromPm3Bin(ChameleonUltra.mfuDumpToPm3Bin(opts))

  // assert
  expect(actual.counters).toEqual(opts.counters)
  expect(actual.signature.toString('hex')).toEqual(opts.signature.toString('hex'))
  expect(actual.version.toString('hex')).toEqual(opts.version.toString('hex'))
})

test('.mfuDumpToPm3Bin() writes zeros for a tag that answered none of the prefix commands', () => {
  // an original MIFARE Ultralight has no version, no signature and no counter, and its file says so with zeros
  const bin = ChameleonUltra.mfuDumpToPm3Bin({ body: ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_ICU1 }) })
  const actual = ChameleonUltra.mfuDumpFromPm3Bin(bin)
  expect(actual.version.toString('hex')).toEqual('00'.repeat(8))
  expect(actual.signature.toString('hex')).toEqual('00'.repeat(32))
  expect(actual.counters).toEqual(_.times(3, () => ({ counter: 0, tearing: 0 })))
})

test.each([
  { pages: 20, expected: [TagType.MF0_UL11, TagType.NTAG_210] },
  { pages: 41, expected: [TagType.MF0_UL21, TagType.NTAG_212] },
  { pages: 48, expected: [TagType.MF0_ICU2] },
])('.mfuDumpFromPm3Bin() resolves a $pages page file the same way the hex text does', ({ pages, expected }) => {
  const actual = ChameleonUltra.mfuDumpFromPm3Bin(pm3BinOfPages(pages))
  expect(_.sortBy(actual.possibleTagTypes)).toEqual(_.sortBy(expected))
  expect(actual.tagType).toEqual(expected.length === 1 ? expected[0] : undefined)
  expect(actual.pagesRead).toEqual(pages)
})

test('.mfuDumpFromPm3Bin() keeps a page count no product has as a partial dump', () => {
  const actual = ChameleonUltra.mfuDumpFromPm3Bin(pm3BinOfPages(30))
  expect(actual.possibleTagTypes).toEqual([])
  expect(actual.tagType).toBeUndefined()
  expect(actual.pagesRead).toEqual(30)
})

test('.mfuDumpFromPm3Bin() tells this format from bare page data of the same length', () => {
  // arrange: 56 bytes of prefix plus 45 pages is also 59 pages of bare page data
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
  const bin = ChameleonUltra.mfuDumpToPm3Bin({ body })
  const bare = Buffer.concat([new Buffer(MFU_PM3_BIN_PREFIX_LEN), body])

  // act, assert: the length is identical, so only the page field can tell them apart
  expect(bare.length).toEqual(bin.length)
  expect(ChameleonUltra.mfuDumpFromPm3Bin(bin).pagesRead).toEqual(45)
  expect(() => ChameleonUltra.mfuDumpFromPm3Bin(bare)).toThrow('45 pages follow')
})

test.each([
  { name: 'a file shorter than the prefix', bin: new Buffer(MFU_PM3_BIN_PREFIX_LEN - 1), throws: 'at least the 56 bytes prefix' },
  { name: 'a file that does not end on a page boundary', bin: new Buffer(MFU_PM3_BIN_PREFIX_LEN + 6), throws: 'whole pages' },
  { name: 'a file with no pages at all', bin: new Buffer(MFU_PM3_BIN_PREFIX_LEN), throws: '0 pages follow' },
])('.mfuDumpFromPm3Bin() rejects $name', ({ bin, throws }) => {
  expect(() => ChameleonUltra.mfuDumpFromPm3Bin(bin)).toThrow(throws)
})

test('.mfuDumpFromPm3Bin() accepts the same input types as the other importers', () => {
  const bin = pm3BinOfPages(45)
  expect(ChameleonUltra.mfuDumpFromPm3Bin(new Uint8Array(bin)).pagesRead).toEqual(45)
})

test.each([
  { name: 'a body that is not whole pages', opts: { body: new Buffer(10) }, throws: 'body' },
  { name: 'an empty body', opts: { body: new Buffer(0) }, throws: 'body' },
  { name: 'a body longer than proxmark3 loads back', opts: { body: new Buffer(256 * 4) }, throws: 'at most 255 pages' },
  { name: 'more counters than there are counter addresses', opts: { body: new Buffer(4), counters: [{}, {}, {}, {}] }, throws: 'at most 3' },
  { name: 'a version of the wrong length', opts: { body: new Buffer(4), version: new Buffer(7) }, throws: 'version' },
  { name: 'a signature of the wrong length', opts: { body: new Buffer(4), signature: new Buffer(31) }, throws: 'signature' },
  { name: 'a counter past 24 bits', opts: { body: new Buffer(4), counters: [{ counter: 0x1000000 }] }, throws: 'counters[0].counter' },
  { name: 'a tearing flag past a byte', opts: { body: new Buffer(4), counters: [{}, { tearing: 0x100 }] }, throws: 'counters[1].tearing' },
])('.mfuDumpToPm3Bin() rejects $name', ({ opts, throws }) => {
  expect(() => ChameleonUltra.mfuDumpToPm3Bin(opts)).toThrow(throws)
})

// proxmark3 silently truncates a longer .bin on load, so the last page it can carry is the last one we may write
test('.mfuDumpToPm3Bin() accepts the largest dump proxmark3 loads back', () => {
  expect(ChameleonUltra.mfuDumpToPm3Bin({ body: new Buffer(255 * 4) })[11]).toEqual(254)
})

/** A proxmark3 JSON file of `pages` pages whose card object is empty, which is what a file another tool wrote can look like. */
const pm3JsonOfPages = (pages: number): any => ({
  blocks: _.fromPairs(_.times(pages, i => [i, 'AABBCCDD'])),
  Card: {},
  Created: 'test',
  FileType: 'mfu',
})

test('.mfuDumpToPm3Json() writes the whole card object, not just the pages', () => {
  // arrange
  const body = Buffer.from('04C8CB2A5B7E3480', 'hex')

  // act
  const json = ChameleonUltra.mfuDumpToPm3Json({
    body,
    counters: [{ counter: 0x030201, tearing: 0xBD }, {}, { counter: 0xFFFFFF, tearing: 0xBD }],
    signature: Buffer.from('ab'.repeat(32), 'hex'),
    version: Buffer.from('0004040201000f03', 'hex'),
  })

  // assert: the UID skips the check byte in page 0, and the counters are 3 bytes little-endian as in the binary form
  expect(json.FileType).toEqual('mfu')
  expect(json.Card).toEqual({
    Counter0: '010203',
    Counter1: '000000',
    Counter2: 'FFFFFF',
    Signature: 'AB'.repeat(32),
    TBO_0: '0000',
    TBO_1: '00',
    Tearing0: 'BD',
    Tearing1: '00',
    Tearing2: 'BD',
    UID: '04C8CB5B7E3480',
    Version: '0004040201000F03',
  })
  expect(json.blocks).toEqual({ 0: '04C8CB2A', 1: '5B7E3480' })
})

// derived from the type guard rather than hand-listed, so a tag type added there is covered here too
test('.mfuDumpToPm3Json() and .mfuDumpFromPm3Json() round-trip every emulable tag type', () => {
  for (const tagType of MFU_EMU_TAG_TYPES) {
    // arrange
    const body = ChameleonUltra.mfuGenBlankDump({ tagType })

    // act
    const actual = ChameleonUltra.mfuDumpFromPm3Json(ChameleonUltra.mfuDumpToPm3Json({ body }))

    // assert: named so a failure says which tag type broke
    expect({ name: TagType[tagType], hex: actual.body.toString('hex') }).toEqual({ name: TagType[tagType], hex: body.toString('hex') })
    expect(actual.pagesRead).toEqual(body.length / 4)
    expect(actual.possibleTagTypes).toContain(tagType)
  }
})

test('.mfuDumpToPm3Json() and .mfuDumpFromPm3Json() round-trip the card metadata', () => {
  // arrange
  const opts = {
    body: ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 }),
    counters: [
      { counter: 0x000001, tearing: 0xBD },
      { counter: 0x00FF00, tearing: 0x00 },
      { counter: 0xFEDCBA, tearing: 0xBD },
    ],
    signature: Buffer.from('ab'.repeat(32), 'hex'),
    version: MfuVerByTagType.get(TagType.NTAG_213) as Buffer,
  }

  // act: through the string, since that is what a file actually holds
  const actual = ChameleonUltra.mfuDumpFromPm3Json(JSON.stringify(ChameleonUltra.mfuDumpToPm3Json(opts)))

  // assert
  expect(actual.counters).toEqual(opts.counters)
  expect(actual.signature?.toString('hex')).toEqual(opts.signature.toString('hex'))
  expect(actual.version?.toString('hex')).toEqual(opts.version.toString('hex'))
  expect(actual.uid?.toString('hex')).toEqual(MfuDefaultUid.toString('hex'))
})

test('.mfuDumpFromPm3Json() tells metadata a file omits from metadata a file zeroed', () => {
  // arrange: a card object carrying only counter 2, the one an NTAG has
  const json = pm3JsonOfPages(45)
  json.Card = { Counter2: '000000', Tearing2: '00' }

  // act
  const actual = ChameleonUltra.mfuDumpFromPm3Json(json)

  // assert: the counter that is there reads as zero, and everything absent stays absent rather than becoming zero
  expect(actual.counters).toEqual([{}, {}, { counter: 0, tearing: 0 }])
  expect(actual.signature).toBeUndefined()
  expect(actual.uid).toBeUndefined()
  expect(actual.version).toBeUndefined()
})

test('.mfuDumpToPm3Json() writes a 7 byte UID even for a dump too short to hold one', () => {
  // proxmark3 reads the UID out of a zero-filled buffer, so its file has 7 bytes whatever the dump holds
  const json = ChameleonUltra.mfuDumpToPm3Json({ body: Buffer.from('04C8CB2A', 'hex') })
  expect(json.Card.UID).toEqual('04C8CB00000000')
})

test('.mfuDumpFromPm3Json() refuses a file holding more pages than proxmark3 loads back', () => {
  // the exporter refuses the same body, so accepting it here would be importing what can never be written out again
  expect(() => ChameleonUltra.mfuDumpFromPm3Json(pm3JsonOfPages(256))).toThrow('at most 255 pages')
})

test('.mfuDumpFromPm3Json() stops at the first page the file omits', () => {
  // arrange: proxmark3 does the same, so a file with a hole is a partial dump rather than a padded one
  const json = pm3JsonOfPages(45)
  delete json.blocks[20]

  // act, assert
  expect(ChameleonUltra.mfuDumpFromPm3Json(json).pagesRead).toEqual(20)
})

test.each([
  { pages: 20, expected: [TagType.MF0_UL11, TagType.NTAG_210] },
  { pages: 41, expected: [TagType.MF0_UL21, TagType.NTAG_212] },
  { pages: 48, expected: [TagType.MF0_ICU2] },
])('.mfuDumpFromPm3Json() resolves a $pages page file the same way the hex text does', ({ pages, expected }) => {
  const actual = ChameleonUltra.mfuDumpFromPm3Json(pm3JsonOfPages(pages))
  expect(_.sortBy(actual.possibleTagTypes)).toEqual(_.sortBy(expected))
  expect(actual.tagType).toEqual(expected.length === 1 ? expected[0] : undefined)
  expect(actual.pagesRead).toEqual(pages)
})

test('.mfuDumpFromPm3Json() keeps a page count no product has as a partial dump', () => {
  const actual = ChameleonUltra.mfuDumpFromPm3Json(pm3JsonOfPages(30))
  expect(actual.possibleTagTypes).toEqual([])
  expect(actual.tagType).toBeUndefined()
  expect(actual.pagesRead).toEqual(30)
})

test('.mfuDumpFromPm3Json() accepts the same input types as the other importers', () => {
  const json = JSON.stringify(pm3JsonOfPages(45))
  expect(ChameleonUltra.mfuDumpFromPm3Json(json).pagesRead).toEqual(45)
  expect(ChameleonUltra.mfuDumpFromPm3Json(Buffer.from(json, 'utf8')).pagesRead).toEqual(45)
  expect(ChameleonUltra.mfuDumpFromPm3Json(new TextEncoder().encode(json)).pagesRead).toEqual(45)
})

test.each([
  { name: 'a FileType of another card family', patch: (json: any) => { json.FileType = 'mfc v3' }, throws: 'Unsupported FileType: mfc v3' },
  { name: 'a file with no FileType at all', patch: (json: any) => { delete json.FileType }, throws: 'Unsupported FileType' },
  { name: 'a page that is not a whole page of hex', patch: (json: any) => { json.blocks[2] = 'AABBCC' }, throws: 'blocks[2]' },
  { name: 'a page that is not hex', patch: (json: any) => { json.blocks[2] = 'nothex!!' }, throws: 'blocks[2]' },
  { name: 'a version of the wrong length', patch: (json: any) => { json.Card.Version = 'AABB' }, throws: 'Card.Version' },
  { name: 'a signature of the wrong length', patch: (json: any) => { json.Card.Signature = 'AABB' }, throws: 'Card.Signature' },
  { name: 'a counter of the wrong length', patch: (json: any) => { json.Card.Counter1 = 'AABB' }, throws: 'Card.Counter1' },
  { name: 'a tearing flag of the wrong length', patch: (json: any) => { json.Card.Tearing1 = 'AABB' }, throws: 'Card.Tearing1' },
  { name: 'a UID that is not a hex string', patch: (json: any) => { json.Card.UID = 42 }, throws: 'Card.UID' },
])('.mfuDumpFromPm3Json() rejects $name', ({ patch, throws }) => {
  const json = pm3JsonOfPages(45)
  patch(json)
  expect(() => ChameleonUltra.mfuDumpFromPm3Json(json)).toThrow(throws)
})

test.each([
  { name: 'a body that is not whole pages', opts: { body: new Buffer(10) }, throws: 'body' },
  { name: 'an empty body', opts: { body: new Buffer(0) }, throws: 'body' },
  { name: 'a body longer than proxmark3 loads back', opts: { body: new Buffer(256 * 4) }, throws: 'at most 255 pages' },
  { name: 'more counters than there are counter addresses', opts: { body: new Buffer(4), counters: [{}, {}, {}, {}] }, throws: 'at most 3' },
  { name: 'a version of the wrong length', opts: { body: new Buffer(4), version: new Buffer(7) }, throws: 'version' },
  { name: 'a signature of the wrong length', opts: { body: new Buffer(4), signature: new Buffer(31) }, throws: 'signature' },
  { name: 'a counter past 24 bits', opts: { body: new Buffer(4), counters: [{ counter: 0x1000000 }] }, throws: 'counters[0].counter' },
  { name: 'a tearing flag past a byte', opts: { body: new Buffer(4), counters: [{}, { tearing: 0x100 }] }, throws: 'counters[1].tearing' },
])('.mfuDumpToPm3Json() rejects $name', ({ opts, throws }) => {
  expect(() => ChameleonUltra.mfuDumpToPm3Json(opts)).toThrow(throws)
})

/** The `Key: value` lines a Flipper Zero `.nfc` file of `pages` pages needs, with `patch` merged over them. Order does not matter here, which is the point of the importer reading by key. */
const flipperNfcOfPages = (pages: number, patch: Record<string, string | undefined> = {}): string => {
  const kv: Record<string, string | undefined> = {
    Filetype: 'Flipper NFC device',
    Version: '4',
    'Device type': 'NTAG/Ultralight',
    UID: '04 68 95 FA 5C 64 80',
    ATQA: '00 44',
    SAK: '00',
    'Data format version': '2',
    'NTAG/Ultralight type': 'NTAG213',
    Signature: _.times(32, () => '00').join(' '),
    'Mifare version': '00 04 04 02 01 00 0F 03',
    ..._.fromPairs(_.flatMap(_.range(3), addr => [[`Counter ${addr}`, '0'], [`Tearing ${addr}`, 'BD']])),
    'Pages total': `${pages}`,
    'Pages read': `${pages}`,
    ..._.fromPairs(_.times(pages, pageNo => [`Page ${pageNo}`, 'AA BB CC DD'])),
    'Failed authentication attempts': '0',
    ...patch,
  }
  return _.map(_.toPairs(kv), ([key, val]) => _.isNil(val) ? `# ${key} was left out` : `${key}: ${val}`).join('\n')
}

// derived from the mapping rather than hand-listed, so a product added there is covered here too
const MFU_FLIPPER_TAG_TYPES = [...MfuFlipperNameByTagType.keys()]

test('.mfuDumpToFlipper() writes the lines a Flipper Zero writes, in its order', () => {
  // arrange: the smallest emulable product, so the whole file fits in one assertion
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_ICU1 })

  // act
  const nfc = ChameleonUltra.mfuDumpToFlipper({
    body,
    counters: [{ counter: 0x030201, tearing: 0xBD }],
    pagesRead: 12,
    tagType: TagType.MF0_ICU1,
  })

  // assert: ATQA is byte-swapped, the counters are decimal and their tearing flags hex
  expect(nfc).toEqual([
    'Filetype: Flipper NFC device',
    'Version: 4',
    'Device type: NTAG/Ultralight',
    '# UID is common for all formats',
    'UID: 04 68 95 FA 5C 64 80',
    '# ISO14443-3A specific data',
    'ATQA: 00 44',
    'SAK: 00',
    '# NTAG/Ultralight specific data',
    'Data format version: 2',
    'NTAG/Ultralight type: Mifare Ultralight',
    `Signature: ${_.times(32, () => '00').join(' ')}`,
    'Mifare version: 00 00 00 00 00 00 00 00',
    'Counter 0: 197121',
    'Tearing 0: BD',
    'Counter 1: 0',
    'Tearing 1: 00',
    'Counter 2: 0',
    'Tearing 2: 00',
    'Pages total: 16',
    'Pages read: 12',
    ..._.map(body.chunk(4), (page, pageNo) => `Page ${pageNo}: ${_.map(page.chunk(1), b => b.toString('hex').toUpperCase()).join(' ')}`),
    'Failed authentication attempts: 0',
    '',
  ].join('\n'))
})

test('.mfuDumpToFlipper() and .mfuDumpFromFlipper() round-trip every tag type a Flipper Zero names', () => {
  for (const tagType of MFU_FLIPPER_TAG_TYPES) {
    // arrange
    const body = ChameleonUltra.mfuGenBlankDump({ tagType })

    // act
    const actual = ChameleonUltra.mfuDumpFromFlipper(ChameleonUltra.mfuDumpToFlipper({ body, tagType }))

    // assert: named so a failure says which tag type broke
    expect({ name: TagType[tagType], hex: actual.body.toString('hex') }).toEqual({ name: TagType[tagType], hex: body.toString('hex') })
    expect(actual.tagType).toEqual(tagType)
    expect(actual.possibleTagTypes).toEqual([tagType])
    expect(actual.pagesRead).toEqual(body.length / 4)
  }
})

test('.mfuDumpToFlipper() and .mfuDumpFromFlipper() round-trip everything the tag keeps outside its pages', () => {
  // arrange
  const opts = {
    atqa: Buffer.from('4400', 'hex'),
    body: ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_UL11 }),
    counters: [
      { counter: 0x000001, tearing: 0xBD },
      { counter: 0x00FF00, tearing: 0x00 },
      { counter: 0xFEDCBA, tearing: 0xBD },
    ],
    failedAuthAttempts: 3,
    sak: Buffer.from('00', 'hex'),
    signature: Buffer.from('ab'.repeat(32), 'hex'),
    tagType: TagType.MF0_UL11,
    version: MfuVerByTagType.get(TagType.MF0_UL11) as Buffer,
  }

  // act
  const actual = ChameleonUltra.mfuDumpFromFlipper(ChameleonUltra.mfuDumpToFlipper(opts))

  // assert
  expect(actual.counters).toEqual(opts.counters)
  expect(actual.atqa.toString('hex')).toEqual(opts.atqa.toString('hex'))
  expect(actual.sak.toString('hex')).toEqual(opts.sak.toString('hex'))
  expect(actual.signature.toString('hex')).toEqual(opts.signature.toString('hex'))
  expect(actual.version.toString('hex')).toEqual(opts.version.toString('hex'))
  expect(actual.uid.toString('hex')).toEqual(MfuDefaultUid.toString('hex'))
  expect(actual.failedAuthAttempts).toEqual(3)
})

test('.mfuDumpToFlipper() writes ATQA byte-swapped, and .mfuDumpFromFlipper() swaps it back', () => {
  // arrange: an ATQA whose two bytes differ, so the swap cannot hide in a palindrome
  const atqa = Buffer.from('4402', 'hex')
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })

  // act
  const nfc = ChameleonUltra.mfuDumpToFlipper({ atqa, body, tagType: TagType.NTAG_213 })

  // assert: the file stores the other byte order, and reading it back undoes that
  expect(nfc).toContain('\nATQA: 02 44\n')
  expect(ChameleonUltra.mfuDumpFromFlipper(nfc).atqa.toString('hex')).toEqual('4402')
})

test('.mfuDumpFromFlipper() reads ATQA unswapped from a file too old to have swapped it', () => {
  // arrange: version 2 is the oldest a Flipper Zero reads back, and the last that stored ATQA least significant byte first
  const nfc = flipperNfcOfPages(45, { ATQA: '44 02', Version: '2' })

  // act, assert
  expect(ChameleonUltra.mfuDumpFromFlipper(nfc).atqa.toString('hex')).toEqual('4402')
})

test.each([
  { name: 'NTAG_210', tagType: TagType.NTAG_210 },
  { name: 'NTAG_212', tagType: TagType.NTAG_212 },
])('.mfuDumpToFlipper() refuses TagType.$name, which a Flipper Zero has no name for', ({ tagType }) => {
  const body = ChameleonUltra.mfuGenBlankDump({ tagType })
  expect(() => ChameleonUltra.mfuDumpToFlipper({ body, tagType })).toThrow('has no name for')
})

test.each([
  { name: 'NTAG I2C 1K, which shares its page count with an NTAG216', pages: 231, product: 'NTAG I2C 1K' },
  { name: 'NTAG203', pages: 42, product: 'NTAG203' },
  { name: 'a product no Flipper Zero writes either', pages: 45, product: 'NTAG666' },
])('.mfuDumpFromFlipper() refuses $name, naming it', ({ pages, product }) => {
  const nfc = flipperNfcOfPages(pages, { 'NTAG/Ultralight type': product })
  expect(() => ChameleonUltra.mfuDumpFromFlipper(nfc)).toThrow(`"${product}" is not a tag type this device can emulate`)
})

test('.mfuDumpFromFlipper() matches a product name case-insensitively', () => {
  // a third-party firmware fork spelling the name its own way still names the same product
  const nfc = flipperNfcOfPages(45, { 'NTAG/Ultralight type': 'ntag213' })
  expect(ChameleonUltra.mfuDumpFromFlipper(nfc).tagType).toEqual(TagType.NTAG_213)
})

test('.mfuDumpFromFlipper() falls back to the device type on a file written before the product key existed', () => {
  // arrange: an older file names the product in `Device type` and has no product key at all
  const nfc = flipperNfcOfPages(45, {
    'Data format version': '1',
    'Device type': 'NTAG213',
    'NTAG/Ultralight type': undefined,
    'Pages read': undefined,
  })

  // act
  const actual = ChameleonUltra.mfuDumpFromFlipper(nfc)

  // assert: and a file with no `Pages read` is one where every page it holds was read
  expect(actual.tagType).toEqual(TagType.NTAG_213)
  expect(actual.pagesRead).toEqual(45)
})

test('.mfuDumpFromFlipper() refuses a file whose only product is the name of the whole family', () => {
  // `Device type` holds `NTAG/Ultralight` in every current file, which says nothing about which product it is
  const nfc = flipperNfcOfPages(45, { 'NTAG/Ultralight type': undefined })
  expect(() => ChameleonUltra.mfuDumpFromFlipper(nfc)).toThrow('does not say which product')
})

test('.mfuDumpFromFlipper() reads a partial dump as the whole product padded, with the pages read counted', () => {
  // arrange: a read that stopped at page 20 of an NTAG213, which is what the file records
  const nfc = flipperNfcOfPages(45, { 'Pages read': '20' })

  // act
  const actual = ChameleonUltra.mfuDumpFromFlipper(nfc)

  // assert: the body is the whole product either way, and only `pagesRead` says how much of it was real
  expect(actual.pagesRead).toEqual(20)
  expect(actual.body.length).toEqual(180)
  expect(actual.tagType).toEqual(TagType.NTAG_213)
})

test('.mfuDumpFromFlipper() pads a file holding fewer pages than the product has', () => {
  const actual = ChameleonUltra.mfuDumpFromFlipper(flipperNfcOfPages(20))
  expect(actual.pagesRead).toEqual(20)
  expect(actual.body.length).toEqual(180)
  expect(actual.body.subarray(80).toString('hex')).toEqual('00'.repeat(100))
})

test('.mfuDumpFromFlipper() refuses a file holding more pages than the product it names', () => {
  // truncating would drop pages without saying so, which is the mistake every one of these codecs exists to prevent
  expect(() => ChameleonUltra.mfuDumpFromFlipper(flipperNfcOfPages(46))).toThrow('more than the 45 pages of a NTAG_213')
})

test('.mfuDumpFromFlipper() reads a counter as the decimal number the format writes', () => {
  // the same counter is 3 raw bytes in every other format, and reading this one as hex would give 0x123456
  const nfc = flipperNfcOfPages(45, { 'Counter 2': '123456' })
  expect(ChameleonUltra.mfuDumpFromFlipper(nfc).counters[2]).toEqual({ counter: 123456, tearing: 0xBD })
})

test('.mfuDumpFromFlipper() ignores key order and the comments between the lines', () => {
  // arrange: the same file with its lines reversed and a comment in front of each
  const lines = flipperNfcOfPages(45).split('\n')
  const nfc = _.flatMap(_.reverse(lines), line => [`# ${line}`, line]).join('\r\n')

  // act, assert
  expect(ChameleonUltra.mfuDumpFromFlipper(nfc).tagType).toEqual(TagType.NTAG_213)
})

test('.mfuDumpFromFlipper() accepts the same input types as the other importers', () => {
  const nfc = flipperNfcOfPages(45)
  expect(ChameleonUltra.mfuDumpFromFlipper(nfc).pagesRead).toEqual(45)
  expect(ChameleonUltra.mfuDumpFromFlipper(Buffer.from(nfc, 'utf8')).pagesRead).toEqual(45)
  expect(ChameleonUltra.mfuDumpFromFlipper(new TextEncoder().encode(nfc)).pagesRead).toEqual(45)
})

test.each([
  { name: 'a file of another tool entirely', patch: { Filetype: 'Proxmark3 device' }, throws: 'Unsupported Filetype' },
  { name: 'a file with no Filetype at all', patch: { Filetype: undefined }, throws: 'Unsupported Filetype' },
  { name: 'a file older than a Flipper Zero reads back', patch: { Version: '1' }, throws: 'Unsupported Version: 1' },
  { name: 'a Version that is not a number', patch: { Version: 'four' }, throws: 'Version must be a non-negative integer' },
  { name: 'a missing ATQA', patch: { ATQA: undefined }, throws: '"ATQA"' },
  { name: 'an ATQA of the wrong length', patch: { ATQA: '00 44 00' }, throws: 'ATQA must be 2 bytes of hex' },
  { name: 'a SAK that is not hex', patch: { SAK: 'ZZ' }, throws: 'SAK must be 1 bytes of hex' },
  { name: 'a missing UID', patch: { UID: undefined }, throws: '"UID"' },
  { name: 'a missing signature', patch: { Signature: undefined }, throws: '"Signature"' },
  { name: 'a version of the wrong length', patch: { 'Mifare version': '00 04' }, throws: 'Mifare version must be 8 bytes of hex' },
  { name: 'a missing counter', patch: { 'Counter 1': undefined }, throws: '"Counter 1"' },
  { name: 'a counter past 24 bits', patch: { 'Counter 1': '16777216' }, throws: 'Counter 1 must be a 24-bit unsigned integer' },
  { name: 'a missing tearing flag', patch: { 'Tearing 1': undefined }, throws: '"Tearing 1"' },
  { name: 'a missing page count', patch: { 'Pages total': undefined }, throws: '"Pages total"' },
  { name: 'a missing pages read count', patch: { 'Pages read': undefined }, throws: '"Pages read"' },
  { name: 'more pages read than the file holds', patch: { 'Pages read': '46' }, throws: 'Pages read is 46' },
  { name: 'a missing page', patch: { 'Page 20': undefined }, throws: '"Page 20"' },
  { name: 'a page that is not a whole page of hex', patch: { 'Page 20': 'AA BB CC' }, throws: 'Page 20 must be 4 bytes of hex' },
])('.mfuDumpFromFlipper() rejects $name', ({ patch, throws }) => {
  expect(() => ChameleonUltra.mfuDumpFromFlipper(flipperNfcOfPages(45, patch))).toThrow(throws)
})

test.each([
  { name: 'a tag type this device cannot emulate', opts: { body: new Buffer(180), tagType: TagType.MIFARE_1024 }, throws: 'Invalid tagType' },
  { name: 'a body that is not the tag type\'s whole dump', opts: { body: new Buffer(176), tagType: TagType.NTAG_213 }, throws: 'body must be the 180 bytes' },
  { name: 'more pages read than the dump holds', opts: { body: new Buffer(180), pagesRead: 46, tagType: TagType.NTAG_213 }, throws: 'pagesRead must be between 0 and 45' },
  { name: 'an atqa of the wrong length', opts: { atqa: new Buffer(1), body: new Buffer(180), tagType: TagType.NTAG_213 }, throws: 'atqa' },
  { name: 'a sak of the wrong length', opts: { body: new Buffer(180), sak: new Buffer(2), tagType: TagType.NTAG_213 }, throws: 'sak' },
  { name: 'a signature of the wrong length', opts: { body: new Buffer(180), signature: new Buffer(31), tagType: TagType.NTAG_213 }, throws: 'signature' },
  { name: 'a version of the wrong length', opts: { body: new Buffer(180), tagType: TagType.NTAG_213, version: new Buffer(7) }, throws: 'version' },
  { name: 'a counter past 24 bits', opts: { body: new Buffer(180), counters: [{ counter: 0x1000000 }], tagType: TagType.NTAG_213 }, throws: 'counters[0].counter' },
  { name: 'a negative count of failed authentication attempts', opts: { body: new Buffer(180), failedAuthAttempts: -1, tagType: TagType.NTAG_213 }, throws: 'failedAuthAttempts' },
  { name: 'a count of failed authentication attempts past the uint32 a Flipper Zero reads it into', opts: { body: new Buffer(180), failedAuthAttempts: 0x100000000, tagType: TagType.NTAG_213 }, throws: 'failedAuthAttempts' },
])('.mfuDumpToFlipper() rejects $name', ({ opts, throws }) => {
  expect(() => ChameleonUltra.mfuDumpToFlipper(opts)).toThrow(throws)
})

test('MfuTagTypeByFlipperName is the inverse of MfuFlipperNameByTagType', () => {
  for (const [tagType, name] of MfuFlipperNameByTagType) expect(MfuTagTypeByFlipperName.get(name.toLowerCase())).toEqual(tagType)
  expect(MfuTagTypeByFlipperName.size).toEqual(MfuFlipperNameByTagType.size)
})

test('MfuFlipperNameByTagType covers every emulable tag type a Flipper Zero has a name for', () => {
  // the two left out are the ones its product list has no entry for, which is why exporting them is refused
  const expected = _.difference(MFU_EMU_TAG_TYPES, [TagType.NTAG_210, TagType.NTAG_212])
  expect(_.sortBy(MFU_FLIPPER_TAG_TYPES)).toEqual(_.sortBy(expected))
})

test('.mfuDumpFromFile() reads the hex text of every emulable tag type', () => {
  for (const tagType of MFU_EMU_TAG_TYPES) {
    // arrange
    const body = ChameleonUltra.mfuGenBlankDump({ tagType })

    // act
    const actual = ChameleonUltra.mfuDumpFromFile(ChameleonUltra.mfuDumpToEml({ body }))

    // assert: named so a failure says which tag type broke
    expect({ name: TagType[tagType], format: actual.format }).toEqual({ name: TagType[tagType], format: MfuDumpFormat.EML })
    expect(actual.body.toString('hex')).toEqual(body.toString('hex'))
    expect(actual.possibleTagTypes).toContain(tagType)
  }
})

test('.mfuDumpFromFile() surfaces what a hex text file carried beside its pages', () => {
  // arrange
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
  const version = MfuVerByTagType.get(TagType.NTAG_213) as Buffer
  const signature = new Buffer(32).fill(0xAB)

  // act
  const actual = ChameleonUltra.mfuDumpFromFile(ChameleonUltra.mfuDumpToEml({ body, signature, version }))

  // assert: an import through the file-level entry point is no lossier than the codec it delegates to
  expect(actual.format).toEqual(MfuDumpFormat.EML)
  if (actual.format === MfuDumpFormat.EML) {
    expect(actual.version?.toString('hex')).toEqual(version.toString('hex'))
    expect(actual.signature?.toString('hex')).toEqual(signature.toString('hex'))
  }
})

test('.mfuDumpFromFile() reads the proxmark3 binary dump of every emulable tag type', () => {
  for (const tagType of MFU_EMU_TAG_TYPES) {
    // arrange
    const body = ChameleonUltra.mfuGenBlankDump({ tagType })
    const version = MfuVerByTagType.get(tagType) ?? new Buffer(8)

    // act
    const actual = ChameleonUltra.mfuDumpFromFile(ChameleonUltra.mfuDumpToPm3Bin({ body, version }))

    // assert
    expect({ name: TagType[tagType], format: actual.format }).toEqual({ name: TagType[tagType], format: MfuDumpFormat.PM3_BIN })
    expect(actual.body.toString('hex')).toEqual(body.toString('hex'))
    // the format is asserted above, so this narrowing always holds: what it buys is the prefix's own fields
    if (actual.format === MfuDumpFormat.PM3_BIN) expect(actual.version.toString('hex')).toEqual(version.toString('hex'))
  }
})

test('.mfuDumpFromFile() reads the proxmark3 JSON dump of every emulable tag type', () => {
  for (const tagType of MFU_EMU_TAG_TYPES) {
    // arrange
    const body = ChameleonUltra.mfuGenBlankDump({ tagType })
    const json = JSON.stringify(ChameleonUltra.mfuDumpToPm3Json({ body }))

    // act
    const actual = ChameleonUltra.mfuDumpFromFile(json)

    // assert
    expect({ name: TagType[tagType], format: actual.format }).toEqual({ name: TagType[tagType], format: MfuDumpFormat.PM3_JSON })
    expect(actual.body.toString('hex')).toEqual(body.toString('hex'))
  }
})

test('.mfuDumpFromFile() reads the Flipper Zero file of every tag type it names', () => {
  for (const tagType of MFU_FLIPPER_TAG_TYPES) {
    // arrange
    const body = ChameleonUltra.mfuGenBlankDump({ tagType })

    // act
    const actual = ChameleonUltra.mfuDumpFromFile(ChameleonUltra.mfuDumpToFlipper({ body, tagType }))

    // assert: the only format that says which product it is of, so the tag type is resolved outright
    expect({ name: TagType[tagType], format: actual.format }).toEqual({ name: TagType[tagType], format: MfuDumpFormat.FLIPPER })
    expect(actual.body.toString('hex')).toEqual(body.toString('hex'))
    expect(actual.tagType).toEqual(tagType)
  }
})

test('.mfuDumpFromFile() reads page data with nothing in front of it', () => {
  for (const tagType of MFU_EMU_TAG_TYPES) {
    // arrange
    const body = ChameleonUltra.mfuGenBlankDump({ tagType })

    // act
    const actual = ChameleonUltra.mfuDumpFromFile(body)

    // assert
    expect({ name: TagType[tagType], format: actual.format }).toEqual({ name: TagType[tagType], format: MfuDumpFormat.RAW })
    expect(actual.body.toString('hex')).toEqual(body.toString('hex'))
    expect(actual.pagesRead).toEqual(body.length / 4)
    expect(actual.possibleTagTypes).toContain(tagType)
  }
})

test('.mfuDumpFromFile() reads page data the proxmark3 prefix does not vouch for as page data', () => {
  // arrange: 236 bytes is both a proxmark3 binary dump of 45 pages and 59 pages of bare page data,
  // and the page field is the only thing that separates them
  const file = new Buffer(236)
  file[11] = 0xAA // not 44, so the prefix does not describe the pages behind it

  // act
  const actual = ChameleonUltra.mfuDumpFromFile(file)

  // assert: read as a proxmark3 dump every page would have shifted by the 56 bytes of its prefix
  expect(actual.format).toEqual(MfuDumpFormat.RAW)
  expect(actual.pagesRead).toEqual(59)
  expect(actual.body.length).toEqual(236)
})

test('.mfuDumpFromFile() names both readings of a file that is as plausibly page data as a proxmark3 binary dump', () => {
  // arrange: 180 bytes is an NTAG213 dump of 45 pages, and its page field would say 31 pages
  // follow a prefix — both readings are whole and neither is the obvious one
  const file = new Buffer(180)
  file[11] = 30

  // act
  const actual = ChameleonUltra.mfuDumpFromFile(file)

  // assert: the file is still imported, as the first format detection tries, with the other reading named
  expect(actual.format).toEqual(MfuDumpFormat.PM3_BIN)
  expect(actual.possibleFormats).toEqual([MfuDumpFormat.PM3_BIN, MfuDumpFormat.RAW])
  expect(actual.pagesRead).toEqual(31)
  // both are written as `.bin`, so the extension breaks no tie and changes nothing
  expect(ChameleonUltra.mfuDumpFromFile(file, 'hf-mfu-04689514-dump.bin').possibleFormats).toEqual(actual.possibleFormats)
})

/**
 * Hex text that also passes the proxmark3 prefix's page-field check: 29 lines are 260 bytes, of which
 * 204 are pages behind a prefix, and byte 11 — the third character of line 1 — is `'2'`, whose ASCII
 * value 50 is exactly the max page index of those 51 pages.
 */
const emlThatIsAlsoPm3Bin = (): string => _.times(29, i => i === 1 ? 'AA2BCCDD' : 'AABBCCDD').join('\n')

test('.mfuDumpFromFile() names both readings of a file that reads as hex text and as a proxmark3 binary dump', () => {
  const actual = ChameleonUltra.mfuDumpFromFile(emlThatIsAlsoPm3Bin())
  expect(actual.format).toEqual(MfuDumpFormat.PM3_BIN)
  expect(actual.possibleFormats).toEqual([MfuDumpFormat.PM3_BIN, MfuDumpFormat.EML])
})

test.each([
  { name: 'the hex text the official CLI writes', filename: 'dump.eml', format: MfuDumpFormat.EML, pagesRead: 29 },
  { name: 'a proxmark3 binary dump', filename: 'hf-mfu-04689514-dump.bin', format: MfuDumpFormat.PM3_BIN, pagesRead: 51 },
])('.mfuDumpFromFile() breaks that tie when the filename says it is $name', ({ filename, format, pagesRead }) => {
  const actual = ChameleonUltra.mfuDumpFromFile(emlThatIsAlsoPm3Bin(), filename)
  expect(actual.format).toEqual(format)
  expect(actual.pagesRead).toEqual(pagesRead)
  // the hint picks which reading is used, and does not change what the bytes could be
  expect(actual.possibleFormats).toEqual([MfuDumpFormat.PM3_BIN, MfuDumpFormat.EML])
})

test('.mfuDumpFromFile() names one format for a file only one format fits', () => {
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
  const files = [
    { file: ChameleonUltra.mfuDumpToEml({ body }), format: MfuDumpFormat.EML },
    { file: ChameleonUltra.mfuDumpToPm3Bin({ body }), format: MfuDumpFormat.PM3_BIN },
    { file: JSON.stringify(ChameleonUltra.mfuDumpToPm3Json({ body })), format: MfuDumpFormat.PM3_JSON },
    { file: ChameleonUltra.mfuDumpToFlipper({ body, tagType: TagType.NTAG_213 }), format: MfuDumpFormat.FLIPPER },
    { file: body, format: MfuDumpFormat.RAW },
  ]
  for (const { file, format } of files) expect(ChameleonUltra.mfuDumpFromFile(file).possibleFormats).toEqual([format])
})

test.each([
  { name: 'a Flipper Zero file called a proxmark3 dump', filename: 'hf-mfu-04689514-dump.bin', format: MfuDumpFormat.FLIPPER },
  { name: 'a Flipper Zero file called hex text', filename: 'dump.eml', format: MfuDumpFormat.FLIPPER },
])('.mfuDumpFromFile() reads $name as what its bytes say', ({ filename, format }) => {
  const nfc = ChameleonUltra.mfuDumpToFlipper({ body: ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 }), tagType: TagType.NTAG_213 })
  expect(ChameleonUltra.mfuDumpFromFile(nfc, filename).format).toEqual(format)
})

test('.mfuDumpFromFile() refuses a Flipper Zero file of a product this device cannot emulate', () => {
  const nfc = flipperNfcOfPages(231, { 'NTAG/Ultralight type': 'NTAG I2C 1K' })
  expect(() => ChameleonUltra.mfuDumpFromFile(nfc, 'ntag_i2c.nfc')).toThrow('"NTAG I2C 1K" is not a tag type this device can emulate')
})

test.each([
  { name: 'a file of no format at all', file: Buffer.from('this is not a dump', 'utf8') },
  { name: 'an empty file', file: new Buffer(0) },
  { name: 'bytes that do not end on a page boundary', file: new Buffer(181) },
])('.mfuDumpFromFile() refuses $name', ({ file }) => {
  // page data is the last format detection falls back to, so what is left to match nothing is what cannot be pages at all
  expect(() => ChameleonUltra.mfuDumpFromFile(file)).toThrow('does not match any')
})

test('.mfuDumpFromFile() reads bytes that match nothing else but are whole pages as page data', () => {
  // the same 18 bytes of prose, padded to a page boundary, are a 5 page partial dump — page data is what
  // every file of whole pages also is, and the CLI writing it to any filename is why that is the fallback
  const actual = ChameleonUltra.mfuDumpFromFile(Buffer.from('this is not a dump!!', 'utf8'))
  expect(actual.format).toEqual(MfuDumpFormat.RAW)
  expect(actual.pagesRead).toEqual(5)
  expect(actual.possibleTagTypes).toEqual([])
})

test('.mfuDumpFromFile() accepts the same input types as the other importers', () => {
  const eml = emlOfPages(45)
  expect(ChameleonUltra.mfuDumpFromFile(eml).pagesRead).toEqual(45)
  expect(ChameleonUltra.mfuDumpFromFile(Buffer.from(eml, 'utf8')).pagesRead).toEqual(45)
  expect(ChameleonUltra.mfuDumpFromFile(new TextEncoder().encode(eml)).pagesRead).toEqual(45)
})

test('MfuDumpFormatsByFileExt names only formats that exist, and covers every extension in play', () => {
  for (const formats of MfuDumpFormatsByFileExt.values()) {
    expect(formats.length).toBeGreaterThan(0)
    for (const format of formats) expect(_.values(MfuDumpFormat)).toContain(format)
  }
  // the two extensions that cannot name one format on their own: raw page data and a proxmark3 dump share both
  expect(MfuDumpFormatsByFileExt.get('bin')).toEqual([MfuDumpFormat.PM3_BIN, MfuDumpFormat.RAW])
})

test('.mfuGenBlankDump() lets the tag type decide which options exist', () => {
  const key = Buffer.from('FFFFFFFF', 'hex')
  const pack = Buffer.from('0000', 'hex')
  const tdesKey = Buffer.from('00'.repeat(16), 'hex')

  // the seven tag types with configuration pages take both a key and a pack
  expect(ChameleonUltra.mfuGenBlankDump({ key, pack, tagType: TagType.NTAG_213 })).toHaveLength(180)
  // Ultralight C takes a 3DES key and has no PACK page
  expect(ChameleonUltra.mfuGenBlankDump({ key: tdesKey, tagType: TagType.MF0_ICU2 })).toHaveLength(192)
  // @ts-expect-error MF0_ICU2 has no PACK page, so `pack` must not typecheck
  expect(() => ChameleonUltra.mfuGenBlankDump({ pack, tagType: TagType.MF0_ICU2 })).toThrow('has no PACK page')
  // @ts-expect-error MF0_ICU1 has neither, so `key` must not typecheck
  expect(() => ChameleonUltra.mfuGenBlankDump({ key, tagType: TagType.MF0_ICU1 })).toThrow('has no key')
  // @ts-expect-error ... nor `pack`
  expect(() => ChameleonUltra.mfuGenBlankDump({ pack, tagType: TagType.MF0_ICU1 })).toThrow('has no PACK page')

  // a tag type only known at runtime takes no key and no pack, because until it is known there is no telling whether either is allowed
  const tagType = TagType.MF0_ICU1 as TagType
  expect(ChameleonUltra.mfuGenBlankDump({ tagType })).toHaveLength(64)
  // @ts-expect-error narrow the tag type first if you need to pass a key
  expect(() => ChameleonUltra.mfuGenBlankDump({ key, tagType })).toThrow('has no key')
})

test('.mfuGenBlankDump() clears Ultralight C\'s AUTH0, AUTH1 and key pages before writing them', () => {
  // arrange
  const body = new Buffer(192).fill(0xAA)

  // act
  ChameleonUltra.mfuGenBlankDump({ body, tagType: TagType.MF0_ICU2 })

  // assert: pages 0x2A to 0x2F come out as a fresh dump has them, no 0xAA left behind
  const fresh = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_ICU2 })
  expect(body.subarray(0x2A * 4).toString('hex')).toEqual(fresh.subarray(0x2A * 4).toString('hex'))
  // user memory between page 3 and the AUTH0 page is the caller's
  expect(body.subarray(0x04 * 4, 0x2A * 4).toString('hex')).toEqual('aa'.repeat((0x2A - 0x04) * 4))
})

// the seven tag types with configuration pages, derived so a tag type added to the guard is covered here too
const MFU_TAG_TYPES_WITH_CFG = _.without(MFU_EMU_TAG_TYPES, TagType.MF0_ICU1, TagType.MF0_ICU2) as MfuTagTypeWithCfgPages[]

/** The config of a blank dump, which every tag type with configuration pages shares apart from storage modulation. */
const MFU_BLANK_CFG = {
  auth0: 0xFF,
  authlim: 0,
  cfglck: false,
  key: 'ffffffff',
  mirrorByte: 0,
  mirrorMode: MfuMirrorMode.OFF,
  mirrorPage: 0,
  nfcCntEn: false,
  nfcCntPwdProt: false,
  pack: '0000',
  prot: false,
  strgModEn: false,
}

/** The decoded config with its two buffers as hex, so a failure prints something readable. */
const cfgToHex = (cfg: MfuCfg): Record<string, unknown> => ({ ...cfg, key: cfg.key.toString('hex'), pack: cfg.pack.toString('hex') })

test.each<{ name: string, tagType: MfuTagTypeWithCfgPages, strgModEn: boolean }>([
  { name: 'MF0_UL11', tagType: TagType.MF0_UL11, strgModEn: false },
  { name: 'MF0_UL21', tagType: TagType.MF0_UL21, strgModEn: false },
  { name: 'NTAG_210', tagType: TagType.NTAG_210, strgModEn: false },
  { name: 'NTAG_212', tagType: TagType.NTAG_212, strgModEn: false },
  { name: 'NTAG_213', tagType: TagType.NTAG_213, strgModEn: true },
  { name: 'NTAG_215', tagType: TagType.NTAG_215, strgModEn: true },
  { name: 'NTAG_216', tagType: TagType.NTAG_216, strgModEn: true },
])('.mfuDumpToCfg() decodes the blank dump of TagType.$name', ({ tagType, strgModEn }) => {
  const body = ChameleonUltra.mfuGenBlankDump({ tagType })
  expect(cfgToHex(ChameleonUltra.mfuDumpToCfg({ body, tagType }))).toEqual({ ...MFU_BLANK_CFG, strgModEn })
})

test('.mfuDumpToCfg() decodes every field of a configuration block with all of them set', () => {
  // arrange: MIRROR_CONF 3, MIRROR_BYTE 2, STRG_MOD_EN, MIRROR_PAGE 0x05, AUTH0 0x10 | PROT, CFGLCK,
  // NFC_CNT_EN, NFC_CNT_PWD_PROT, AUTHLIM 5, VCTID 0x05 | PWD | PACK
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
  body.set(Buffer.from('e4000510dd05000012345678abcd0000', 'hex'), 0x29 * 4)

  // act
  const cfg = ChameleonUltra.mfuDumpToCfg({ body, tagType: TagType.NTAG_213 })

  // assert
  expect(cfgToHex(cfg)).toEqual({
    auth0: 0x10,
    authlim: 5,
    cfglck: true,
    key: '12345678',
    mirrorByte: 2,
    mirrorMode: MfuMirrorMode.UID_COUNTER,
    mirrorPage: 5,
    nfcCntEn: true,
    nfcCntPwdProt: true,
    pack: 'abcd',
    prot: true,
    strgModEn: true,
  })
})

test('.mfuDumpToCfg() copies the key and the pack out of the body', () => {
  // arrange
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
  const before = body.toString('hex')

  // act: writing through the decoded fields must not reach the body
  const cfg = ChameleonUltra.mfuDumpToCfg({ body, tagType: TagType.NTAG_213 })
  cfg.key.fill(0x11)
  cfg.pack.fill(0x22)

  // assert
  expect(body.toString('hex')).toEqual(before)
})

test.each(MFU_TAG_TYPES_WITH_CFG.map(tagType => ({ name: TagType[tagType], tagType })))('.mfuDumpToCfg() and .mfuDumpFromCfg() round-trip TagType.$name', ({ tagType }) => {
  // arrange: a config with every field somewhere other than its delivery value
  const body = ChameleonUltra.mfuGenBlankDump({ tagType })
  const cfgPage = MfuFirstCfgPageByTagType.get(tagType) ?? 0
  body.set(Buffer.from('e4000510dd05000012345678abcd0000', 'hex'), cfgPage * 4)

  // act
  const cfg = ChameleonUltra.mfuDumpToCfg({ body, tagType })
  const actual = ChameleonUltra.mfuDumpFromCfg({ body, cfg, tagType })

  // assert
  expect(actual.toString('hex')).toEqual(body.toString('hex'))
})

test('.mfuDumpFromCfg() writes a changed field back and returns a new body', () => {
  // arrange
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
  const before = body.toString('hex')

  // act
  const cfg = ChameleonUltra.mfuDumpToCfg({ body, tagType: TagType.NTAG_213 })
  cfg.auth0 = 0x10
  cfg.prot = true
  const actual = ChameleonUltra.mfuDumpFromCfg({ body, cfg, tagType: TagType.NTAG_213 })

  // assert: the caller's body is untouched, and only the two bytes those fields live in changed
  expect(body.toString('hex')).toEqual(before)
  expect(actual.subarray(0x29 * 4, 0x2B * 4).toString('hex')).toEqual('04000010' + '80000000')
  expect(ChameleonUltra.mfuDumpToCfg({ body: actual, tagType: TagType.NTAG_213 })).toEqual(cfg)
})

test('.mfuDumpFromCfg() leaves the RFUI bytes and the Virtual Card Type Identifier alone', () => {
  // arrange: a body whose configuration pages are entirely 0xFF, so every byte it must not touch shows
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_UL11 })
  body.fill(0xFF, 0x10 * 4)

  // act
  const actual = ChameleonUltra.mfuDumpFromCfg({
    body,
    cfg: {
      auth0: 0x10,
      authlim: 0,
      cfglck: false,
      key: Buffer.from('12345678', 'hex'),
      mirrorByte: 0,
      mirrorMode: MfuMirrorMode.OFF,
      mirrorPage: 5,
      nfcCntEn: false,
      nfcCntPwdProt: false,
      pack: Buffer.from('abcd', 'hex'),
      prot: false,
      strgModEn: false,
    },
    tagType: TagType.MF0_UL11,
  })

  // assert: only the bits the fields own are cleared, every other 0xFF survives
  expect(actual.subarray(0x10 * 4).toString('hex')).toEqual('0bff051020ffffff12345678abcdffff')
})

test.each([
  { name: 'MF0_ICU1', tagType: TagType.MF0_ICU1, expected: 'MF0_ICU1 has no configuration pages' },
  { name: 'MF0_ICU2', tagType: TagType.MF0_ICU2, expected: 'MF0_ICU2 has no configuration pages' },
])('.mfuDumpToCfg() and .mfuDumpFromCfg() reject TagType.$name', ({ tagType, expected }) => {
  const body = ChameleonUltra.mfuGenBlankDump({ tagType })
  // @ts-expect-error the two original MIFARE Ultralight types are not a MfuTagTypeWithCfgPages
  expect(() => ChameleonUltra.mfuDumpToCfg({ body, tagType })).toThrow(expected)
  // @ts-expect-error ... for encoding either
  expect(() => ChameleonUltra.mfuDumpFromCfg({ body, cfg: {}, tagType })).toThrow(expected)
})

test('.mfuDumpToCfg() says where MIFARE Ultralight C keeps AUTH0 instead', () => {
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_ICU2 })
  // @ts-expect-error MF0_ICU2 is not a MfuTagTypeWithCfgPages
  expect(() => ChameleonUltra.mfuDumpToCfg({ body, tagType: TagType.MF0_ICU2 })).toThrow('page 0x2A')
})

test.each([
  { name: 'a tag type it cannot emulate', opts: { body: new Buffer(180), tagType: TagType.MIFARE_1024 }, expected: 'Invalid tagType' },
  { name: 'a body that is not the tag type\'s dump length', opts: { body: new Buffer(64), tagType: TagType.NTAG_213 }, expected: 'body must be a Buffer with length of 180.' },
])('.mfuDumpToCfg() rejects $name', ({ opts, expected }) => {
  // @ts-expect-error the invalid cases are exactly what the type system rejects
  expect(() => ChameleonUltra.mfuDumpToCfg(opts)).toThrow(expected)
})

test.each<{ name: string, cfg: Partial<MfuCfg>, expected: string }>([
  { name: 'a mirrorMode that is not a MfuMirrorMode', cfg: { mirrorMode: 4 as MfuMirrorMode }, expected: 'cfg.mirrorMode must be a MfuMirrorMode' },
  { name: 'an auth0 past a byte', cfg: { auth0: 0x100 }, expected: 'cfg.auth0 must be an integer between 0 and 255' },
  { name: 'an auth0 that is not an integer', cfg: { auth0: 1.5 }, expected: 'cfg.auth0 must be an integer between 0 and 255' },
  { name: 'an authlim past 7', cfg: { authlim: 8 }, expected: 'cfg.authlim must be an integer between 0 and 7' },
  { name: 'a mirrorByte past 3', cfg: { mirrorByte: 4 }, expected: 'cfg.mirrorByte must be an integer between 0 and 3' },
  { name: 'a mirrorPage below 0', cfg: { mirrorPage: -1 }, expected: 'cfg.mirrorPage must be an integer between 0 and 255' },
  { name: 'a key that is not 4 bytes', cfg: { key: Buffer.from('ffffffffff', 'hex') }, expected: 'cfg.key must be a Buffer with length of 4.' },
  { name: 'a pack that is not 2 bytes', cfg: { pack: Buffer.from('ff', 'hex') }, expected: 'cfg.pack must be a Buffer with length of 2.' },
])('.mfuDumpFromCfg() rejects $name', ({ cfg, expected }) => {
  // arrange: a valid config with exactly one field spoiled, so nothing but that field can be what throws
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
  const valid = ChameleonUltra.mfuDumpToCfg({ body, tagType: TagType.NTAG_213 })
  expect(() => ChameleonUltra.mfuDumpFromCfg({ body, cfg: { ...valid, ...cfg }, tagType: TagType.NTAG_213 })).toThrow(expected)
})

/** The decoded Ultralight C config with its key as hex, so a failure prints something readable. */
const tdesCfgToHex = (cfg: MfuTdesCfg): Record<string, unknown> => ({ ...cfg, key: cfg.key.toString('hex') })

/** Pages `0x2A` to `0x2F` with every field away from its delivery value, and every byte no field names set to `0xFF`. */
const MFU_TDES_CFG_PAGES = '10ffffff' + 'ffffffff' + '000102030405060708090a0b0c0d0e0f'

test('.mfuDumpToTdesCfg() decodes the blank dump of TagType.MF0_ICU2', () => {
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_ICU2 })
  expect(tdesCfgToHex(ChameleonUltra.mfuDumpToTdesCfg({ body, tagType: TagType.MF0_ICU2 }))).toEqual({
    auth0: 0x30, // one past the last page, so memory protection is disabled
    key: '425245414b4d454946594f5543414e21', // MfuDefaultTdesKey, as its key pages store it
    prot: true, // AUTH1 leaves the factory 0x00, which is read and write protected
  })
})

test('.mfuDumpToTdesCfg() decodes every field of the AUTH0, AUTH1 and key pages with all of them set', () => {
  // arrange: AUTH0 0x10, AUTH1 bit 0 set so only writing is protected, and a key of ascending bytes
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_ICU2 })
  body.set(Buffer.from(MFU_TDES_CFG_PAGES, 'hex'), 0x2A * 4)

  // act
  const cfg = ChameleonUltra.mfuDumpToTdesCfg({ body, tagType: TagType.MF0_ICU2 })

  // assert
  expect(tdesCfgToHex(cfg)).toEqual({ auth0: 0x10, key: '000102030405060708090a0b0c0d0e0f', prot: false })
})

test('.mfuDumpToTdesCfg() reads the key in the byte order its key pages store', () => {
  // arrange
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_ICU2 })
  body.set(Buffer.from(MFU_TDES_CFG_PAGES, 'hex'), 0x2A * 4)

  // act
  const cfg = ChameleonUltra.mfuDumpToTdesCfg({ body, tagType: TagType.MF0_ICU2 })

  // assert: the key pages verbatim, and mfuTdesKeySwapEndianness() is what reaches the order the cipher authenticates with
  expect(cfg.key.toString('hex')).toEqual(body.subarray(0x2C * 4).toString('hex'))
  expect(ChameleonUltra.mfuTdesKeySwapEndianness(cfg.key).toString('hex')).toEqual('07060504030201000f0e0d0c0b0a0908')
})

test('.mfuDumpToTdesCfg() copies the key out of the body', () => {
  // arrange
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_ICU2 })
  const before = body.toString('hex')

  // act: writing through the decoded field must not reach the body
  const cfg = ChameleonUltra.mfuDumpToTdesCfg({ body, tagType: TagType.MF0_ICU2 })
  cfg.key.fill(0x11)

  // assert
  expect(body.toString('hex')).toEqual(before)
})

test('.mfuDumpToTdesCfg() and .mfuDumpFromTdesCfg() round-trip TagType.MF0_ICU2', () => {
  // arrange: a config with every field somewhere other than its delivery value
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_ICU2 })
  body.set(Buffer.from(MFU_TDES_CFG_PAGES, 'hex'), 0x2A * 4)

  // act
  const cfg = ChameleonUltra.mfuDumpToTdesCfg({ body, tagType: TagType.MF0_ICU2 })
  const actual = ChameleonUltra.mfuDumpFromTdesCfg({ body, cfg, tagType: TagType.MF0_ICU2 })

  // assert
  expect(actual.toString('hex')).toEqual(body.toString('hex'))
})

test('.mfuDumpFromTdesCfg() writes a changed field back and returns a new body', () => {
  // arrange
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_ICU2 })
  const before = body.toString('hex')

  // act
  const cfg = ChameleonUltra.mfuDumpToTdesCfg({ body, tagType: TagType.MF0_ICU2 })
  cfg.auth0 = 0x10
  cfg.prot = false
  const actual = ChameleonUltra.mfuDumpFromTdesCfg({ body, cfg, tagType: TagType.MF0_ICU2 })

  // assert: the caller's body is untouched, and only the two bytes those fields live in changed
  expect(body.toString('hex')).toEqual(before)
  expect(actual.subarray(0x2A * 4, 0x2C * 4).toString('hex')).toEqual('10000000' + '01000000')
  expect(ChameleonUltra.mfuDumpToTdesCfg({ body: actual, tagType: TagType.MF0_ICU2 })).toEqual(cfg)
})

test('.mfuDumpFromTdesCfg() leaves the RFUI bytes alone', () => {
  // arrange: a body whose AUTH0 and AUTH1 pages are entirely 0xFF, so every byte it must not touch shows
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_ICU2 })
  body.fill(0xFF, 0x2A * 4)

  // act
  const actual = ChameleonUltra.mfuDumpFromTdesCfg({
    body,
    cfg: { auth0: 0x10, key: Buffer.from('000102030405060708090a0b0c0d0e0f', 'hex'), prot: true },
    tagType: TagType.MF0_ICU2,
  })

  // assert: only the bits the fields own are cleared, every other 0xFF survives
  expect(actual.subarray(0x2A * 4).toString('hex')).toEqual('10ffffff' + 'feffffff' + '000102030405060708090a0b0c0d0e0f')
})

test.each<{ name: string, tagType: TagType, expected: string }>([
  { name: 'MF0_ICU1', tagType: TagType.MF0_ICU1, expected: 'MF0_ICU1 is not a MIFARE Ultralight C, it has no key at all, only lock bytes and an OTP page' },
  { name: 'MF0_UL11', tagType: TagType.MF0_UL11, expected: 'MF0_UL11 is not a MIFARE Ultralight C, it keeps AUTH0 in the configuration pages from page 0x10' },
  { name: 'MF0_UL21', tagType: TagType.MF0_UL21, expected: 'MF0_UL21 is not a MIFARE Ultralight C, it keeps AUTH0 in the configuration pages from page 0x25' },
  { name: 'NTAG_210', tagType: TagType.NTAG_210, expected: 'NTAG_210 is not a MIFARE Ultralight C, it keeps AUTH0 in the configuration pages from page 0x10' },
  { name: 'NTAG_212', tagType: TagType.NTAG_212, expected: 'NTAG_212 is not a MIFARE Ultralight C, it keeps AUTH0 in the configuration pages from page 0x25' },
  { name: 'NTAG_213', tagType: TagType.NTAG_213, expected: 'NTAG_213 is not a MIFARE Ultralight C, it keeps AUTH0 in the configuration pages from page 0x29' },
  { name: 'NTAG_215', tagType: TagType.NTAG_215, expected: 'NTAG_215 is not a MIFARE Ultralight C, it keeps AUTH0 in the configuration pages from page 0x83' },
  { name: 'NTAG_216', tagType: TagType.NTAG_216, expected: 'NTAG_216 is not a MIFARE Ultralight C, it keeps AUTH0 in the configuration pages from page 0xE3' },
])('.mfuDumpToTdesCfg() and .mfuDumpFromTdesCfg() reject TagType.$name', ({ tagType, expected }) => {
  const body = ChameleonUltra.mfuGenBlankDump({ tagType })
  // @ts-expect-error the eight products without this layout are not TagType.MF0_ICU2
  expect(() => ChameleonUltra.mfuDumpToTdesCfg({ body, tagType })).toThrow(expected)
  // @ts-expect-error ... for encoding either
  expect(() => ChameleonUltra.mfuDumpFromTdesCfg({ body, cfg: {}, tagType })).toThrow(expected)
})

test.each([
  { name: 'a tag type it cannot emulate', opts: { body: new Buffer(192), tagType: TagType.MIFARE_1024 }, expected: 'Invalid tagType' },
  { name: 'a body that is not the tag type\'s dump length', opts: { body: new Buffer(64), tagType: TagType.MF0_ICU2 }, expected: 'body must be a Buffer with length of 192.' },
])('.mfuDumpToTdesCfg() rejects $name', ({ opts, expected }) => {
  // @ts-expect-error the invalid cases are exactly what the type system rejects
  expect(() => ChameleonUltra.mfuDumpToTdesCfg(opts)).toThrow(expected)
})

test.each<{ name: string, cfg: Partial<MfuTdesCfg>, expected: string }>([
  { name: 'an auth0 past a byte', cfg: { auth0: 0x100 }, expected: 'cfg.auth0 must be an integer between 0 and 255' },
  { name: 'an auth0 that is not an integer', cfg: { auth0: 1.5 }, expected: 'cfg.auth0 must be an integer between 0 and 255' },
  { name: 'a key that is not 16 bytes', cfg: { key: Buffer.from('ffffffff', 'hex') }, expected: 'cfg.key must be a Buffer with length of 16.' },
])('.mfuDumpFromTdesCfg() rejects $name', ({ cfg, expected }) => {
  // arrange: a valid config with exactly one field spoiled, so nothing but that field can be what throws
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_ICU2 })
  const valid = ChameleonUltra.mfuDumpToTdesCfg({ body, tagType: TagType.MF0_ICU2 })
  expect(() => ChameleonUltra.mfuDumpFromTdesCfg({ body, cfg: { ...valid, ...cfg }, tagType: TagType.MF0_ICU2 })).toThrow(expected)
})

/** The pages a read-only map marks, so a failure prints page numbers rather than a wall of booleans. */
const lockedPagesOf = (map: boolean[]): number[] => _.filter(_.range(map.length), page => map[page])

test.each(MFU_EMU_TAG_TYPES.map(tagType => ({ name: TagType[tagType], tagType })))('.mfuDumpToReadOnlyMap() marks only the UID pages of a blank TagType.$name', ({ tagType }) => {
  const body = ChameleonUltra.mfuGenBlankDump({ tagType })
  const actual = ChameleonUltra.mfuDumpToReadOnlyMap({ body, tagType })
  expect(actual).toHaveLength(MfuMaxPage.get(tagType) ?? 0)
  expect(lockedPagesOf(actual)).toEqual([0, 1, 2])
})

test.each([
  { name: 'nothing', lock: '0000', expected: [0, 1, 2] },
  { name: 'the Capability Container and two user pages', lock: '1800', expected: [0, 1, 2, 3, 4] },
  { name: 'the last page the static lock bytes reach', lock: '0080', expected: [0, 1, 2, 15] },
  { name: 'every page they reach', lock: 'f8ff', expected: [0, 1, 2, ..._.range(3, 16)] },
  // the three least significant bits freeze the lock bits rather than lock a page, so on their own they lock nothing
  { name: 'no page, when only the block-locking bits are set', lock: '0700', expected: [0, 1, 2] },
])('.mfuDumpToReadOnlyMap() reads static lock bytes locking $name', ({ lock, expected }) => {
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
  body.set(Buffer.from(lock, 'hex'), 0x02 * 4 + 2)
  expect(lockedPagesOf(ChameleonUltra.mfuDumpToReadOnlyMap({ body, tagType: TagType.NTAG_213 }))).toEqual(expected)
})

test.each([
  { name: 'NTAG_213', tagType: TagType.NTAG_213, dynLock: '05000000', expected: [16, 17, 20, 21] },
  { name: 'NTAG_213', tagType: TagType.NTAG_213, dynLock: '000f0000', expected: [..._.range(32, 40)] },
  { name: 'MF0_UL21', tagType: TagType.MF0_UL21, dynLock: '02000000', expected: [18, 19] },
  { name: 'NTAG_212', tagType: TagType.NTAG_212, dynLock: '00030000', expected: [..._.range(32, 36)] },
  // 16 pages to the bit, and the last bit runs past the last user page
  { name: 'NTAG_215', tagType: TagType.NTAG_215, dynLock: '01000000', expected: [..._.range(16, 32)] },
  { name: 'NTAG_215', tagType: TagType.NTAG_215, dynLock: '80000000', expected: [..._.range(128, 130)] },
  { name: 'NTAG_216', tagType: TagType.NTAG_216, dynLock: '00200000', expected: [..._.range(224, 226)] },
  // the third byte is the block-locking bits, which freeze the lock bits rather than lock a page
  { name: 'NTAG_213', tagType: TagType.NTAG_213, dynLock: '0000ff00', expected: [] },
])('.mfuDumpToReadOnlyMap() reads dynamic lock bytes $dynLock of TagType.$name', ({ tagType, dynLock, expected }) => {
  const body = ChameleonUltra.mfuGenBlankDump({ tagType })
  const dynLockPage = (MfuFirstCfgPageByTagType.get(tagType) ?? 0) - 1
  body.set(Buffer.from(dynLock, 'hex'), dynLockPage * 4)
  expect(lockedPagesOf(ChameleonUltra.mfuDumpToReadOnlyMap({ body, tagType }))).toEqual([0, 1, 2, ...expected])
})

test('.mfuDumpToReadOnlyMap() reads static and dynamic lock bytes together', () => {
  // arrange
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_UL21 })
  body.set(Buffer.from('1800', 'hex'), 0x02 * 4 + 2)
  body.set(Buffer.from('02000000', 'hex'), 0x24 * 4)

  // assert
  expect(lockedPagesOf(ChameleonUltra.mfuDumpToReadOnlyMap({ body, tagType: TagType.MF0_UL21 }))).toEqual([0, 1, 2, 3, 4, 18, 19])
})

test.each([
  { name: 'MF0_UL11', tagType: TagType.MF0_UL11 },
  { name: 'NTAG_210', tagType: TagType.NTAG_210 },
])('.mfuDumpToReadOnlyMap() of TagType.$name has no dynamic lock bytes to read', ({ tagType }) => {
  // arrange: their user memory ends at page 0x0F, so the static lock bytes already reach all of it
  expect(MfuDynLockPagesPerBitByTagType.get(tagType)).toBeUndefined()
  const body = ChameleonUltra.mfuGenBlankDump({ tagType })
  body.fill(0xFF, 0x10 * 4) // the configuration pages, which no lock bit governs

  // assert
  expect(lockedPagesOf(ChameleonUltra.mfuDumpToReadOnlyMap({ body, tagType }))).toEqual([0, 1, 2])
})

test('.mfuDumpToReadOnlyMap() reads the additional lock bytes of MIFARE Ultralight C', () => {
  // arrange: lock byte 2 locks pages 0x10 to 0x13 and 0x24 to 0x27; lock byte 3 locks AUTH0, AUTH1 and the key pages
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_ICU2 })
  body.set(Buffer.from('1800', 'hex'), 0x02 * 4 + 2)
  body.set(Buffer.from('82860000', 'hex'), 0x28 * 4)

  // assert
  expect(lockedPagesOf(ChameleonUltra.mfuDumpToReadOnlyMap({ body, tagType: TagType.MF0_ICU2 }))).toEqual([
    0, 1, 2, 3, 4,
    ..._.range(0x10, 0x14), ..._.range(0x24, 0x28),
    0x2A, 0x2B, ..._.range(0x2C, 0x30),
  ])
})

test('.mfuDumpToReadOnlyMap() reads the counter page of MIFARE Ultralight C', () => {
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_ICU2 })
  body.set(Buffer.from('00010000', 'hex'), 0x28 * 4)
  expect(lockedPagesOf(ChameleonUltra.mfuDumpToReadOnlyMap({ body, tagType: TagType.MF0_ICU2 }))).toEqual([0, 1, 2, 0x29])
})

test('.mfuDumpToReadOnlyMap() does not mutate the body it is given', () => {
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
  const before = body.toString('hex')
  ChameleonUltra.mfuDumpToReadOnlyMap({ body, tagType: TagType.NTAG_213 })
  expect(body.toString('hex')).toEqual(before)
})

test.each([
  { name: 'a tag type it cannot emulate', opts: { body: new Buffer(180), tagType: TagType.MIFARE_1024 }, expected: 'Invalid tagType' },
  { name: 'a body that is not the tag type\'s dump length', opts: { body: new Buffer(64), tagType: TagType.NTAG_213 }, expected: 'body must be a Buffer with length of 180.' },
])('.mfuDumpToReadOnlyMap() rejects $name', ({ opts, expected }) => {
  expect(() => ChameleonUltra.mfuDumpToReadOnlyMap(opts)).toThrow(expected)
})

/** The findings as `level code@0xPP` strings, so a failure prints what was found instead of a wall of objects. */
const findingsOf = (findings: MfuDumpFinding[]): string[] =>
  findings.map(finding => `${finding.level} ${finding.code}${_.isNil(finding.page) ? '' : `@0x${_.toUpper(finding.page.toString(16).padStart(2, '0'))}`}`)

test.each(MFU_EMU_TAG_TYPES.map(tagType => ({ name: TagType[tagType], tagType })))('.mfuDumpToFindings() finds nothing in a blank TagType.$name', ({ tagType }) => {
  const body = ChameleonUltra.mfuGenBlankDump({ tagType })
  expect(findingsOf(ChameleonUltra.mfuDumpToFindings({ body, tagType }))).toEqual([])
})

test('.mfuDumpToFindings() finds nothing in a blank dump whose tag type it was not told', () => {
  // arrange: 45 pages belongs to NTAG_213 alone, so the page count resolves it
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
  expect(findingsOf(ChameleonUltra.mfuDumpToFindings({ body }))).toEqual([])
})

test.each([
  { name: 'nothing at all', opts: {} },
  { name: 'a body that is not a Buffer', opts: { body: 'not a buffer' } },
  { name: 'a body of no pages', opts: { body: new Buffer(0), tagType: TagType.NTAG_213 } },
  { name: 'a body that is not whole pages', opts: { body: new Buffer(63), tagType: TagType.NTAG_213 } },
  { name: 'a body shorter than the UID pages', opts: { body: new Buffer(4) } },
  { name: 'a tag type it cannot emulate', opts: { body: new Buffer(180), tagType: TagType.MIFARE_1024 } },
  { name: 'a tag type that is not a tag type', opts: { body: new Buffer(180), tagType: 'NTAG_213' } },
  { name: 'a body of every byte set', opts: { body: new Buffer(180).fill(0xFF), tagType: TagType.NTAG_213 } },
  { name: 'a body of a page count no product has', opts: { body: new Buffer(84) } },
])('.mfuDumpToFindings() reports rather than throws on $name', ({ opts }) => {
  // @ts-expect-error every case here is one the type system already rejects
  const findings = ChameleonUltra.mfuDumpToFindings(opts)
  expect(findings.length).toBeGreaterThan(0)
  for (const finding of findings) expect(finding.message).toEqual(expect.any(String))
})

/** A dirty dump, built by editing a blank one of `tagType` — which is what every case below is: one edit, one finding. */
interface MfuFindingCase {
  /** The finding the case exists to provoke, which the test below asserts every code has a case for. */
  code: MfuDumpFindingCode
  /** Edits a blank dump into the case, returning what to check — the same body, or a different one where the case is about its length. */
  dirty: (body: Buffer) => Buffer
  expected: string[]
  name: string
  /** The tag type handed to the checker, which is what the case is about. */
  tagType?: TagType
  /** The tag type the blank dump is of, where that is deliberately not the one handed to the checker. */
  tagTypeOfBody?: TagType
}

const MFU_FINDING_CASES: MfuFindingCase[] = [
  {
    code: MfuDumpFindingCode.BODY_INVALID,
    dirty: body => body.subarray(0, 63),
    expected: ['error bodyInvalid'],
    name: 'a body that is not whole pages',
    tagType: TagType.NTAG_213,
  },
  {
    code: MfuDumpFindingCode.TAG_TYPE_INVALID,
    // the page count still resolves the product, so the rest of the report is of a clean NTAG_213
    dirty: body => body,
    expected: ['error tagTypeInvalid'],
    name: 'a tag type this device cannot emulate',
    tagType: TagType.MIFARE_1024,
    tagTypeOfBody: TagType.NTAG_213,
  },
  {
    code: MfuDumpFindingCode.PAGE_COUNT,
    dirty: body => body.subarray(0, 16),
    expected: ['error pageCount'],
    name: 'a dump shorter than the product it is said to be',
    tagType: TagType.NTAG_213,
  },
  {
    code: MfuDumpFindingCode.PAGE_COUNT,
    dirty: body => body.subarray(0, 21 * 4),
    expected: ['error pageCount'],
    name: 'a page count no emulable product has, with no tag type given',
  },
  {
    code: MfuDumpFindingCode.CHECK_BYTE,
    dirty: body => { body[0x03] ^= 0xFF; return body },
    expected: ['error checkByte@0x00'],
    name: 'BCC0 not matching the UID',
    tagType: TagType.NTAG_213,
  },
  {
    code: MfuDumpFindingCode.CHECK_BYTE,
    dirty: body => { body[0x08] ^= 0xFF; return body },
    expected: ['error checkByte@0x02'],
    name: 'BCC1 not matching the UID',
    tagType: TagType.NTAG_213,
  },
  {
    code: MfuDumpFindingCode.CC_MISMATCH,
    dirty: body => { body.set(MfuCcByTagType.get(TagType.NTAG_216) ?? new Buffer(), 0x03 * 4); return body },
    expected: ['warning ccMismatch@0x03'],
    name: 'a Capability Container declaring more memory than the product has',
    tagType: TagType.NTAG_213,
  },
  {
    code: MfuDumpFindingCode.LOCKED_PAGES,
    dirty: body => { body.set(Buffer.from('1800', 'hex'), 0x02 * 4 + 2); return body },
    expected: ['warning lockedPages@0x03'],
    name: 'static lock bytes locking pages',
    tagType: TagType.NTAG_213,
  },
  {
    code: MfuDumpFindingCode.LOCKED_PAGES,
    dirty: body => { body.set(Buffer.from('0500', 'hex'), 0x28 * 4); return body },
    expected: ['warning lockedPages@0x10'],
    name: 'dynamic lock bytes locking pages',
    tagType: TagType.NTAG_213,
  },
  {
    code: MfuDumpFindingCode.BLOCK_LOCK_SET,
    dirty: body => { body[0x02 * 4 + 2] = 0x07; return body },
    expected: ['warning blockLockSet@0x02'],
    name: 'the block-locking bits of the static lock bytes',
    tagType: TagType.NTAG_213,
  },
  {
    code: MfuDumpFindingCode.BLOCK_LOCK_SET,
    dirty: body => { body[0x28 * 4 + 2] = 0xFF; return body },
    expected: ['warning blockLockSet@0x28'],
    name: 'the block-locking bits of the dynamic lock bytes',
    tagType: TagType.NTAG_213,
  },
  {
    code: MfuDumpFindingCode.BLOCK_LOCK_SET,
    dirty: body => { body[0x28 * 4] = 0x11; return body },
    expected: ['warning blockLockSet@0x28'],
    name: 'the block-locking bits of the additional lock bytes of MIFARE Ultralight C',
    tagType: TagType.MF0_ICU2,
  },
  {
    code: MfuDumpFindingCode.AUTH0_PAST_LAST_PAGE,
    dirty: body => { body[0x29 * 4 + 3] = 0x2D; return body },
    expected: ['warning auth0PastLastPage@0x29'],
    name: 'an AUTH0 one page past the last page, which silently disables password protection',
    tagType: TagType.NTAG_213,
  },
  {
    code: MfuDumpFindingCode.AUTH0_PAST_LAST_PAGE,
    dirty: body => { body[0x2A * 4] = 0x31; return body },
    expected: ['warning auth0PastLastPage@0x2A'],
    name: 'an AUTH0 past the last page of a MIFARE Ultralight C',
    tagType: TagType.MF0_ICU2,
  },
  {
    code: MfuDumpFindingCode.ACCESS_RFUI_SET,
    dirty: body => { body[0x2A * 4] |= 0x20; return body },
    expected: ['error accessRfuiSet@0x2A'],
    name: 'the RFUI bit of the ACCESS byte',
    tagType: TagType.NTAG_213,
  },
  {
    code: MfuDumpFindingCode.AUTHLIM_SET,
    dirty: body => { body[0x2A * 4] |= 0x03; return body },
    expected: ['warning authlimSet@0x2A'],
    name: 'an AUTHLIM that lets the tag lock itself out',
    tagType: TagType.NTAG_213,
  },
  {
    code: MfuDumpFindingCode.CFGLCK_SET,
    dirty: body => { body[0x2A * 4] |= 0x40; return body },
    expected: ['warning cfglckSet@0x2A'],
    name: 'CFGLCK, which can never be cleared once written',
    tagType: TagType.NTAG_213,
  },
  {
    code: MfuDumpFindingCode.NFC_COUNTER_ABSENT,
    dirty: body => { body[0x11 * 4] |= 0x10; return body },
    expected: ['warning nfcCounterAbsent@0x11'],
    name: 'NFC_CNT_EN on a product with no NFC counter',
    tagType: TagType.NTAG_210,
  },
  {
    code: MfuDumpFindingCode.KEY_PAGE_ZERO,
    dirty: body => { body.fill(0, 0x2B * 4, 0x2C * 4); return body },
    expected: ['warning keyPageZero@0x2B'],
    name: 'a PWD page of the zeros a real tag answers with instead of its key',
    tagType: TagType.NTAG_213,
  },
  {
    code: MfuDumpFindingCode.KEY_PAGE_ZERO,
    dirty: body => { body.fill(0, 0x2C * 4); return body },
    expected: ['warning keyPageZero@0x2C'],
    name: 'the 3DES key pages of a MIFARE Ultralight C read back as zeros',
    tagType: TagType.MF0_ICU2,
  },
  {
    code: MfuDumpFindingCode.TAG_TYPE_UNRESOLVED,
    // 20 pages is MF0_UL11 and NTAG_210 alike, so a report with no tag type given looked at almost nothing
    dirty: body => body,
    expected: ['warning tagTypeUnresolved'],
    name: 'a page count two products share, with no tag type given',
    tagTypeOfBody: TagType.MF0_UL11,
  },
]

test.each(MFU_FINDING_CASES)('.mfuDumpToFindings() reports $name', ({ dirty, expected, tagType, tagTypeOfBody }) => {
  // arrange
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: tagTypeOfBody ?? tagType ?? TagType.NTAG_213 })

  // act
  const findings = ChameleonUltra.mfuDumpToFindings({ body: dirty(body) ?? body, tagType })

  // assert
  expect(findingsOf(findings)).toEqual(expected)
})

test('.mfuDumpToFindings() has a case above for every finding it can report', () => {
  expect(_.sortBy(_.uniq(_.map(MFU_FINDING_CASES, 'code')))).toEqual(_.sortBy(Object.values(MfuDumpFindingCode)))
})

test('.mfuDumpToFindings() reports both an error and a warning at once, in page order', () => {
  // arrange
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
  body[0x03] ^= 0xFF // BCC0, page 0x00
  body[0x2A * 4] |= 0x40 // CFGLCK, page 0x2A

  // assert
  expect(findingsOf(ChameleonUltra.mfuDumpToFindings({ body, tagType: TagType.NTAG_213 }))).toEqual([
    'error checkByte@0x00',
    'warning cfglckSet@0x2A',
  ])
})

test('.mfuDumpToFindings() looks at nothing product-specific when a page count belongs to two products', () => {
  // arrange: 20 pages is MF0_UL11 and NTAG_210 alike, so nothing decides which of them CFGLCK would be read against
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_UL11 })
  body[0x11 * 4] |= 0x40 // CFGLCK

  // assert: an unresolved tag type is said so rather than passed off as a clean dump
  expect(findingsOf(ChameleonUltra.mfuDumpToFindings({ body }))).toEqual(['warning tagTypeUnresolved'])
  expect(findingsOf(ChameleonUltra.mfuDumpToFindings({ body, tagType: TagType.MF0_UL11 }))).toEqual(['warning cfglckSet@0x11'])
})

test.each(MFU_TAG_TYPES_WITH_CFG.map(tagType => ({ name: TagType[tagType], tagType })))('.mfuDumpToFindings() reads the AUTH0 of TagType.$name that says protection is off on purpose', ({ tagType }) => {
  // arrange: 0xFF is the delivery value, and every page below the last one is a page it is legitimate to protect from
  const body = ChameleonUltra.mfuGenBlankDump({ tagType })
  const firstCfgPage = MfuFirstCfgPageByTagType.get(tagType) ?? 0
  expect(body[firstCfgPage * 4 + 3]).toEqual(0xFF)

  // assert
  expect(findingsOf(ChameleonUltra.mfuDumpToFindings({ body, tagType }))).toEqual([])
  body[firstCfgPage * 4 + 3] = (MfuMaxPage.get(tagType) ?? 0) - 1
  expect(findingsOf(ChameleonUltra.mfuDumpToFindings({ body, tagType }))).toEqual([])
})

test('.mfuDumpToFindings() does not report a Capability Container the product has no opinion about', () => {
  // arrange: a MIFARE Ultralight ships page 3 as a blank OTP area, and an NTAG that was wiped reads the same
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
  body.fill(0, 0x03 * 4, 0x04 * 4)
  expect(findingsOf(ChameleonUltra.mfuDumpToFindings({ body, tagType: TagType.NTAG_213 }))).toEqual([])

  // and the OTP area of an Ultralight is user data, whatever is written there
  const ul11 = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_UL11 })
  ul11.set(Buffer.from('12345678', 'hex'), 0x03 * 4)
  expect(findingsOf(ChameleonUltra.mfuDumpToFindings({ body: ul11, tagType: TagType.MF0_UL11 }))).toEqual([])
})

test('.mfuDumpToFindings() does not report the NFC counter of a product that has one', () => {
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
  expect(MfuTagFeatureByTagType.get(TagType.NTAG_213)?.counterAddrs).toEqual([2])
  body[0x2A * 4] |= 0x10 // NFC_CNT_EN
  expect(findingsOf(ChameleonUltra.mfuDumpToFindings({ body, tagType: TagType.NTAG_213 }))).toEqual([])
})

test('.mfuDumpToFindings() reports NFC_CNT_EN on a product whose only counters are the one-way ones', () => {
  // arrange: MIFARE Ultralight EV1 has three counters, but they are the ones INCR_CNT steps by hand rather than an NFC counter,
  // so the tag-feature table's counter addresses are not what decides this
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_UL11 })
  expect(MfuTagFeatureByTagType.get(TagType.MF0_UL11)?.counterAddrs).toEqual([0, 1, 2])
  body[0x11 * 4] |= 0x10 // NFC_CNT_EN

  // assert
  expect(findingsOf(ChameleonUltra.mfuDumpToFindings({ body, tagType: TagType.MF0_UL11 }))).toEqual(['warning nfcCounterAbsent@0x11'])
})

test('.mfuDumpToFindings() reports each shape of lock bytes that locks a page separately', () => {
  // arrange: the static lock bytes lock pages 3 and 4, and the dynamic lock bytes pages 18 and 19
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_UL21 })
  body.set(Buffer.from('1800', 'hex'), 0x02 * 4 + 2)
  body.set(Buffer.from('02000000', 'hex'), 0x24 * 4)

  // act
  const findings = ChameleonUltra.mfuDumpToFindings({ body, tagType: TagType.MF0_UL21 })

  // assert
  expect(findingsOf(findings)).toEqual(['warning lockedPages@0x03', 'warning lockedPages@0x12'])
  expect(findings[0].message).toContain('static lock bytes')
  expect(findings[1].message).toContain('dynamic lock bytes')
})

test('.mfuDumpToFindings() does not mutate the body it is given', () => {
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
  body.fill(0xFF, 0x29 * 4) // a configuration block of every bit set, so every check has something to read
  const before = body.toString('hex')
  ChameleonUltra.mfuDumpToFindings({ body, tagType: TagType.NTAG_213 })
  expect(body.toString('hex')).toEqual(before)
})

/** A write plan as `0xPP=HEX` strings in page order, so a failure prints the pages and their bytes instead of a wall of objects. */
const writePlanOf = (plan: MfuWritePlan): string[] =>
  plan.pages.map(({ data, page }) => `0x${_.toUpper(page.toString(16).padStart(2, '0'))}=${_.toUpper(data.toString('hex'))}`)

/** The skips of a write plan as `code@0xPP` strings, for the same reason. */
const writePlanSkipsOf = (plan: MfuWritePlan): string[] =>
  plan.skipped.map(skip => `${skip.code}${_.isNil(skip.page) ? '' : `@0x${_.toUpper(skip.page.toString(16).padStart(2, '0'))}`}`)

/**
 * A dump whose every page holds its own page number, so the bytes planned for a page can only have come from that page.
 * Page 2 is left as the blank dump had it, since every case below says what it expects there itself.
 */
const mfuNumberedDump = (tagType: TagType): Buffer => {
  const body = ChameleonUltra.mfuGenBlankDump({ tagType })
  for (let page = 0; page * 4 < body.length; page++) {
    if (page !== 0x02) body.writeUInt32BE(0xA0000000 + page, page * 4)
  }
  return body
}

/** What each of the three groups covers on one product, page 2 excluded — it belongs to two of them at once, so every case asserts it separately. */
interface MfuWriteGroupCase {
  /** The configuration pages: the four-page block, or Ultralight C's `AUTH0`, `AUTH1` and key pages. */
  cfg: number[]
  name: string
  /** The one-way pages other than page 2: page 3, and whichever shape of lock bytes sits above the static ones. */
  oneWay: number[]
  tagType: TagType
  /** Ordinary user memory: every page in no group at all, which is what a write touches by default. */
  user: number[]
}

const MFU_WRITE_GROUP_CASES: MfuWriteGroupCase[] = [
  // the original MIFARE Ultralight: no configuration pages, and its user memory ends where the static lock bytes already reach
  { cfg: [], name: 'MF0_ICU1', oneWay: [0x03], tagType: TagType.MF0_ICU1, user: _.range(0x04, 0x10) },
  // MIFARE Ultralight C: additional lock bytes and a one-way counter of its own, and AUTH0, AUTH1 and the key pages for a configuration
  { cfg: _.range(0x2A, 0x30), name: 'MF0_ICU2', oneWay: [0x03, 0x28, 0x29], tagType: TagType.MF0_ICU2, user: _.range(0x04, 0x28) },
  // MIFARE Ultralight EV1 48 bytes: configuration pages, but no dynamic lock bytes for them to sit above
  { cfg: _.range(0x10, 0x14), name: 'MF0_UL11', oneWay: [0x03], tagType: TagType.MF0_UL11, user: _.range(0x04, 0x10) },
  // NTAG213: dynamic lock bytes in the page below the configuration pages
  { cfg: _.range(0x29, 0x2D), name: 'NTAG_213', oneWay: [0x03, 0x28], tagType: TagType.NTAG_213, user: _.range(0x04, 0x28) },
  // NTAG215: the same shape with everything 0x5A pages further up, so a hardcoded offset would show here
  { cfg: _.range(0x83, 0x87), name: 'NTAG_215', oneWay: [0x03, 0x82], tagType: TagType.NTAG_215, user: _.range(0x04, 0x82) },
]

/** Every combination of the three group selections. */
const MFU_WRITE_SELECTIONS = _.flatMap([false, true], uidPages =>
  _.flatMap([false, true], oneWayPages =>
    _.map([false, true], cfgPages => ({ cfgPages, oneWayPages, uidPages }))))

test.each(_.flatMap(MFU_WRITE_GROUP_CASES, groups =>
  MFU_WRITE_SELECTIONS.map(selection => ({ ...selection, groups, name: groups.name, selection }))),
)('.mfuDumpToWritePlan() of TagType.$name plans uidPages=$uidPages oneWayPages=$oneWayPages cfgPages=$cfgPages', ({ groups, selection }) => {
  // arrange: a read-back is always supplied, so which pages are planned is decided by the selections alone
  const body = mfuNumberedDump(groups.tagType)
  const tagPage2 = Buffer.from('99778899', 'hex')

  // act
  const plan = ChameleonUltra.mfuDumpToWritePlan({ ...selection, body, tagPage2, tagType: groups.tagType })

  // assert: ordinary user memory always, and each group only where it was selected
  expect(plan.pages.map(({ page }) => page)).toEqual(_.sortBy(_.concat(
    selection.uidPages ? [0x00, 0x01] : [],
    selection.uidPages || selection.oneWayPages ? [0x02] : [],
    selection.oneWayPages ? groups.oneWay : [],
    selection.cfgPages ? groups.cfg : [],
    groups.user,
  )))
  // a group the product has no pages for is said out loud rather than silently doing nothing
  expect(writePlanSkipsOf(plan)).toEqual(selection.cfgPages && groups.cfg.length === 0 ? ['groupAbsent'] : [])
  // every page but 2 carries that page of the dump, unchanged
  expect(_.reject(writePlanOf(plan), row => row.startsWith('0x02='))).toEqual(
    _.reject(plan.pages, { page: 0x02 }).map(({ page }) => `0x${_.toUpper(page.toString(16).padStart(2, '0'))}=${_.toUpper(body.subarray(page * 4, page * 4 + 4).toString('hex'))}`))
})

test.each(MFU_WRITE_GROUP_CASES)('.mfuDumpToWritePlan() of TagType.$name plans only ordinary user memory with no group selected', ({ tagType, user }) => {
  const body = mfuNumberedDump(tagType)
  const plan = ChameleonUltra.mfuDumpToWritePlan({ body, tagType })
  expect(plan.pages.map(({ page }) => page)).toEqual(user)
  expect(plan.skipped).toEqual([])
})

test.each([
  // the dump has 0x00 and 0x11 for the check byte and the internal byte, and 0x22 0x33 for the static lock bytes;
  // the tag has 0x99 and 0x77 for the first two, and 0x88 0xAA for the lock bytes
  { expected: ['0x02=00112233'], name: 'the dump\'s own page 2 when both groups are selected', oneWayPages: true, uidPages: true },
  { expected: ['0x02=001188AA'], name: 'the tag\'s lock bytes when only the UID group is selected', oneWayPages: false, uidPages: true },
  { expected: ['0x02=99772233'], name: 'the tag\'s check byte and internal byte when only the one-way group is selected', oneWayPages: true, uidPages: false },
  { expected: [], name: 'no page 2 at all when neither group is selected', oneWayPages: false, uidPages: false },
])('.mfuDumpToWritePlan() writes $name', ({ expected, oneWayPages, uidPages }) => {
  // arrange
  const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
  body.set(Buffer.from('00112233', 'hex'), 0x02 * 4)
  const tagPage2 = Buffer.from('997788AA', 'hex')

  // act
  const plan = ChameleonUltra.mfuDumpToWritePlan({ body, oneWayPages, tagPage2, tagType: TagType.NTAG_213, uidPages })

  // assert
  expect(_.filter(writePlanOf(plan), row => row.startsWith('0x02='))).toEqual(expected)
  expect(plan.skipped).toEqual([])
})

test.each([
  { name: 'only the UID group is selected', oneWayPages: false, uidPages: true },
  { name: 'only the one-way group is selected', oneWayPages: true, uidPages: false },
])('.mfuDumpToWritePlan() plans no page 2 when $name and no read-back was supplied', ({ oneWayPages, uidPages }) => {
  // arrange
  const body = mfuNumberedDump(TagType.NTAG_213)

  // act
  const plan = ChameleonUltra.mfuDumpToWritePlan({ body, oneWayPages, tagType: TagType.NTAG_213, uidPages })

  // assert: never a guessed page 2, and the reason is reported rather than thrown
  expect(_.filter(plan.pages, { page: 0x02 })).toEqual([])
  expect(writePlanSkipsOf(plan)).toEqual(['page2NoReadBack@0x02'])
  expect(plan.skipped[0].message).toEqual(expect.any(String))
})

test('.mfuDumpToWritePlan() plans no page 2 when the read-back is not one whole page', () => {
  const body = mfuNumberedDump(TagType.NTAG_213)
  const plan = ChameleonUltra.mfuDumpToWritePlan({ body, tagPage2: Buffer.from('0011', 'hex'), tagType: TagType.NTAG_213, uidPages: true })
  expect(_.filter(plan.pages, { page: 0x02 })).toEqual([])
  expect(writePlanSkipsOf(plan)).toEqual(['page2NoReadBack@0x02'])
})

test('.mfuDumpToWritePlan() says so when a selected group is one the product has no pages for', () => {
  // arrange: the original MIFARE Ultralight has no configuration pages at all
  const body = mfuNumberedDump(TagType.MF0_ICU1)

  // act
  const plan = ChameleonUltra.mfuDumpToWritePlan({ body, cfgPages: true, tagType: TagType.MF0_ICU1 })

  // assert: the rest of the plan stands, and the group that did nothing says so
  expect(plan.pages.map(({ page }) => page)).toEqual(_.range(0x04, 0x10))
  expect(writePlanSkipsOf(plan)).toEqual(['groupAbsent'])
  expect(plan.skipped[0].message).toContain('configuration pages')
})

test('.mfuDumpToWritePlan() keeps the one-way counter of MIFARE Ultralight C out of an unselected write', () => {
  // arrange: page 0x29 is memory-mapped where every other product's counters are not, and a write adds to it rather than sets it
  const body = mfuNumberedDump(TagType.MF0_ICU2)

  // assert: never written by default, and only ever under the one-way group
  expect(_.filter(ChameleonUltra.mfuDumpToWritePlan({ body, tagType: TagType.MF0_ICU2 }).pages, { page: 0x29 })).toEqual([])
  expect(_.filter(ChameleonUltra.mfuDumpToWritePlan({ body, cfgPages: true, tagType: TagType.MF0_ICU2 }).pages, { page: 0x29 })).toEqual([])
  expect(_.filter(ChameleonUltra.mfuDumpToWritePlan({ body, oneWayPages: true, tagPage2: new Buffer(4), tagType: TagType.MF0_ICU2 }).pages, { page: 0x29 })).toHaveLength(1)
})

test('.mfuDumpToWritePlan() needs no read-back for a page 2 both groups selected', () => {
  const body = mfuNumberedDump(TagType.NTAG_213)
  body.set(Buffer.from('00112233', 'hex'), 0x02 * 4)
  const plan = ChameleonUltra.mfuDumpToWritePlan({ body, oneWayPages: true, tagType: TagType.NTAG_213, uidPages: true })
  expect(_.filter(writePlanOf(plan), row => row.startsWith('0x02='))).toEqual(['0x02=00112233'])
  expect(plan.skipped).toEqual([])
})

test.each([
  { name: 'nothing at all', opts: {} },
  { name: 'a body that is not a Buffer', opts: { body: 'not a buffer', tagType: TagType.NTAG_213 } },
  { name: 'a body that is not the tag type\'s dump length', opts: { body: new Buffer(64), tagType: TagType.NTAG_213 } },
  { name: 'a tag type it cannot emulate', opts: { body: new Buffer(180), tagType: TagType.MIFARE_1024 } },
  { name: 'a tag type that is not a tag type', opts: { body: new Buffer(180), tagType: 'NTAG_213' } },
])('.mfuDumpToWritePlan() reports rather than throws on $name', ({ opts }) => {
  // @ts-expect-error every case here is one the type system already rejects
  const plan = ChameleonUltra.mfuDumpToWritePlan({ ...opts, cfgPages: true, oneWayPages: true, uidPages: true })
  expect(plan.pages).toEqual([])
  expect(plan.skipped.length).toBeGreaterThan(0)
  for (const skip of plan.skipped) expect(skip.message).toEqual(expect.any(String))
})

test('.mfuDumpToWritePlan() does not mutate what it is given', () => {
  // arrange
  const body = mfuNumberedDump(TagType.NTAG_213)
  const tagPage2 = Buffer.from('997788AA', 'hex')
  const before = [body.toString('hex'), tagPage2.toString('hex')]

  // act: every page of the dump is planned, and page 2 is composed from both sides
  const plan = ChameleonUltra.mfuDumpToWritePlan({ body, cfgPages: true, oneWayPages: true, tagPage2, tagType: TagType.NTAG_213, uidPages: true })
  for (const { data } of plan.pages) data.fill(0xFF)

  // assert: not even writing over the plan reaches back into either buffer
  expect([body.toString('hex'), tagPage2.toString('hex')]).toEqual(before)
})
