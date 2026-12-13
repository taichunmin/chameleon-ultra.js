import { Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import {
  beforeEach,
  describe,
  expect,
  test,
} from 'vitest'
import { ChameleonUltra } from '../ChameleonUltra'
import {
  DarksideStatus,
  Mf1EmuWriteMode,
  Mf1KeyType,
  Mf1PrngType,
  Mf1VblockOperator,
  TagType,
} from '../enums'
import BufferMockAdapter from '../plugin/BufferMockAdapter'
import { testDecodersRejectInput } from '../testHelper'
import { Mf1AcquireStaticNestedRes, Mf1CheckKeysOfSectorsRes, Mf1DarksideRes, Mf1DetectionLog, Mf1EmuSettings, Mf1NestedRes, Mf1NtDistanceRes } from './Mf1'

describe('ChameleonUltra with BufferMockAdapter', () => {
  let ultra: ChameleonUltra
  let adapter: BufferMockAdapter

  beforeEach(async () => {
    ultra = new ChameleonUltra()
    adapter = new BufferMockAdapter()
    ultra.readDefaultTimeout = 100 // 100ms
    await ultra.use(adapter)
  })

  test('#cmdMf1AcquireStaticEncryptedNested()', async () => {
    // arrange: assureDeviceMode(READER) sends a change-mode cmd first, then cmd 2014.
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // change-mode resp
    // cmd 2014 resp: uid(4) + 1 sector (14 bytes): keyA[nt_first_half 1234 | par 0a | nt_enc aabbccdd], keyB[5678 | 05 | 11223344]
    adapter.send.push(Buffer.from('11ef 07de 0068 0012 a1 01020304 1234 0a aabbccdd 5678 05 11223344 1b', 'hex'))

    // act
    const actual = await ultra.cmdMf1AcquireStaticEncryptedNested({ startSector: 0, maxSectors: 1 })

    // assert
    expect(actual.uid).toEqual(0x01020304)
    expect(actual.atks).toEqual([
      { sector: 0, keyType: Mf1KeyType.KEY_A, ntFirstHalf: 0x1234, ntEnc: 0xAABBCCDD, par: 0x0A },
      { sector: 0, keyType: Mf1KeyType.KEY_B, ntFirstHalf: 0x5678, ntEnc: 0x11223344, par: 0x05 },
    ])
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // change to READER mode
      Buffer.from('11ef 07de 0000 0008 13 a396efa4e24f 01 00 02', 'hex'), // key, maxSectors=01, startSector=00
    ])
  })

  test('#cmdMf1AcquireStaticEncryptedNested() rejects on a non-FM11RF08S card', async () => {
    // arrange: real frame captured from a standard MIFARE Classic 1K (no FUDAN backdoor).
    // The backdoor auth fails, so the firmware replies with status MF_ERR_AUTH (0x06).
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // change-mode resp
    adapter.send.push(Buffer.from('11ef 07de 0006 0004 11 00000000 00', 'hex')) // status 0x06

    // act + assert
    await expect(ultra.cmdMf1AcquireStaticEncryptedNested({ startSector: 0, maxSectors: 1 }))
      .rejects.toThrow('HF tag auth failed')
  })

  test('#mf1IsStaticEncryptedNestedSupported() true when nonces are static', async () => {
    // arrange: change-mode once, then two identical acquisitions (static nonce)
    const frame = '11ef 07de 0068 0012 a1 01020304 1234 0a aabbccdd 5678 05 11223344 1b'
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // change-mode resp
    adapter.send.push(Buffer.from(frame, 'hex'))
    adapter.send.push(Buffer.from(frame, 'hex'))

    // act
    const actual = await ultra.mf1IsStaticEncryptedNestedSupported({ rounds: 2 })

    // assert: first backdoor key authenticated, nonces matched, and the acquisition is returned
    expect(actual.supported).toEqual(true)
    expect(actual.key).toEqual(Buffer.from('A396EFA4E24F', 'hex'))
    expect(actual.res?.uid).toEqual(0x01020304)
    expect(actual.res?.atks).toHaveLength(2)
  })

  test('#mf1IsStaticEncryptedNestedSupported() false when nonces vary', async () => {
    // arrange: two acquisitions whose ntFirstHalf differs (1234 vs 9999) => not static
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // change-mode resp
    adapter.send.push(Buffer.from('11ef 07de 0068 0012 a1 01020304 1234 0a aabbccdd 5678 05 11223344 1b', 'hex'))
    adapter.send.push(Buffer.from('11ef 07de 0068 0012 a1 01020304 9999 0a aabbccdd 5678 05 11223344 2f', 'hex'))

    // act
    const actual = await ultra.mf1IsStaticEncryptedNestedSupported({ rounds: 2 })

    // assert: a backdoor key worked but the card is not vulnerable
    expect(actual.supported).toEqual(false)
    expect(actual.key).toEqual(Buffer.from('A396EFA4E24F', 'hex'))
  })

  test('#mf1IsStaticEncryptedNestedSupported() false when no backdoor key authenticates', async () => {
    // arrange: change-mode once, then every backdoor key fails with MF_ERR_AUTH (0x06)
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // change-mode resp
    for (let i = 0; i < 3; i++) adapter.send.push(Buffer.from('11ef 07de 0006 0004 11 00000000 00', 'hex'))

    // act
    const actual = await ultra.mf1IsStaticEncryptedNestedSupported({ rounds: 2 })

    // assert
    expect(actual.supported).toEqual(false)
    expect(actual.key).toBeUndefined()
  })

  test('#mf1IsStaticEncryptedNestedSupported() propagates a non-auth error', async () => {
    // arrange: the probe hits a non-MF_ERR_AUTH failure (HF tag not found, 0x01)
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // change-mode resp
    adapter.send.push(Buffer.from('11ef 07de 0001 0000 1a 00', 'hex')) // status 0x01

    // act + assert: it must not be swallowed as "key rejected"
    await expect(ultra.mf1IsStaticEncryptedNestedSupported({ rounds: 2 }))
      .rejects.toThrow('HF tag not found')
  })

  test('#mf1IsStaticEncryptedNestedSupported() false when the sector range is not fully acquired', async () => {
    // arrange: a backdoor key authenticates but the device returns a uid-only payload (no sectors)
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // change-mode resp
    adapter.send.push(Buffer.from('11ef 07de 0068 0004 af 01020304 f6', 'hex')) // uid only, atks empty

    // act
    const actual = await ultra.mf1IsStaticEncryptedNestedSupported({ rounds: 2 })

    // assert: incomplete acquisition is not treated as a static nonce
    expect(actual.supported).toEqual(false)
    expect(actual.key).toEqual(Buffer.from('A396EFA4E24F', 'hex'))
  })

  test('#mf1IsStaticEncryptedNestedSupported() false when the card changes mid-probe', async () => {
    // arrange: identical nonce records but a different uid on the second acquisition
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // change-mode resp
    adapter.send.push(Buffer.from('11ef 07de 0068 0012 a1 01020304 1234 0a aabbccdd 5678 05 11223344 1b', 'hex'))
    adapter.send.push(Buffer.from('11ef 07de 0068 0012 a1 05060708 1234 0a aabbccdd 5678 05 11223344 0b', 'hex'))

    // act
    const actual = await ultra.mf1IsStaticEncryptedNestedSupported({ rounds: 2 })

    // assert: a changed uid breaks the static-nonce signature
    expect(actual.supported).toEqual(false)
    expect(actual.key).toEqual(Buffer.from('A396EFA4E24F', 'hex'))
  })

  test('#cmdMf1AcquireDarkside()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d4 0000 0021 04 00d3efed0c5499e1c00000000000000000070b0d0a060e0f090000000000000000 62', 'hex'))

    // act
    const actual = await ultra.cmdMf1AcquireDarkside(0, Mf1KeyType.KEY_A, true)

    // assert
    expect(actual).toMatchObject({
      ar: Buffer.from('00000000', 'hex'),
      ks: Buffer.from('070b0d0a060e0f09', 'hex'),
      nr: Buffer.from('00000000', 'hex'),
      nt: Buffer.from('5499e1c0', 'hex'),
      par: Buffer.from('0000000000000000', 'hex'),
      status: DarksideStatus.OK,
      uid: Buffer.from('d3efed0c', 'hex'),
    })
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d4 0000 0004 21 6000011e 81', 'hex'),
    ])
  })

  test('#cmdMf1AcquireNested()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d6 0000 0012 11 502e7c41d1b90dab0561d34ecbcd6cef0207 00', 'hex'))

    // act
    const actual = await ultra.cmdMf1AcquireNested(
      { block: 0, keyType: Mf1KeyType.KEY_A, key: Buffer.from('FFFFFFFFFFFF', 'hex') },
      { block: 4, keyType: Mf1KeyType.KEY_A },
    )

    // assert
    expect(actual).toMatchObject([
      { nt1: 0x502E7C41, nt2: 0xD1B90DAB, par: 5 },
      { nt1: 0x61D34ECB, nt2: 0xCD6CEF02, par: 7 },
    ])
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d6 0000 000a 19 6000ffffffffffff6004 42', 'hex'),
    ])
  })

  test('#cmdMf1AcquireStaticNested()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d3 0000 0014 12 b908a16d012001458190197501200145cdd400f3 30', 'hex'))

    // act
    const actual = await ultra.cmdMf1AcquireStaticNested(
      { block: 0, keyType: Mf1KeyType.KEY_A, key: Buffer.from('FFFFFFFFFFFF', 'hex') },
      { block: 4, keyType: Mf1KeyType.KEY_A },
    )

    // assert
    expect(actual).toMatchObject({
      uid: Buffer.from('b908a16d', 'hex'),
      atks: [
        { nt1: Buffer.from('01200145', 'hex'), nt2: Buffer.from('81901975', 'hex') },
        { nt1: Buffer.from('01200145', 'hex'), nt2: Buffer.from('cdd400f3', 'hex') },
      ],
    })
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d3 0000 000a 1c 6000ffffffffffff6004 42', 'hex'),
    ])
  })

  test('#cmdMf1CheckBlockKey()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d7 0000 0000 22 00', 'hex'))

    // act
    const actual = await ultra.cmdMf1CheckBlockKey({
      block: 0,
      key: Buffer.from('FFFFFFFFFFFF', 'hex'),
      keyType: Mf1KeyType.KEY_A,
    })

    // assert
    expect(actual).toEqual(true)
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d7 0000 0008 1a 6000ffffffffffff a6', 'hex'),
    ])
  })

  test('#cmdMf1EmuReadBlock()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fa8 0068 0010 d1 deadbeef220804000177a2cc35afa51d 0e', 'hex'))

    // act
    const actual = await ultra.cmdMf1EmuReadBlock(0)

    // assert
    expect(actual).toEqual(Buffer.from('deadbeef220804000177a2cc35afa51d', 'hex'))
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fa8 0000 0002 47 0001 ff', 'hex')])
  })

  test('#cmdMf1EmuWriteBlock()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fa0 0068 0000 e9 00', 'hex'))

    // act
    await ultra.cmdMf1EmuWriteBlock(1, Buffer.from('000102030405060708090a0b0c0d0e0f', 'hex'))

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fa0 0000 0011 40 01000102030405060708090a0b0c0d0e0f 87', 'hex')])
  })

  test('#cmdMf1GetAntiCollMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fae 0068 0001 da 00 00', 'hex'))

    // act
    const actual = await ultra.cmdMf1GetAntiCollMode()

    // assert
    expect(actual).toEqual(false)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fae 0000 0000 43 00', 'hex')])
  })

  test('#cmdMf1GetDetectionCount()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fa5 0068 0004 e0 00000003 fd', 'hex'))

    // act
    const actual = await ultra.cmdMf1GetDetectionCount()

    // assert
    expect(actual).toEqual(3)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fa5 0000 0000 4c 00', 'hex')])
  })

  test('#cmdMf1GetDetectionEnable()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fa7 0068 0001 e1 01 ff', 'hex'))

    // act
    const actual = await ultra.cmdMf1GetDetectionEnable()

    // assert
    expect(actual).toEqual(true)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fa7 0000 0000 4a 00', 'hex')])
  })

  test('#cmdMf1GetDetectionLogs()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fa6 0068 0036 ad 03fcb908a16d6bc182304954057b639985b903fcb908a16d47129bc3a78799187711be4e03fcb908a16d5ffb408aac7fd168fd7eb758 25', 'hex'))

    // act
    const actual = await ultra.cmdMf1GetDetectionLogs(0)

    // assert
    expect(actual).toEqual([
      {
        block: 3,
        isKeyB: false,
        isNested: false,
        ar: Buffer.from('639985b9', 'hex'),
        nr: Buffer.from('4954057b', 'hex'),
        nt: Buffer.from('6bc18230', 'hex'),
        uid: Buffer.from('b908a16d', 'hex'),
      },
      {
        block: 3,
        isKeyB: false,
        isNested: false,
        ar: Buffer.from('7711be4e', 'hex'),
        nr: Buffer.from('a7879918', 'hex'),
        nt: Buffer.from('47129bc3', 'hex'),
        uid: Buffer.from('b908a16d', 'hex'),
      },
      {
        block: 3,
        isKeyB: false,
        isNested: false,
        ar: Buffer.from('fd7eb758', 'hex'),
        nr: Buffer.from('ac7fd168', 'hex'),
        nt: Buffer.from('5ffb408a', 'hex'),
        uid: Buffer.from('b908a16d', 'hex'),
      },
    ])
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fa6 0000 0004 47 00000000 00', 'hex')])
  })

  test('#cmdMf1GetEmuSettings()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fa9 0068 0005 db 0100000000 ff', 'hex'))

    // act
    const actual = await ultra.cmdMf1GetEmuSettings()

    // assert
    expect(actual).toMatchObject({
      antiColl: false,
      detection: true,
      gen1a: false,
      gen2: false,
      write: 0,
    })
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fa9 0000 0000 48 00', 'hex')])
  })

  test('#cmdMf1GetGen1aMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0faa 0068 0001 de 00 00', 'hex'))

    // act
    const actual = await ultra.cmdMf1GetGen1aMode()

    // assert
    expect(actual).toEqual(false)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0faa 0000 0000 47 00', 'hex')])
  })

  test('#cmdMf1GetGen2Mode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fac 0068 0001 dc 00 00', 'hex'))

    // act
    const actual = await ultra.cmdMf1GetGen2Mode()

    // assert
    expect(actual).toEqual(false)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fac 0000 0000 45 00', 'hex')])
  })

  test('#cmdMf1GetFieldOffDoReset()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fc7 0068 0001 c1 01 ff', 'hex'))

    // act
    const actual = await ultra.cmdMf1GetFieldOffDoReset()

    // assert
    expect(actual).toEqual(true)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fc7 0000 0000 2a 00', 'hex')])
  })

  test('#cmdMf1GetPrngType()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fc8 0068 0001 c0 01 ff', 'hex'))

    // act
    const actual = await ultra.cmdMf1GetPrngType()

    // assert
    expect(actual).toEqual(Mf1PrngType.WEAK)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fc8 0000 0000 29 00', 'hex')])
  })

  test('#cmdMf1GetWriteMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fb0 0068 0001 d8 00 00', 'hex'))

    // act
    const actual = await ultra.cmdMf1GetWriteMode()

    // assert
    expect(actual).toEqual(0)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fb0 0000 0000 41 00', 'hex')])
  })

  test('#cmdMf1IsSupport()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d1 0000 0000 28 00', 'hex'))

    // act
    const actual = await ultra.cmdMf1IsSupport()

    // assert
    expect(actual).toEqual(true)
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d1 0000 0000 28 00', 'hex'),
    ])
  })

  test('#cmdMf1ReadBlock()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d8 0000 0010 11 877209e11d0804000392abdef258ec90 10', 'hex'))

    // act
    const actual = await ultra.cmdMf1ReadBlock({
      block: 0,
      key: Buffer.from('FFFFFFFFFFFF', 'hex'),
      keyType: Mf1KeyType.KEY_A,
    })

    // assert
    expect(actual).toEqual(Buffer.from('877209e11d0804000392abdef258ec90', 'hex'))
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d8 0000 0008 19 6000ffffffffffff a6', 'hex'),
    ])
  })

  test('#cmdMf1SetAntiCollMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0faf 0068 0000 da 00', 'hex'))

    // act
    await ultra.cmdMf1SetAntiCollMode(false)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0faf 0000 0001 41 00 00', 'hex')])
  })

  test('#cmdMf1SetDetectionEnable()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fa4 0068 0000 e5 00', 'hex'))

    // act
    await ultra.cmdMf1SetDetectionEnable(true)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fa4 0000 0001 4c 01 ff', 'hex')])
  })

  test('#cmdMf1SetGen1aMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fab 0068 0000 de 00', 'hex'))

    // act
    await ultra.cmdMf1SetGen1aMode(false)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fab 0000 0001 45 00 00', 'hex')])
  })

  test('#cmdMf1SetGen2Mode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fad 0068 0000 dc 00', 'hex'))

    // act
    await ultra.cmdMf1SetGen2Mode(false)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fad 0000 0001 43 00 00', 'hex')])
  })

  test('#cmdMf1SetFieldOffDoReset()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fc6 0068 0000 c3 00', 'hex'))

    // act
    await ultra.cmdMf1SetFieldOffDoReset(true)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fc6 0000 0001 2a 01 ff', 'hex')])
  })

  test('#cmdMf1SetPrngType()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fc9 0068 0001 bf 02 fe', 'hex'))

    // act
    await ultra.cmdMf1SetPrngType(Mf1PrngType.HARD)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fc9 0000 0001 27 02 fe', 'hex')])
  })

  test('#cmdMf1SetPrngType() with invalid value', async () => {
    await expect(ultra.cmdMf1SetPrngType(3 as any)).rejects.toThrow(TypeError)
    expect(adapter.recv).toEqual([])
  })

  test('#cmdMf1SetWriteMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fb1 0068 0000 d8 00', 'hex'))

    // act
    await ultra.cmdMf1SetWriteMode(Mf1EmuWriteMode.NORMAL)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fb1 0000 0001 3f 00 00', 'hex')])
  })

  test('#cmdMf1TestNtDistance()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d5 0000 0008 1c 877209e100000080 9d', 'hex'))

    // act
    const actual = await ultra.cmdMf1TestNtDistance({
      block: 0,
      key: Buffer.from('FFFFFFFFFFFF', 'hex'),
      keyType: Mf1KeyType.KEY_A,
    })

    // assert
    expect(actual).toMatchObject({
      dist: Buffer.from('00000080', 'hex'),
      uid: Buffer.from('877209e1', 'hex'),
    })
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d5 0000 0008 1c 6000ffffffffffff a6', 'hex'),
    ])
  })

  test('#cmdMf1TestPrngType()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d2 0000 0001 26 01 ff', 'hex'))

    // act
    const actual = await ultra.cmdMf1TestPrngType()

    // assert
    expect(actual).toEqual(Mf1PrngType.WEAK)
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d2 0000 0000 27 00', 'hex'),
    ])
  })

  test('#cmdMf1VblockManipulate()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07db 0000 0000 1e 00', 'hex'))
    const key = Buffer.from('FFFFFFFFFFFF', 'hex')

    // act
    await ultra.cmdMf1VblockManipulate(
      { block: 4, keyType: Mf1KeyType.KEY_A, key },
      Mf1VblockOperator.DECREMENT, 1,
      { block: 4, keyType: Mf1KeyType.KEY_A, key },
    )

    // assert
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07db 0000 0015 09 6004ffffffffffffc0000000016004ffffffffffff 83', 'hex'),
    ])
  })

  test('#cmdMf1WriteBlock()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d9 0000 0000 20 00', 'hex'))

    // act
    await ultra.cmdMf1WriteBlock({
      block: 4,
      keyType: Mf1KeyType.KEY_A,
      key: Buffer.from('FFFFFFFFFFFF', 'hex'),
      data: Buffer.from('00000000000000000000000000000000', 'hex'),
    })

    // assert
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d9 0000 0018 08 6004ffffffffffff00000000000000000000000000000000 a2', 'hex'),
    ])
  })

  test('#mf1VblockGetValue()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d8 0000 0010 11 01000000feffffff0100000001fe01fe 05', 'hex'))

    // act
    const actual = await ultra.mf1VblockGetValue({
      block: 1,
      key: Buffer.from('FFFFFFFFFFFF', 'hex'),
      keyType: Mf1KeyType.KEY_A,
    })

    // assert
    expect(actual).toMatchObject({ adr: 1, value: 1 })
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d8 0000 0008 19 6001ffffffffffff a5', 'hex'),
    ])
  })

  test('#mf1VblockSetValue()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d9 0000 0000 20 00', 'hex'))

    // act
    await ultra.mf1VblockSetValue({
      block: 4,
      keyType: Mf1KeyType.KEY_A,
      key: Buffer.from('FFFFFFFFFFFF', 'hex'),
    }, { adr: 1, value: 1 })

    // assert
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d9 0000 0018 08 6004ffffffffffff01000000feffffff0100000001fe01fe a7', 'hex'),
    ])
  })

  test('#mf1Halt()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07da 0000 0000 1f 00', 'hex'))

    // act
    await ultra.mf1Halt()

    // assert
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07da 0000 0007 18 2003e800105000 95', 'hex'),
    ])
  })

  test('#mf1Gen1aReadBlocks()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07da 0000 0000 1f 00', 'hex'))
    adapter.send.push(Buffer.from('11ef 07da 0000 0001 1e 0a f6', 'hex'))
    adapter.send.push(Buffer.from('11ef 07da 0000 0001 1e 0a f6', 'hex'))
    adapter.send.push(Buffer.from('11ef 07da 0000 0010 0f 877209e11d0804000392abdef258ec90 10', 'hex'))
    adapter.send.push(Buffer.from('11ef 07da 0000 0000 1f 00', 'hex'))

    // act
    const actual = await ultra.mf1Gen1aReadBlocks(0, 1)

    // assert
    expect(actual).toEqual(Buffer.from('877209e11d0804000392abdef258ec90', 'hex'))
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07da 0000 0007 18 2003e800105000 95', 'hex'),
      Buffer.from('11ef 07da 0000 0006 19 4803e8000740 86', 'hex'),
      Buffer.from('11ef 07da 0000 0006 19 4803e8000843 82', 'hex'),
      Buffer.from('11ef 07da 0000 0007 18 6c03e800103000 69', 'hex'),
      Buffer.from('11ef 07da 0000 0007 18 2003e800105000 95', 'hex'),
    ])
  })

  test('#mf1Gen1aWriteBlocks()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07da 0000 0000 1f 00', 'hex'))
    adapter.send.push(Buffer.from('11ef 07da 0000 0001 1e 0a f6', 'hex'))
    adapter.send.push(Buffer.from('11ef 07da 0000 0001 1e 0a f6', 'hex'))
    adapter.send.push(Buffer.from('11ef 07da 0000 0001 1e 0a f6', 'hex'))
    adapter.send.push(Buffer.from('11ef 07da 0000 0001 1e 0a f6', 'hex'))
    adapter.send.push(Buffer.from('11ef 07da 0000 0000 1f 00', 'hex'))

    // act
    await ultra.mf1Gen1aWriteBlocks(1, new Buffer(16))

    // assert
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07da 0000 0007 18 2003e800105000 95', 'hex'),
      Buffer.from('11ef 07da 0000 0006 19 4803e8000740 86', 'hex'),
      Buffer.from('11ef 07da 0000 0006 19 4803e8000843 82', 'hex'),
      Buffer.from('11ef 07da 0000 0007 18 6803e80010a001 fc', 'hex'),
      Buffer.from('11ef 07da 0000 0015 0a 6803e8008000000000000000000000000000000000 2d', 'hex'),
      Buffer.from('11ef 07da 0000 0007 18 2003e800105000 95', 'hex'),
    ])
  })

  test('#mf1CheckSectorKeys()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07dc 0000 01ea 32 c0000000000000000000ffffffffffffffffffffffff000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000 4c', 'hex'))

    // act
    const keys = Buffer.from('FFFFFFFFFFFF\n000000000000\nA0A1A2A3A4A5\nD3F7D3F7D3F7', 'hex').chunk(6)
    const actual = await ultra.mf1CheckSectorKeys(0, keys)

    // assert
    expect(actual).toMatchObject({
      [Mf1KeyType.KEY_A]: Buffer.from('FFFFFFFFFFFF', 'hex'),
      [Mf1KeyType.KEY_B]: Buffer.from('FFFFFFFFFFFF', 'hex'),
    })
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07dc 0000 0022 fb 3fffffffffffffffffffffffffffffff000000000000a0a1a2a3a4a5d3f7d3f7d3f7 a3', 'hex'),
    ])
  })

  test('#mf1ReadSectorByKeys()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07dc 0000 01ea 32 c0000000000000000000ffffffffffffffffffffffff000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000 4c', 'hex'))
    adapter.send.push(Buffer.from('11ef 07d8 0000 0010 11 877209e11d0804000392abdef258ec90 10', 'hex'))
    adapter.send.push(Buffer.from('11ef 07d8 0000 0010 11 00000000000000000000000000000000 00', 'hex'))
    adapter.send.push(Buffer.from('11ef 07d8 0000 0010 11 00000000000000000000000000000000 00', 'hex'))
    adapter.send.push(Buffer.from('11ef 07d8 0000 0010 11 000000000000ff078069ffffffffffff 17', 'hex'))

    // act
    const keys = Buffer.from('FFFFFFFFFFFF\n000000000000\nA0A1A2A3A4A5\nD3F7D3F7D3F7', 'hex').chunk(6)
    const actual = await ultra.mf1ReadSectorByKeys(0, keys)

    // assert
    expect(actual).toEqual({
      data: Buffer.concat([
        Buffer.from('877209e11d0804000392abdef258ec90', 'hex'),
        Buffer.from('00000000000000000000000000000000', 'hex'),
        Buffer.from('00000000000000000000000000000000', 'hex'),
        Buffer.from('ffffffffffffff078069ffffffffffff', 'hex'),
      ]),
      success: [true, true, true, true],
    })
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07dc 0000 0022 fb 3fffffffffffffffffffffffffffffff000000000000a0a1a2a3a4a5d3f7d3f7d3f7 a3', 'hex'),
      Buffer.from('11ef 07d8 0000 0008 19 6100ffffffffffff a5', 'hex'),
      Buffer.from('11ef 07d8 0000 0008 19 6101ffffffffffff a4', 'hex'),
      Buffer.from('11ef 07d8 0000 0008 19 6102ffffffffffff a3', 'hex'),
      Buffer.from('11ef 07d8 0000 0008 19 6103ffffffffffff a2', 'hex'),
    ])
  })

  test('#mf1WriteSectorByKeys()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07dc 0000 01ea 32 30000000000000000000000000000000000000000000ffffffffffffffffffffffff000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000 dc', 'hex'))
    adapter.send.push(Buffer.from('11ef 07d9 0000 0000 20 00', 'hex'))
    adapter.send.push(Buffer.from('11ef 07d9 0000 0000 20 00', 'hex'))
    adapter.send.push(Buffer.from('11ef 07d9 0000 0000 20 00', 'hex'))
    adapter.send.push(Buffer.from('11ef 07d9 0000 0000 20 00', 'hex'))

    // act
    const keys = Buffer.from('FFFFFFFFFFFF\n000000000000\nA0A1A2A3A4A5\nD3F7D3F7D3F7', 'hex').chunk(6)
    const data = Buffer.concat([
      Buffer.from('00000000000000000000000000000000', 'hex'),
      Buffer.from('00000000000000000000000000000000', 'hex'),
      Buffer.from('00000000000000000000000000000000', 'hex'),
      Buffer.from('ffffffffffffff078069ffffffffffff', 'hex'),
    ])
    const actual = await ultra.mf1WriteSectorByKeys(1, keys, data)

    // assert
    expect(actual).toEqual({ success: [true, true, true, true] })
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07dc 0000 0022 fb cfffffffffffffffffffffffffffffff000000000000a0a1a2a3a4a5d3f7d3f7d3f7 13', 'hex'),
      Buffer.from('11ef 07d9 0000 0018 08 6104ffffffffffff00000000000000000000000000000000 a1', 'hex'),
      Buffer.from('11ef 07d9 0000 0018 08 6105ffffffffffff00000000000000000000000000000000 a0', 'hex'),
      Buffer.from('11ef 07d9 0000 0018 08 6106ffffffffffff00000000000000000000000000000000 9f', 'hex'),
      Buffer.from('11ef 07d9 0000 0018 08 6107ffffffffffffffffffffffffff078069ffffffffffff bb', 'hex'),
    ])
  })

  test.each([
    { acl: 'ff078069', expected: true },
    { acl: 'ffffff69', expected: false },
    { acl: '78778869', expected: true },
    { acl: 'BBF8D48E031978778869C19085AF2635', expected: true },
    { acl: '45687B3167880400C810002000000016 0E140001070208030904081000000000 00000000000000000000000000000000 BBF8D48E031978778869C19085AF2635', expected: true },
  ])('.mf1IsValidAcl($acl) = $expected', async ({ acl, expected }) => {
    // act
    const actual = ChameleonUltra.mf1IsValidAcl(Buffer.from(acl, 'hex'))

    // assert
    expect(actual).toBe(expected)
  })
})

test('.mf1TrailerBlockNoOfSector()', async () => {
  const actual = _.times(40, ChameleonUltra.mf1TrailerBlockNoOfSector)
  expect(actual).toEqual([
    // mifare classic 1k
    3, 7, 11, 15, 19, 23, 27, 31,
    35, 39, 43, 47, 51, 55, 59, 63,
    // mifare classic 2k
    67, 71, 75, 79, 83, 87, 91, 95,
    99, 103, 107, 111, 115, 119, 123, 127,
    // mifare classic 4k
    143, 159, 175, 191, 207, 223, 239, 255,
  ])
})

test.each([
  {
    input: {
      tagType: TagType.MIFARE_1024,
      atqa: Buffer.of(0x04, 0x00),
      sak: Buffer.of(0x08),
      uid: Buffer.from('ABCDEF00', 'hex'),
      buf: Buffer.from('00000000000000006263646566676869', 'hex'),
    },
    expected: Buffer.from('ABCDEF00890804006263646566676869', 'hex'),
  },
  {
    input: {
      uid: Buffer.from('ABCDEF00', 'hex'),
    },
    expected: Buffer.from('ABCDEF00890804000000000000000000', 'hex'),
  },
  {
    input: {
      tagType: TagType.MIFARE_1024,
      uid: Buffer.from('04010203040506', 'hex'),
    },
    expected: Buffer.from('04010203040506884400c82000000000', 'hex'),
  },
  {
    input: {
      tagType: TagType.MIFARE_4096,
      uid: Buffer.from('DEADBEEF', 'hex'),
    },
    expected: Buffer.from('deadbeef221802000000000000000000', 'hex'),
  },
  {
    input: {
      tagType: TagType.MIFARE_4096,
      uid: Buffer.from('04010203040506', 'hex'),
    },
    expected: Buffer.from('04010203040506984200c82000000000', 'hex'),
  },
])('.mf1GenMagicBlock0({ uid: $input.uid })', ({ input, expected }) => {
  const actual = ChameleonUltra.mf1GenMagicBlock0(input)
  expect(actual.toString('hex')).toEqual(expected.toString('hex'))
})

describe('decoder is not buffer', () => {
  testDecodersRejectInput({
    'Mf1AcquireStaticNestedRes.fromCmd2003': Mf1AcquireStaticNestedRes.fromCmd2003,
    'Mf1DarksideRes.fromCmd2004': Mf1DarksideRes.fromCmd2004,
    'Mf1NtDistanceRes.fromCmd2005': Mf1NtDistanceRes.fromCmd2005,
    'Mf1NestedRes.fromCmd2006': Mf1NestedRes.fromCmd2006,
    'Mf1CheckKeysOfSectorsRes.fromCmd2012': Mf1CheckKeysOfSectorsRes.fromCmd2012,
    'Mf1DetectionLog.fromBuffer': Mf1DetectionLog.fromBuffer,
    'Mf1DetectionLog.fromCmd4006': Mf1DetectionLog.fromCmd4006,
    'Mf1EmuSettings.fromCmd4009': Mf1EmuSettings.fromCmd4009,
  }, 'not a buffer')
  testDecodersRejectInput({
    'Mf1DarksideRes.fromCmd2004': Mf1DarksideRes.fromCmd2004,
    'Mf1NtDistanceRes.fromCmd2005': Mf1NtDistanceRes.fromCmd2005,
    'Mf1CheckKeysOfSectorsRes.fromCmd2012': Mf1CheckKeysOfSectorsRes.fromCmd2012,
    'Mf1DetectionLog.fromBuffer': Mf1DetectionLog.fromBuffer,
  }, new Buffer(0))
})

describe('Mf1DarksideRes', () => {
  test('fromBuffer should throw invalid length error', () => {
    const actual = Mf1DarksideRes.fromCmd2004(Buffer.from('01', 'hex'))
    expect(actual).toMatchObject({ status: 1 })
  })
})
